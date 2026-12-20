/** Regression tests for the v1.7 fixes (ChatGPT second full review: 7 P0/P1 findings + packet export). */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TarmacDue, { ClaimCard } from "@/components/TarmacDue";
import {
  confirmSampleAsReal,
  durationErrors,
  editDetail,
  editEligibility,
  editForm,
  eligibilityQuestions,
  eligibilityStatus,
  fireSample,
  INITIAL_STATE,
  parseDuration,
  rerouteTiming,
  UNCONFIRMED_ELIGIBILITY,
  useOwnFlight,
} from "@/lib/claimForm";
import { buildClaimPacket, buildLetters, ncaaDraftReasons } from "@/lib/letters";
import { parseMajor } from "@/lib/money";
import { type ClaimInput, type ClaimResult, claimOutcome, computeClaim, GAZETTE_DELAY_NOTE } from "@/lib/rules";
import { SAMPLE_DETAILS, SAMPLE_INPUT } from "@/lib/sample";

const H = 60;
const ok = (i: ClaimInput): ClaimResult => {
  const r = computeClaim(i);
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r;
};
const keys = (r: ClaimResult) => r.lines.map((l) => l.key);
const total = (r: ClaimResult) => r.totals.reduce((s, t) => s + t.minor, 0);
const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const details = { ...SAMPLE_DETAILS, today: "2026-12-20" };
const page = () => text(renderToStaticMarkup(createElement(TarmacDue)));

describe("v1.7 P0-1: genuine eligibility confirmation, refund split from compensation", () => {
  it("the sample stays pre-confirmed so the 1-click demo works", () => {
    expect(eligibilityStatus(fireSample().eligibility, fireSample().form).unconfirmed).toEqual([]);
    expect(page()).toContain("₦131,875");
  });
  it("'Use my own flight' starts every eligibility box unchecked", () => {
    const s = useOwnFlight(fireSample());
    expect(s.eligibility).toEqual(UNCONFIRMED_ELIGIBILITY);
    expect(Object.values(s.eligibility).every((v) => v === false)).toBe(true);
    expect(eligibilityStatus(s.eligibility, s.form).unconfirmed.length).toBeGreaterThan(0);
  });
  it("a personal claim with unconfirmed eligibility shows no money on the card", () => {
    const t = text(
      renderToStaticMarkup(
        createElement(ClaimCard, {
          result: computeClaim(SAMPLE_INPUT),
          details: SAMPLE_DETAILS,
          today: "2026-12-20",
          isSample: false,
          eligibilityIssues: eligibilityStatus(UNCONFIRMED_ELIGIBILITY, INITIAL_STATE.form).unconfirmed,
        }),
      ),
    );
    expect(t).toContain("Confirm eligibility");
    expect(t).not.toContain("₦131,875");
  });
  it("refund already received still allows compensation", () => {
    let s = editEligibility(INITIAL_STATE, "refundAlreadyReceived", true);
    const st = eligibilityStatus(s.eligibility, s.form);
    expect(st.unconfirmed).toEqual([]); // not a blocker
    expect(st.refundAlreadyPaid).toBe(true);
    const r = ok({ ...SAMPLE_INPUT, refundAlreadyPaid: st.refundAlreadyPaid });
    expect(keys(r)).toEqual(["compensation"]);
    expect(total(r)).toBe(2_637_500);
    expect(claimOutcome(r)).toBe("monetary");
    s = editEligibility(s, "refundAlreadyReceived", false);
    expect(eligibilityStatus(s.eligibility, s.form).refundAlreadyPaid).toBe(false);
  });
  it("compensation already received still allows the refund", () => {
    const s = editEligibility(INITIAL_STATE, "compensationAlreadyReceived", true);
    const st = eligibilityStatus(s.eligibility, s.form);
    expect(st.compensationAlreadyPaid).toBe(true);
    const r = ok({ ...SAMPLE_INPUT, compensationAlreadyPaid: true });
    expect(keys(r)).toEqual(["refund"]);
    expect(total(r)).toBe(10_550_000);
  });
  it("questions are tailored: baggage has no unused-ticket or compensation question", () => {
    const bag = eligibilityQuestions({ disruption: "bag", scope: "domestic", choice: "refund" }).map((q) => q.key);
    expect(bag).not.toContain("unusedPortion");
    expect(bag).not.toContain("compensationAlreadyReceived");
    expect(bag).toContain("refundAlreadyReceived");
    const cancel = eligibilityQuestions({ disruption: "cancellation", scope: "domestic", choice: "refund" }).map((q) => q.key);
    expect(cancel).toContain("unusedPortion");
    expect(cancel).toContain("refundAlreadyReceived");
    expect(cancel).toContain("compensationAlreadyReceived");
    const cancelReroute = eligibilityQuestions({ disruption: "cancellation", scope: "domestic", choice: "reroute" }).map((q) => q.key);
    expect(cancelReroute).not.toContain("refundAlreadyReceived");
    expect(cancelReroute).not.toContain("unusedPortion");
    const delayFlew = eligibilityQuestions({ disruption: "delay", scope: "domestic", choice: "flew" });
    expect(delayFlew.map((q) => q.key)).not.toContain("refundAlreadyReceived");
    expect(delayFlew.find((q) => q.key === "unusedPortion")!.label).toMatch(/used this ticket on the delayed flight/);
    const delayRefund = eligibilityQuestions({ disruption: "delay", scope: "domestic", choice: "refund" }).map((q) => q.key);
    expect(delayRefund).toContain("refundAlreadyReceived");
  });
  it("baggage: payment already received removes the delayed-bag payment", () => {
    const r = ok({ ...SAMPLE_INPUT, disruption: "bag", fare: "", bagLateMinutes: 3 * H, refundAlreadyPaid: true });
    expect(r.lines).toEqual([]);
  });
});

