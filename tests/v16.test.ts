/** Regression tests for the v1.6 review fixes (Claude + ChatGPT reviews). */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ClaimCard } from "@/components/TarmacDue";
import { airportCode, cityName } from "@/lib/airports";
import {
  editCause,
  editDetail,
  editEligibility,
  editForm,
  eligibilityStatus,
  evidenceItems,
  fireSample,
  hasSampleIdentity,
  INITIAL_STATE,
  needsInput,
  rerouteTiming,
  useOwnFlight,
} from "@/lib/claimForm";
import { buildLetters, displayDate, NCAA_DRAFT_LABEL, noCashOwed } from "@/lib/letters";
import { parseMajor } from "@/lib/money";
import { type ClaimInput, type ClaimResult, computeClaim } from "@/lib/rules";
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

describe("1. sample vs personal flight", () => {
  it("Fire it for me loads the sample with the SAMPLE badge data", () => {
    const s = fireSample();
    expect(s.mode).toBe("sample");
    expect(s.form.fare).toBe("105,500");
    expect(s.details.passengerName).toBe("Adaeze Okafor");
  });
  it("'Use my own flight' clears fare, notice, cause, name, airline, route and booking", () => {
    const s = useOwnFlight(fireSample());
    expect(s.mode).toBe("personal");
    expect(s.form.fare).toBe("");
    expect(s.form.noticeH).toBe("");
    expect(s.form.noticeM).toBe("");
    expect(s.details).toEqual({ passengerName: "", airline: "", flightNumber: "", flightDate: "", from: "", to: "", bookingRef: "" });
    expect(hasSampleIdentity(s.details)).toBe(false);
    expect(needsInput(s.form)).toBe(true); // no fabricated amount until details are typed
  });
  it("editing the sample fare keeps the session in SAMPLE mode (v1.7: no silent switch to personal)", () => {
    const s = editForm(fireSample(), "fare", "48000");
    expect(s.mode).toBe("sample");
    expect(s.details.airline).toBe("Sample Air");
    expect(hasSampleIdentity(s.details)).toBe(true);
  });
  it("editing one detail keeps what the passenger typed and stays SAMPLE (v1.7)", () => {
    const s = editDetail(fireSample(), "passengerName", "Bola Ade");
    expect(s.details.passengerName).toBe("Bola Ade");
    expect(s.details.airline).toBe("Sample Air");
    expect(s.mode).toBe("sample");
  });
  it("the cause buttons under the card keep the sample as the sample", () => {
    const s = editCause(fireSample(), "extraordinary");
    expect(s.mode).toBe("sample");
    expect(s.details.airline).toBe("Sample Air");
  });
  it("personal mode waits for the notice time too", () => {
    let s = useOwnFlight(INITIAL_STATE);
    s = editForm(s, "fare", "50000");
    expect(needsInput(s.form)).toBe(true);
    s = editForm(s, "noticeH", "2");
    expect(needsInput(s.form)).toBe(false);
  });
});

describe("2. delays: 'I still took the flight' is the default", () => {
  const delay = (m: number, over: Partial<ClaimInput> = {}): ClaimInput => ({ ...SAMPLE_INPUT, disruption: "delay", delayMinutes: m, choice: undefined, ...over });
  it("switching to Delayed selects 'flew'", () => {
    const s = editForm(fireSample(), "disruption", "delay");
    expect(s.form.choice).toBe("flew");
  });
  it("7 h delay, took the flight: ₦0 cash, care only, no demand letters", () => {
    const r = ok(delay(7 * H));
    expect(r.lines).toEqual([]);
    expect(r.atRisk).toEqual([]);
    expect(total(r)).toBe(0);
    expect(r.care.map((c) => c.key)).toEqual(["refreshments", "calls"]);
    expect(r.notes.join(" ")).toMatch(/took the delayed flight/);
    expect(noCashOwed(r)).toBe(true);
  });
  it("7 h delay, chose not to travel: refund only", () => {
    const r = ok(delay(7 * H, { choice: "refund" }));
    expect(keys(r)).toEqual(["refund"]);
    expect(total(r)).toBe(10_550_000);
    expect(noCashOwed(r)).toBe(false);
  });
  it("7 h delay, new flight chosen: no cash", () => {
    expect(ok(delay(7 * H, { choice: "reroute" })).lines).toEqual([]);
  });
  it.each([7 * H, 12 * H, 30 * H])("delay of %i minutes never adds compensation or cites the removed delay-compensation sections", (m) => {
    for (const choice of ["flew", "refund", "reroute"] as const) {
      for (const cause of ["airline", "unknown", "extraordinary"] as const) {
        const r = ok(delay(m, { choice, cause }));
        const all = [...r.lines, ...r.atRisk, ...r.conditional];
        expect(all.some((l) => l.key === "compensation")).toBe(false);
        const cites = [...r.citations, r.causeNote, ...r.notes, ...r.care.map((c) => c.cite)].join(" ");
        expect(cites).not.toMatch(/19\.6\.1\.1\(d\)|19\.6\.1\.2/);
      }
    }
  });
  it("domestic cancellation sample still gives ₦131,875", () => {
    expect(total(ok(SAMPLE_INPUT))).toBe(13_187_500);
  });
  it("4 h delay, took the flight: no cash, care only", () => {
    const r = ok(delay(4 * H));
    expect(r.lines).toEqual([]);
    expect(r.care.length).toBeGreaterThan(0);
  });
  it("4 h delay, refund chosen: refund", () => {
    expect(keys(ok(delay(4 * H, { choice: "refund" })))).toEqual(["refund"]);
  });
});

