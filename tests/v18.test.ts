/** Regression tests for the v1.8 fixes (Claude final review: 3 new bugs + 5 polish items). */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TarmacDue from "@/components/TarmacDue";
import { metadata } from "@/app/layout";
import {
  type ClaimState,
  confirmSampleAsReal,
  editEligibility,
  editForm,
  eligibilityQuestions,
  eligibilityStatus,
  eligibilityStepNumber,
  fireSample,
  INITIAL_STATE,
  startOver,
  UNCONFIRMED_ELIGIBILITY,
  useOwnFlight,
} from "@/lib/claimForm";
import {
  buildLetters,
  editLetter,
  isLetterEdited,
  NO_LETTER_EDITS,
  SAMPLE_LETTER_BANNER,
  shownLetter,
} from "@/lib/letters";
import { type ClaimInput, type ClaimResult, claimOutcome, computeClaim } from "@/lib/rules";
import { SAMPLE_DETAILS, SAMPLE_INPUT } from "@/lib/sample";

const H = 60;
const ok = (i: ClaimInput): ClaimResult => {
  const r = computeClaim(i);
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r;
};
const keys = (r: ClaimResult) => r.lines.map((l) => l.key);
const total = (r: ClaimResult) => r.totals.reduce((s, t) => s + t.minor, 0);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");

/** engine input from a personal-mode state, mirroring the page */
function personalResult(s: ClaimState): ClaimResult {
  const st = eligibilityStatus(s.eligibility, s.form);
  return ok({
    scope: s.form.scope,
    disruption: s.form.disruption,
    cause: s.form.cause,
    currency: "NGN",
    fare: s.form.fare,
    noticeMinutes: (Number(s.form.noticeH) || 0) * 60 + (Number(s.form.noticeM) || 0),
    delayMinutes: (Number(s.form.delayH) || 0) * 60 + (Number(s.form.delayM) || 0),
    choice: s.form.choice,
    rerouteLateMinutes: null,
    bagLateMinutes: (Number(s.form.bagH) || 0) * 60,
    bagFee: s.form.bagFee,
    refundAlreadyPaid: st.refundAlreadyPaid,
    compensationAlreadyPaid: st.compensationAlreadyPaid,
    bagFeeAlreadyPaid: st.bagFeeAlreadyPaid,
  });
}

/** personal claim: own flight, domestic cancellation, ₦50,000 fare, told 3 hours before */
function personal50k(): ClaimState {
  let s = useOwnFlight(fireSample());
  s = editForm(s, "fare", "50,000");
  s = editForm(s, "noticeH", "3");
  s = editForm(s, "noticeM", "0");
  return s;
}

function tickRequired(s: ClaimState): ClaimState {
  for (const q of eligibilityQuestions(s.form)) if (q.effect === "confirm") s = editEligibility(s, q.key, true);
  return s;
}

describe("v1.8 bug 1: edited letters never stick to a different claim", () => {
  const sampleLetters = buildLetters(ok(SAMPLE_INPUT), { ...SAMPLE_DETAILS, today: "2026-12-20" }, { contacted: false }, { sample: true });

  it("an edit shows while the generated letter is unchanged", () => {
    const e = editLetter(NO_LETTER_EDITS, "airline", "my edited sample letter", sampleLetters.airline);
    expect(shownLetter(e, "airline", sampleLetters.airline)).toBe("my edited sample letter");
    expect(isLetterEdited(e, "airline", sampleLetters.airline)).toBe(true);
  });

  it("editing the sample letter, then a ₦50,000 personal claim: the edit is dropped and the fresh letter shows", () => {
    const e = editLetter(NO_LETTER_EDITS, "airline", sampleLetters.airline + "\nP.S. edited", sampleLetters.airline);
    const s = tickRequired(personal50k());
    const personal = buildLetters(personalResult(s), { passengerName: "Bola", airline: "Air Peace", today: "2026-12-20" });
    expect(shownLetter(e, "airline", personal.airline)).toBe(personal.airline);
    expect(shownLetter(e, "airline", personal.airline)).not.toContain("Sample Air");
    expect(shownLetter(e, "airline", personal.airline)).not.toContain("Adaeze Okafor");
    expect(isLetterEdited(e, "airline", personal.airline)).toBe(false);
  });

  it("any input change that changes the generated text drops the edit; the other tab is independent", () => {
    const e0 = editLetter(NO_LETTER_EDITS, "airline", "edited", sampleLetters.airline);
    const e = editLetter(e0, "ncaa", "edited ncaa", sampleLetters.ncaa);
    const changed = buildLetters(ok({ ...SAMPLE_INPUT, fare: "50000" }), { ...SAMPLE_DETAILS, today: "2026-12-20" }, { contacted: false }, { sample: true });
    expect(shownLetter(e, "airline", changed.airline)).toBe(changed.airline);
    expect(shownLetter(e, "ncaa", changed.ncaa)).toBe(changed.ncaa);
  });

  it("mode switches clear edits in the page handlers", () => {
    const src = readFileSync(new URL("../src/components/TarmacDue.tsx", import.meta.url), "utf8");
    const body = (name: string) => {
      const i = src.indexOf("function " + name + "(");
      return src.slice(i, src.indexOf("\n  }", i));
    };
    for (const fn of ["fire", "ownFlight", "reset", "confirmReal"]) expect(body(fn)).toContain("clearEdits()");
    expect(src).toContain('shownLetter(edits, "airline", letters.airline)');
    // state transitions used by those handlers exist
    expect(startOver().mode).toBe("sample");
    expect(confirmSampleAsReal(fireSample()).mode).toBe("personal");
  });
});