describe("v1.7 P0-2: three letter outcomes", () => {
  const delay = (m: number, choice: ClaimInput["choice"]): ClaimInput => ({ ...SAMPLE_INPUT, disruption: "delay", delayMinutes: m, choice });
  it("monetary: the sample", () => {
    expect(claimOutcome(ok(SAMPLE_INPUT))).toBe("monetary");
  });
  it("non-monetary: 2.5 h delay, took the flight, care owed -> assistance letters, no ₦0 claim", () => {
    const r = ok(delay(150, "flew"));
    expect(claimOutcome(r)).toBe("non-monetary");
    const l = buildLetters(r, details);
    expect(l.outcome).toBe("non-monetary");
    expect(l.airline).toContain("Subject: Request for assistance");
    expect(l.airline).toContain("Refreshments");
    expect(l.airline).not.toMatch(/nothing in cash|₦0\b/);
    expect(l.airline).not.toContain("Total claimed");
    expect(l.ncaa).toContain("for the assistance that Part 19 requires");
    expect(l.ncaa).not.toContain("claiming nothing");
  });
  it("non-monetary: 7 h delay, new flight chosen -> re-routing request letters", () => {
    const r = ok(delay(7 * H, "reroute"));
    expect(claimOutcome(r)).toBe("non-monetary");
    const l = buildLetters(r, details, { contacted: true, contactDate: "2026-12-15", airlineReply: "none" });
    expect(l.airline).toContain("re-routing");
    expect(l.airline).toContain("I ask you to re-route me on a new flight");
    expect(l.ncaa).toContain("re-routing");
    expect(l.ncaa).not.toContain("claiming nothing");
    expect(l.ncaaDraft).toBe(false);
  });
  it("none: 1 h delay, and 1 h delay even if 'new flight' was chosen earlier", () => {
    expect(claimOutcome(ok(delay(60, "flew")))).toBe("none");
    expect(claimOutcome(ok(delay(60, "reroute")))).toBe("none");
  });
  it("none: refund and compensation both already received, and no care? cancellation still has care so non-monetary", () => {
    const r = ok({ ...SAMPLE_INPUT, refundAlreadyPaid: true, compensationAlreadyPaid: true });
    expect(claimOutcome(r)).toBe("non-monetary");
  });
});

describe("v1.7 P1-3: conflicting NCAA versions documented", () => {
  it("a 7 h domestic delay carries the Gazette discrepancy note, not a categorical 'never'", () => {
    const r = ok({ ...SAMPLE_INPUT, disruption: "delay", delayMinutes: 7 * H, choice: "flew" });
    expect(r.notes).toContain(GAZETTE_DELAY_NOTE);
    expect(GAZETTE_DELAY_NOTE).toBe(
      "No automatic cash compensation has been calculated under the September 2023 Gazette version used by TarmacDue. Other NCAA-published guidance differs; confirm any additional entitlement with the NCAA.",
    );
    expect([...r.notes, r.causeNote].join(" ")).not.toMatch(/gives no cash compensation/);
  });
  it("a 4 h delay (not lengthy) doesn't show the note", () => {
    expect(ok({ ...SAMPLE_INPUT, disruption: "delay", delayMinutes: 4 * H, choice: "flew" }).notes).not.toContain(GAZETTE_DELAY_NOTE);
  });
});