describe("3. nothing owed in cash: no demand letters", () => {
  it("1 h delay owes nothing", () => {
    const r = ok({ ...SAMPLE_INPUT, disruption: "delay", delayMinutes: 60, choice: "flew" });
    expect(noCashOwed(r)).toBe(true);
  });
  it("2.5 h delay owes care but no cash", () => {
    const r = ok({ ...SAMPLE_INPUT, disruption: "delay", delayMinutes: 150, choice: "flew" });
    expect(noCashOwed(r)).toBe(true);
    expect(r.care.length).toBe(2);
  });
  it("sample owes cash", () => {
    expect(noCashOwed(ok(SAMPLE_INPUT))).toBe(false);
  });
  it("weather with a refund still owes cash", () => {
    expect(noCashOwed(ok({ ...SAMPLE_INPUT, cause: "extraordinary" }))).toBe(false);
  });
});

describe("4. international delay never flips to domestic", () => {
  it("changing disruption to delay keeps International selected", () => {
    let s = editForm(fireSample(), "scope", "international");
    s = editForm(s, "disruption", "delay");
    expect(s.form.scope).toBe("international");
  });
  it("returns the unsupported notice", () => {
    const r = computeClaim({ ...SAMPLE_INPUT, disruption: "delay", scope: "international", delayMinutes: 5 * H });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain("International flight delays are not currently supported");
  });
});

describe("5. international cancellation: departure AND arrival of the offered flight", () => {
  const intl = (over: Partial<ClaimInput>): ClaimInput => ({ ...SAMPLE_INPUT, scope: "international", rerouteLateMinutes: 60, ...over });
  it("(d)(2): 5 days notice, leaves 1 h early, lands 3 h late: no compensation", () => {
    expect(keys(ok(intl({ noticeMinutes: 5 * 24 * H, rerouteLateMinutes: 3 * H, rerouteEarlyMinutes: 60 })))).toEqual(["refund"]);
  });
  it("(d)(2): 5 days notice, leaves 3 h early, lands 3 h late: compensation still owed", () => {
    expect(keys(ok(intl({ noticeMinutes: 5 * 24 * H, rerouteLateMinutes: 3 * H, rerouteEarlyMinutes: 3 * H })))).toContain("compensation");
  });
  it("(d)(3): 1 day notice, lands 1 h late but leaves 2 h early: compensation still owed", () => {
    expect(keys(ok(intl({ noticeMinutes: 24 * H, rerouteEarlyMinutes: 2 * H })))).toContain("compensation");
  });
  it("(d)(3): 1 day notice, leaves 1 h early and lands 1 h late: none", () => {
    expect(keys(ok(intl({ noticeMinutes: 24 * H, rerouteEarlyMinutes: 60 })))).toEqual(["refund"]);
  });
  it("unknown departure time: compensation is uncertain, not counted in the total", () => {
    const r = ok(intl({ noticeMinutes: 24 * H, rerouteEarlyMinutes: null }));
    expect(r.uncertain).toBe(true);
    expect(r.conditional).toHaveLength(1);
    expect(keys(r)).toEqual(["refund"]);
    expect(noCashOwed(r)).toBe(false);
  });
  it("unknown arrival time: uncertain", () => {
    const r = ok(intl({ noticeMinutes: 24 * H, rerouteLateMinutes: undefined, rerouteLateUnknown: true, rerouteEarlyMinutes: 0 }));
    expect(r.uncertain).toBe(true);
  });
  it("a new flight that lands earlier than the original is allowed and can halve compensation", () => {
    const r = ok({ ...SAMPLE_INPUT, rerouteLateMinutes: -30 });
    expect(r.lines.find((l) => l.key === "compensation")!.cite).toContain("19.8.1.2");
    const i = ok(intl({ noticeMinutes: 24 * H, rerouteLateMinutes: -45, rerouteEarlyMinutes: 0 }));
    expect(keys(i)).toEqual(["refund"]); // lands early and leaves on time: (d)(3)
  });
  it("form mapping: earlier arrival becomes negative, blank means unknown", () => {
    const f = { ...INITIAL_STATE.form, rerouteOffered: true, rerouteArrival: "earlier" as const, rerouteH: "0", rerouteM: "30", rerouteEarlyH: "", rerouteEarlyM: "" };
    expect(rerouteTiming(f)).toEqual({ rerouteLateMinutes: -30, rerouteLateUnknown: false, rerouteEarlyMinutes: null });
    expect(rerouteTiming({ ...f, rerouteArrival: "" }).rerouteLateUnknown).toBe(true);
    expect(rerouteTiming({ ...f, rerouteOffered: false }).rerouteLateMinutes).toBeNull();
  });
});