describe("v1.8 bug 2: double negatives are now positive opt-in deductions", () => {
  it("personal mode starts with every box unticked, and the deductions mean NOT received", () => {
    const s = personal50k();
    expect(s.eligibility).toEqual(UNCONFIRMED_ELIGIBILITY);
    const st = eligibilityStatus(s.eligibility, s.form);
    expect(st.refundAlreadyPaid).toBe(false);
    expect(st.compensationAlreadyPaid).toBe(false);
  });

  it("₦50,000 domestic cancellation, 3 h notice, only required boxes ticked -> full ₦62,500 and a monetary letter", () => {
    const s = tickRequired(personal50k());
    const st = eligibilityStatus(s.eligibility, s.form);
    expect(st.unconfirmed).toEqual([]);
    expect(s.eligibility.refundAlreadyReceived).toBe(false);
    expect(s.eligibility.compensationAlreadyReceived).toBe(false);
    const r = personalResult(s);
    expect(total(r)).toBe(6_250_000);
    expect(keys(r)).toEqual(["refund", "compensation"]);
    expect(claimOutcome(r)).toBe("monetary");
    const l = buildLetters(r, { passengerName: "Bola", airline: "Air Peace", today: "2026-12-20" });
    expect(l.airline).toContain("₦62,500");
    expect(l.airline).not.toContain("I am not claiming money in this letter");
    expect(l.airline).not.toContain(SAMPLE_LETTER_BANNER);
  });

  it("ticking 'I already received a refund' still leaves the ₦12,500 compensation", () => {
    const s = editEligibility(tickRequired(personal50k()), "refundAlreadyReceived", true);
    const r = personalResult(s);
    expect(keys(r)).toEqual(["compensation"]);
    expect(total(r)).toBe(1_250_000);
  });

  it("ticking 'I already received Part 19 compensation' still leaves the ₦50,000 refund", () => {
    const s = editEligibility(tickRequired(personal50k()), "compensationAlreadyReceived", true);
    const r = personalResult(s);
    expect(keys(r)).toEqual(["refund"]);
    expect(total(r)).toBe(5_000_000);
  });

  it("deduction labels are positive opt-ins, never double negatives", () => {
    const all = [
      ...eligibilityQuestions({ disruption: "cancellation", scope: "domestic", choice: "refund" }),
      ...eligibilityQuestions({ disruption: "delay", scope: "domestic", choice: "refund" }),
      ...eligibilityQuestions({ disruption: "bag", scope: "domestic", choice: "refund" }),
    ];
    for (const q of all) expect(q.label).not.toMatch(/haven't already/);
    const ded = all.filter((q) => q.effect !== "confirm");
    expect(ded.length).toBeGreaterThan(0);
    for (const q of ded) {
      expect(q.label).toMatch(/^I already received/);
      expect(q.label).toMatch(/tick only if true/);
      expect(q.optional).toBe(true);
    }
  });
});

describe("v1.8 polish 7: delayed-bag first-needs payment is separate from the checked-bag fee refund", () => {
  const bag = (over: Partial<ClaimInput> = {}): ClaimInput => ({ ...SAMPLE_INPUT, disruption: "bag", fare: "", bagLateMinutes: 30 * H, bagFee: "15000", ...over });

  it("not receiving the first-needs payment keeps both amounts", () => {
    const r = ok(bag());
    expect(keys(r)).toEqual(["first-needs", "bag-fee"]);
    expect(total(r)).toBe(2_500_000);
  });

  it("first-needs already received drops only the first-needs payment, not the fee refund", () => {
    const r = ok(bag({ refundAlreadyPaid: true }));
    expect(keys(r)).toEqual(["bag-fee"]);
    expect(total(r)).toBe(1_500_000);
  });

  it("fee refund already received drops only the fee refund", () => {
    const r = ok(bag({ bagFeeAlreadyPaid: true }));
    expect(keys(r)).toEqual(["first-needs"]);
    expect(total(r)).toBe(1_000_000);
  });

  it("form: the two baggage deductions are separate ticks", () => {
    let s = editForm(useOwnFlight(fireSample()), "disruption", "bag");
    const qs = eligibilityQuestions(s.form).map((q) => q.key);
    expect(qs).toContain("refundAlreadyReceived");
    expect(qs).toContain("bagFeeAlreadyReceived");
    s = editEligibility(s, "refundAlreadyReceived", true);
    let st = eligibilityStatus(s.eligibility, s.form);
    expect(st.refundAlreadyPaid).toBe(true);
    expect(st.bagFeeAlreadyPaid).toBe(false);
    s = editEligibility(s, "refundAlreadyReceived", false);
    s = editEligibility(s, "bagFeeAlreadyReceived", true);
    st = eligibilityStatus(s.eligibility, s.form);
    expect(st.refundAlreadyPaid).toBe(false);
    expect(st.bagFeeAlreadyPaid).toBe(true);
  });
});

describe("v1.8 bug 3: eligibility ticks reset when the disruption changes", () => {
  it("personal: cancellation ticks do not carry over to a delay", () => {
    const s = tickRequired(personal50k());
    expect(s.eligibility.unusedPortion).toBe(true);
    const d = editForm(s, "disruption", "delay");
    expect(d.eligibility).toEqual(UNCONFIRMED_ELIGIBILITY);
    expect(eligibilityStatus(d.eligibility, d.form).unconfirmed.length).toBeGreaterThan(0);
  });

  it("personal: delay ticks do not carry over to a delayed bag or back to a cancellation", () => {
    let d = editForm(tickRequired(personal50k()), "disruption", "delay");
    d = tickRequired(d);
    d = editEligibility(d, "refundAlreadyReceived", true);
    const bag = editForm(d, "disruption", "bag");
    expect(bag.eligibility).toEqual(UNCONFIRMED_ELIGIBILITY);
    expect(editForm(d, "disruption", "cancellation").eligibility).toEqual(UNCONFIRMED_ELIGIBILITY);
  });

  it("personal: switching refund vs 'I still took the flight' re-asks the unused-ticket statement", () => {
    let d = tickRequired(editForm(tickRequired(personal50k()), "disruption", "delay"));
    d = editForm(d, "delayH", "7");
    d = tickRequired(d);
    expect(d.form.choice).toBe("flew");
    const refund = editForm(d, "choice", "refund");
    expect(refund.eligibility.unusedPortion).toBe(false);
  });

  it("sample: switching disruption keeps the sample pre-confirmed", () => {
    const d = editForm(fireSample(), "disruption", "delay");
    expect(d.mode).toBe("sample");
    expect(eligibilityStatus(d.eligibility, d.form).unconfirmed).toEqual([]);
  });

  it("editing a non-disruption field keeps the ticks", () => {
    const s = tickRequired(personal50k());
    expect(editForm(s, "fare", "60,000").eligibility).toEqual(s.eligibility);
  });
});

describe("v1.8 polish: sample letter banner, step number, coverage wording, OG image", () => {
  it("sample letters carry the SAMPLE banner on both letters", () => {
    const l = buildLetters(ok(SAMPLE_INPUT), { ...SAMPLE_DETAILS, today: "2026-12-20" }, { contacted: false }, { sample: true });
    expect(l.airline.startsWith("[SAMPLE LETTER — DEMO ONLY")).toBe(true);
    expect(l.ncaa.startsWith("[SAMPLE LETTER — DEMO ONLY")).toBe(true);
    expect(SAMPLE_LETTER_BANNER).toBe("[SAMPLE LETTER — DEMO ONLY · DO NOT SEND]");
    const real = buildLetters(ok(SAMPLE_INPUT), { ...SAMPLE_DETAILS, today: "2026-12-20" });
    expect(real.airline).not.toContain("SAMPLE LETTER");
  });

  it("the rendered sample page shows the SAMPLE letter banner", () => {
    const t = text(renderToStaticMarkup(createElement(TarmacDue)));
    expect(t).toContain("[SAMPLE LETTER — DEMO ONLY · DO NOT SEND]");
  });

  it("eligibility step number is 3 for cancellations and 2 for delays and bags", () => {
    expect(eligibilityStepNumber("cancellation")).toBe(3);
    expect(eligibilityStepNumber("delay")).toBe(2);
    expect(eligibilityStepNumber("bag")).toBe(2);
    const src = readFileSync(new URL("../src/components/TarmacDue.tsx", import.meta.url), "utf8");
    expect(src).toContain("Confirm the eligibility statements in step {eligibilityStep}");
    expect(src).not.toContain("Confirm the eligibility statements in step 3");
  });

  it("coverage checkbox says within, from, or into Nigeria", () => {
    for (const disruption of ["cancellation", "delay", "bag"] as const) {
      const q = eligibilityQuestions({ disruption, scope: "domestic", choice: "refund" }).find((x) => x.key === "covered")!;
      expect(q.label).toBe("This flight was within, from, or into Nigeria");
    }
    expect(text(renderToStaticMarkup(createElement(TarmacDue)))).toContain("This flight was within, from, or into Nigeria");
  });

  it("metadata declares the 1200x630 OG image and a large Twitter card", () => {
    const og = metadata.openGraph as { images?: { url: string; width?: number; height?: number }[] };
    expect(og.images?.[0].url).toBe("https://tarmacdue.vercel.app/og-image.png");
    expect(og.images?.[0].width).toBe(1200);
    const tw = metadata.twitter as { card?: string; images?: unknown };
    expect(tw.card).toBe("summary_large_image");
    const png = readFileSync(new URL("../public/og-image.png", import.meta.url));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });
});