describe("v1.7 P1-4: residual sample data", () => {
  it("editing a sample field keeps the whole session in SAMPLE mode", () => {
    let s = editDetail(fireSample(), "passengerName", "Bola Ade");
    expect(s.mode).toBe("sample");
    s = editForm(s, "fare", "48000");
    expect(s.mode).toBe("sample");
    s = editForm(s, "noticeH", "5");
    expect(s.mode).toBe("sample");
  });
  it("only explicit actions leave sample mode", () => {
    expect(useOwnFlight(fireSample()).mode).toBe("personal");
    const c = confirmSampleAsReal(editForm(fireSample(), "fare", "48000"));
    expect(c.mode).toBe("personal");
    expect(c.form.fare).toBe("48000"); // keeps the values the passenger confirmed
    expect(c.details.passengerName).toBe(""); // but never the demo identity
    expect(c.details.airline).toBe("");
    expect(c.details.bookingRef).toBe("");
    expect(c.eligibility).toEqual(UNCONFIRMED_ELIGIBILITY);
  });
  it("the page offers the explicit switch buttons only in sample mode (not before firing)", () => {
    expect(page()).not.toContain("Use these values as my real flight");
  });
});

describe("v1.7 P1-5: NCAA escalation validation", () => {
  const r = ok(SAMPLE_INPUT);
  const today = "2026-12-20";
  it("ready only with contact confirmed, valid past date, and an unresolved reply status", () => {
    for (const reply of ["none", "refused", "unresolved"] as const) {
      expect(buildLetters(r, details, { contacted: true, contactDate: "2026-12-15", airlineReply: reply }).ncaaDraft).toBe(false);
    }
  });
  it("no reply status selected: stays draft", () => {
    const l = buildLetters(r, details, { contacted: true, contactDate: "2026-12-15" });
    expect(l.ncaaDraft).toBe(true);
    expect(l.ncaaDraftReasons.join(" ")).toMatch(/Say whether the airline replied/);
  });
  it("resolved: stays draft", () => {
    expect(buildLetters(r, details, { contacted: true, contactDate: "2026-12-15", airlineReply: "resolved" }).ncaaDraft).toBe(true);
  });
  it("future contact date: stays draft even with reply status", () => {
    const l = buildLetters(r, details, { contacted: true, contactDate: "2027-01-05", airlineReply: "none" });
    expect(l.ncaaDraft).toBe(true);
    expect(l.ncaa).toContain("DRAFT");
    expect(l.ncaa).not.toContain("On 5 January 2027");
    expect(l.ncaaDraftReasons.join(" ")).toMatch(/future/);
  });
  it("malformed date: stays draft", () => {
    expect(ncaaDraftReasons({ contacted: true, contactDate: "2026-02-30", airlineReply: "none" }, today)).not.toEqual([]);
    expect(ncaaDraftReasons({ contacted: true, contactDate: "15/12/2026", airlineReply: "none" }, today)).not.toEqual([]);
  });
  it("not contacted: stays draft", () => {
    expect(buildLetters(r, details, { contacted: false, contactDate: "2026-12-15", airlineReply: "none" }).ncaaDraft).toBe(true);
  });
  it("today itself is allowed", () => {
    expect(ncaaDraftReasons({ contacted: true, contactDate: today, airlineReply: "none" }, today)).toEqual([]);
  });
});

describe("v1.7 P1-6: unknown domestic re-routing arrival", () => {
  it("domestic cancellation, new flight offered, arrival unknown: compensation is uncertain with a range", () => {
    const r = ok({ ...SAMPLE_INPUT, rerouteLateMinutes: undefined, rerouteLateUnknown: true });
    expect(r.uncertain).toBe(true);
    expect(keys(r)).toEqual(["refund"]);
    expect(total(r)).toBe(10_550_000); // full 25% is not counted as guaranteed
    expect(r.conditional.map((l) => l.key)).toEqual(["compensation"]);
    expect(r.compRange?.full).toBe(2_637_500);
    expect(r.compRange?.reduced).toBe(1_318_750);
    expect(r.compRange?.text).toContain("₦13,187.50");
    const t = text(renderToStaticMarkup(createElement(ClaimCard, { result: r, details: SAMPLE_DETAILS, today: "2026-12-20", isSample: false })));
    expect(t).toContain("Arrival time of the offered flight not known.");
  });
  it("known arrival: no range", () => {
    const r = ok({ ...SAMPLE_INPUT, rerouteLateMinutes: 120 });
    expect(r.compRange).toBeUndefined();
    expect(total(r)).toBe(13_187_500);
  });
  it("form: 'Not sure' maps to unknown", () => {
    const f = { ...INITIAL_STATE.form, rerouteOffered: true, rerouteArrival: "" as const };
    expect(rerouteTiming(f).rerouteLateUnknown).toBe(true);
  });
  it("no compensation due anyway (24 h+ notice): no uncertainty", () => {
    const r = ok({ ...SAMPLE_INPUT, noticeMinutes: 30 * H, rerouteLateMinutes: undefined, rerouteLateUnknown: true });
    expect(r.compRange).toBeUndefined();
  });
});