describe("6. eligibility check", () => {
  const unconfirmed = (s: typeof INITIAL_STATE) => eligibilityStatus(s.eligibility, s.form).unconfirmed;
  it("the sample defaults to all eligible", () => {
    expect(unconfirmed(INITIAL_STATE)).toEqual([]);
  });
  it("each unticked core answer explains why Part 19 may not apply", () => {
    const s = editEligibility(INITIAL_STATE, "confirmed", false);
    expect(unconfirmed(s)).toHaveLength(1);
    expect(unconfirmed(s)[0]).toContain("19.2.1.2");
  });
  it("the card says eligibility may not apply", () => {
    const t = text(
      renderToStaticMarkup(
        createElement(ClaimCard, { result: computeClaim(SAMPLE_INPUT), details: SAMPLE_DETAILS, today: "2026-12-20", isSample: false, eligibilityIssues: ["x reason"] }),
      ),
    );
    // v1.7: unconfirmed eligibility withholds the estimate entirely
    expect(t).toContain("Confirm eligibility");
    expect(t).toContain("Tick the eligibility statements");
    expect(t).not.toContain("₦131,875");
  });
  it("the card uses 'Estimated eligible claim' with the caveat", () => {
    const t = text(renderToStaticMarkup(createElement(ClaimCard, { result: computeClaim(SAMPLE_INPUT), details: SAMPLE_DETAILS, today: "2026-12-20", isSample: true })));
    expect(t).toContain("Estimated eligible claim");
    expect(t).toContain("Subject to eligibility and supporting evidence.");
  });
});