describe("v1.7 P1-7: currency mismatch and duration validation", () => {
  it("'$1000' is rejected when NGN is selected", () => {
    const r = parseMajor("$1000", "Fare", "NGN");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("Currency symbol doesn't match selected currency");
    expect(parseMajor("USD 1000", "Fare", "NGN").ok).toBe(false);
    expect(parseMajor("1000 USD", "Fare", "NGN").ok).toBe(false);
  });
  it("'₦1000' is rejected when USD is selected", () => {
    expect(parseMajor("₦1000", "Fare", "USD").ok).toBe(false);
    expect(parseMajor("NGN 1000", "Fare", "USD").ok).toBe(false);
  });
  it("matching symbols still parse", () => {
    expect(parseMajor("₦105,500", "Fare", "NGN")).toEqual({ ok: true, minor: 10_550_000 });
    expect(parseMajor("$1,200.50", "Fare", "USD")).toEqual({ ok: true, minor: 120_050 });
    expect(parseMajor("1000", "Fare", "USD")).toEqual({ ok: true, minor: 100_000 });
  });
  it("the engine rejects a dollar fare on a domestic (naira) flight", () => {
    const r = computeClaim({ ...SAMPLE_INPUT, fare: "$1000" });
    expect(r.ok).toBe(false);
  });
  it("negative durations are rejected before direction is applied", () => {
    expect(parseDuration("-2", "0", "Delay").ok).toBe(false);
    expect(parseDuration("0", "-30", "Delay").ok).toBe(false);
    const f = { ...INITIAL_STATE.form, rerouteOffered: true, rerouteArrival: "earlier" as const, rerouteH: "-1", rerouteM: "0" };
    expect(durationErrors(f).arrival?.[0]).toMatch(/negative/);
  });
  it("minutes must be whole and 0-59 when paired with hours; no silent rounding", () => {
    expect(parseDuration("1", "75", "Delay").ok).toBe(false);
    expect(parseDuration("1", "1.5", "Delay").ok).toBe(false);
    expect(parseDuration("1.5", "0", "Delay").ok).toBe(false);
    expect(parseDuration("2", "30", "Delay")).toEqual({ ok: true, minutes: 150 });
    expect(parseDuration("", "90", "Delay")).toEqual({ ok: true, minutes: 90 }); // minutes alone may exceed 59
    expect(parseDuration("1e2", "", "Delay").ok).toBe(false);
  });
  it("bag hours are validated too", () => {
    expect(durationErrors({ ...INITIAL_STATE.form, disruption: "bag", bagH: "-3" }).bag).toBeDefined();
    expect(durationErrors({ ...INITIAL_STATE.form, disruption: "bag", bagH: "2.5" }).bag).toBeDefined();
  });
});

describe("v1.7 P2: claim packet", () => {
  it("bundles summary, evidence progress and both letters, including edits", () => {
    const p = buildClaimPacket({
      summary: ["Estimated eligible claim: ₦131,875"],
      evidence: [
        { item: "Booking confirmation", ready: true },
        { item: "Payment receipt", ready: false },
      ],
      airline: "EDITED AIRLINE LETTER",
      ncaa: "NCAA LETTER",
      ncaaDraft: true,
      sample: true,
    });
    expect(p).toContain("(SAMPLE)");
    expect(p).toContain("Estimated eligible claim: ₦131,875");
    expect(p).toContain("CLAIM EVIDENCE CHECKLIST: 1/2 ready");
    expect(p).toContain("[x] Booking confirmation");
    expect(p).toContain("[ ] Payment receipt");
    expect(p).toContain("EDITED AIRLINE LETTER");
    expect(p).toContain("STEP 2: NCAA COMPLAINT (DRAFT");
  });
});