describe("7. deadlines and NCAA letter", () => {
  const r = ok(SAMPLE_INPUT);
  it("separates regulatory timing from the letter's response date", () => {
    const l = buildLetters(r, details);
    expect(l.airline).toContain("Regulatory payment timing: Refund due immediately if you paid cash");
    expect(l.airline).toContain("Please pay by 3 January 2027, the response date I request in this letter.");
  });
  it("NCAA letter is a draft until the passenger confirms contacting the airline", () => {
    const l = buildLetters(r, details);
    expect(l.ncaa.startsWith(NCAA_DRAFT_LABEL)).toBe(true);
    expect(l.ncaa).not.toMatch(/On \d+ \w+ \d{4} I (wrote|notified)/);
    expect(l.ncaaDraft).toBe(true);
  });
  it("ticked but no date: still a draft", () => {
    expect(buildLetters(r, details, { contacted: true, contactDate: "" }).ncaaDraft).toBe(true);
  });
  it("contacted with a date: uses the real contact date and the reply status", () => {
    const l = buildLetters(r, details, { contacted: true, contactDate: "2026-12-15", airlineReply: "refused" });
    expect(l.ncaaDraft).toBe(false);
    expect(l.ncaa).toContain("On 15 December 2026 I notified Sample Air in writing");
    expect(l.ncaa).toContain("Sample Air replied but did not settle the claim.");
    expect(l.ncaa).not.toContain("DRAFT");
  });
  it("choosing a new flight makes the airline letter ask for re-routing", () => {
    const l = buildLetters(ok({ ...SAMPLE_INPUT, choice: "reroute" }), details);
    expect(l.airline).toContain("Instead of a refund, I choose re-routing on a new flight");
    expect(l.airline).toContain("I ask you to re-route me on a new flight");
  });
  it("date picker values are written as letter dates", () => {
    expect(displayDate("2026-12-20")).toBe("20 December 2026");
    expect(displayDate("20 December 2026")).toBe("20 December 2026");
  });
  it("weather: card explains why the letter still claims the conditional compensation", () => {
    const t = text(renderToStaticMarkup(createElement(ClaimCard, { result: computeClaim({ ...SAMPLE_INPUT, cause: "extraordinary" }), details: SAMPLE_DETAILS, today: "2026-12-20", isSample: true })));
    expect(t).toContain("Your letter also claims the ₦26,375 compensation");
  });
  it("delayed bag: first-needs payment is immediate", () => {
    expect(ok({ ...SAMPLE_INPUT, disruption: "bag", fare: "", bagLateMinutes: 3 * H }).deadline?.text).toMatch(/immediately/);
  });
});

describe("8. strict money parser", () => {
  it.each(["₦$1,05,500", "1,05,500", "105,50", "10,5500", "$₦500", "₦105,500$", "1,,000", ",500"])("rejects %s", (raw) => {
    expect(parseMajor(raw).ok).toBe(false);
  });
  it.each([
    ["₦105,500", 10_550_000],
    ["NGN 105500", 10_550_000],
    ["$1,200.50", 120_050],
    ["105500", 10_550_000],
  ])("accepts %s", (raw, minor) => {
    expect(parseMajor(raw)).toEqual({ ok: true, minor });
  });
});

describe("9. real airport codes", () => {
  it.each([
    ["Lagos", "LOS"],
    ["Lagos (LOS)", "LOS"],
    ["Port Harcourt", "PHC"],
    ["Abuja", "ABV"],
    ["Kano", "KAN"],
    ["Owerri", "QOW"],
    ["Uyo", "QUO"],
    ["London", "LHR"],
    ["Dubai", "DXB"],
    ["lagos international airport", "LOS"],
  ])("%s → %s", (city, code) => {
    expect(airportCode(city)).toBe(code);
  });
  it("unknown cities get no invented code", () => {
    expect(airportCode("Zungeru")).toBeNull();
    expect(airportCode("LAG")).toBeNull();
    expect(cityName("Zungeru", "From")).toBe("Zungeru");
  });
  it("card shows the city name when no code is known", () => {
    const t = text(renderToStaticMarkup(createElement(ClaimCard, { result: computeClaim(SAMPLE_INPUT), details: { ...SAMPLE_DETAILS, from: "Zungeru" }, today: "2026-12-20", isSample: false })));
    expect(t).toContain("Zungeru");
    expect(t).not.toContain("ZUN");
  });
});

describe("10. evidence checklist", () => {
  it("is disruption-aware", () => {
    expect(evidenceItems("cancellation", false).join(" ")).toContain("Cancellation SMS");
    expect(evidenceItems("bag", false).join(" ")).toContain("Baggage tag");
    expect(evidenceItems("delay", false).join(" ")).toContain("Delay notice");
    expect(evidenceItems("cancellation", true).join(" ")).toContain("alternative flight");
  });
});

describe("7 h domestic delay card", () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  it("shows ₦0 and no 25% or unverified delay citations when the passenger flew", () => {
    const r = computeClaim({ ...SAMPLE_INPUT, disruption: "delay", delayMinutes: 7 * H, choice: "flew" });
    const t = text(renderToStaticMarkup(createElement(ClaimCard, { result: r, details: SAMPLE_DETAILS, today: "2026-12-20", isSample: false })));
    expect(t).toContain("₦0");
    expect(t).not.toContain("25%");
    expect(t).not.toMatch(/19\.6\.1\.1\(d\)|19\.6\.1\.2/);
    expect(t).toMatch(/refreshments/i);
  });
});
