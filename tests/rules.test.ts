import { describe, expect, it } from "vitest";
import { type ClaimInput, type ClaimResult, computeClaim, compareCites } from "@/lib/rules";
import { SAMPLE_INPUT } from "@/lib/sample";

const H = 60;

function ok(input: ClaimInput): ClaimResult {
  const r = computeClaim(input);
  if (!r.ok) throw new Error(`expected ok, got ${r.errors.join("; ")}`);
  return r;
}
const total = (r: ClaimResult, c = "NGN") => r.totals.find((t) => t.currency === c)?.minor ?? 0;
const keys = (r: ClaimResult) => r.lines.map((l) => l.key);

const cancel = (over: Partial<ClaimInput> = {}): ClaimInput => ({ ...SAMPLE_INPUT, ...over });
const delay = (minutes: number, over: Partial<ClaimInput> = {}): ClaimInput => ({
  ...SAMPLE_INPUT,
  disruption: "delay",
  delayMinutes: minutes,
  ...over,
});
const bag = (over: Partial<ClaimInput> = {}): ClaimInput => ({
  ...SAMPLE_INPUT,
  disruption: "bag",
  fare: "",
  bagLateMinutes: 3 * H,
  ...over,
});

describe("judge sample: Lagos to Abuja, cancelled on the day", () => {
  const r = ok(SAMPLE_INPUT);
  it("owes ₦131,875 = ₦105,500 + ₦26,375", () => {
    expect(total(r)).toBe(13_187_500);
    expect(r.lines.find((l) => l.key === "refund")?.minor).toBe(10_550_000);
    const comp = r.lines.find((l) => l.key === "compensation");
    expect(comp?.minor).toBe(2_637_500);
    expect(comp?.math).toBe("₦105,500 × 25%");
  });
  it("cites Part 19 on every money line", () => {
    for (const l of r.lines) expect(l.cite).toMatch(/^19\./);
    expect(r.citations).toEqual(expect.arrayContaining(["19.7.1.1(c)", "19.8.1.1(a)", "19.9.1.1(a)"]));
  });
  it("gives the 14-day refund deadline", () => {
    expect(r.deadline?.days).toBe(14);
    expect(r.deadline?.cite).toBe("19.9.1.1(a)");
  });
  it("lists refreshments and calls", () => {
    expect(r.care.map((c) => c.key)).toEqual(["refreshments", "calls"]);
  });
});

describe("domestic cancellation notice threshold (19.7.1.1(c))", () => {
  it("23h59m notice: compensation owed", () => {
    expect(keys(ok(cancel({ noticeMinutes: 24 * H - 1 })))).toContain("compensation");
  });
  it("24h00m notice: no compensation, refund still owed", () => {
    const r = ok(cancel({ noticeMinutes: 24 * H }));
    expect(keys(r)).toEqual(["refund"]);
    expect(total(r)).toBe(10_550_000);
  });
  it("0 minutes notice (told at the gate): compensation owed", () => {
    expect(total(ok(cancel({ noticeMinutes: 0 })))).toBe(13_187_500);
  });
});

describe("cause question", () => {
  it("extraordinary: compensation moves to at-risk, refund stands", () => {
    const r = ok(cancel({ cause: "extraordinary" }));
    expect(keys(r)).toEqual(["refund"]);
    expect(r.atRisk.map((l) => l.key)).toEqual(["compensation"]);
    expect(r.atRisk[0].minor).toBe(2_637_500);
    expect(total(r)).toBe(10_550_000);
    expect(r.causeNote).toMatch(/19\.7\.1\.3/);
    expect(r.causeNote).toMatch(/refund stands/);
  });
  it("unknown cause: compensation is claimed, airline must prove", () => {
    const r = ok(cancel({ cause: "unknown" }));
    expect(total(r)).toBe(13_187_500);
    expect(r.causeNote).toMatch(/must prove/);
  });
  it("airline's own fault: no exemption", () => {
    expect(ok(cancel({ cause: "airline" })).causeNote).toMatch(/isn.t covered by the exemption in 19\.7\.1\.3/);
  });
});

describe("refund or new flight (19.9.1.1)", () => {
  it("choosing a new flight drops the refund but keeps compensation", () => {
    const r = ok(cancel({ choice: "reroute" }));
    expect(keys(r)).toEqual(["compensation"]);
    expect(total(r)).toBe(2_637_500);
    expect(r.deadline).toBeNull();
  });
});

describe("re-routing reduction (19.8.1.2)", () => {
  it("domestic: new flight landing within 1 hour halves compensation", () => {
    const r = ok(cancel({ rerouteLateMinutes: 60 }));
    const comp = r.lines.find((l) => l.key === "compensation")!;
    expect(comp.minor).toBe(1_318_750);
    expect(comp.cite).toContain("19.8.1.2");
    expect(comp.math).toBe("₦105,500 × 25% × 50%");
  });
  it("domestic: 61 minutes late keeps full compensation", () => {
    expect(ok(cancel({ rerouteLateMinutes: 61 })).lines.find((l) => l.key === "compensation")!.minor).toBe(2_637_500);
  });
  it("international: within 3 hours halves, but only where compensation is owed", () => {
    // told 1 day ahead, new flight lands 2h30 late: (d)(3) doesn't apply (needs < 2h), so compensation halved
    const r = ok(cancel({ scope: "international", noticeMinutes: 24 * H, rerouteLateMinutes: 150, rerouteEarlyMinutes: 0 }));
    expect(r.lines.find((l) => l.key === "compensation")!.minor).toBe(1_582_500); // 30% of 105,500 = 31,650 / 2
  });
});

describe("international cancellation (19.7.1.1(d))", () => {
  // rerouteEarlyMinutes 0: the offered flight leaves at the booked time, so only arrival timing decides
  const intl = (over: Partial<ClaimInput>) => cancel({ scope: "international", rerouteEarlyMinutes: 0, ...over });
  it("30% when told under 7 days", () => {
    const r = ok(intl({ noticeMinutes: 7 * 24 * H - 1 }));
    expect(r.lines.find((l) => l.key === "compensation")!.minor).toBe(3_165_000);
    expect(total(r)).toBe(13_715_000);
  });
  it("no compensation at exactly 7 days", () => {
    expect(keys(ok(intl({ noticeMinutes: 7 * 24 * H })))).toEqual(["refund"]);
  });
  it("(d)(2): 3-7 days notice and new flight under 4h late: none", () => {
    expect(keys(ok(intl({ noticeMinutes: 3 * 24 * H, rerouteLateMinutes: 4 * H - 1 })))).toEqual(["refund"]);
  });
  it("(d)(2) needs at least 3 days: 2 days notice with 3h-late new flight still owes (halved)", () => {
    const r = ok(intl({ noticeMinutes: 2 * 24 * H, rerouteLateMinutes: 3 * H }));
    expect(r.lines.find((l) => l.key === "compensation")!.minor).toBe(1_582_500);
  });
  it("(d)(3): under 7 days and new flight under 2h late: none", () => {
    expect(keys(ok(intl({ noticeMinutes: 60, rerouteLateMinutes: 119 })))).toEqual(["refund"]);
  });
  it("(d)(3) boundary: exactly 2h late still owes", () => {
    expect(keys(ok(intl({ noticeMinutes: 60, rerouteLateMinutes: 120 })))).toContain("compensation");
  });
  it("works with a dollar fare", () => {
    const r = ok(intl({ currency: "USD", fare: "850", noticeMinutes: 0 }));
    expect(total(r, "USD")).toBe(110_500); // 850 + 255
  });
});

describe("domestic delay (19.6.1.1)", () => {
  it("1h59: nothing owed yet", () => {
    const r = ok(delay(2 * H - 1));
    expect(r.lines).toEqual([]);
    expect(r.care).toEqual([]);
  });
  it("2h00: refreshments and calls, no cash", () => {
    const r = ok(delay(2 * H));
    expect(r.care.map((c) => c.key)).toEqual(["refreshments", "calls"]);
    expect(r.lines).toEqual([]);
  });
  it("3h00: still no refund (refund is beyond 3 hours)", () => {
    expect(ok(delay(3 * H)).lines).toEqual([]);
  });
  it("3h01: refund option", () => {
    const r = ok(delay(3 * H + 1));
    expect(keys(r)).toEqual(["refund"]);
    expect(r.lines[0].cite).toContain("19.6.1.1(b)");
  });
  it("3h01 with new flight chosen: no cash", () => {
    expect(ok(delay(3 * H + 1, { choice: "reroute" })).lines).toEqual([]);
  });
  it("6h00: not yet a lengthy delay", () => {
    expect(keys(ok(delay(6 * H)))).toEqual(["refund"]);
  });
  it("6h01: lengthy delay adds 25%", () => {
    const r = ok(delay(6 * H + 1));
    expect(total(r)).toBe(13_187_500);
    expect(r.lines.find((l) => l.key === "compensation")!.cite).toBe("19.6.1.1(d), 19.8.1.1(a)");
  });
  it("6h01 extraordinary: 25% at risk under 19.6.1.2, refund stands", () => {
    const r = ok(delay(6 * H + 1, { cause: "extraordinary" }));
    expect(total(r)).toBe(10_550_000);
    expect(r.atRisk[0].minor).toBe(2_637_500);
    expect(r.causeNote).toMatch(/19\.6\.1\.2/);
  });
});

describe("international delay is out of scope", () => {
  it("returns a clear message instead of a card", () => {
    const r = computeClaim(delay(3 * H, { scope: "international" }));
    expect(r.ok).toBe(false);
    if (!r.ok)
        expect(r.errors[0]).toBe(
          "International flight delays are not currently supported. This calculator covers domestic flight delays, international cancellations, and delayed baggage.",
        );
  });
});

describe("delayed bag (19.18.2.1)", () => {
  it("domestic: ₦10,000 first-needs payment, no fare needed", () => {
    const r = ok(bag());
    expect(r.lines).toEqual([
      expect.objectContaining({ key: "first-needs", label: "First-needs payment, delayed bag", minor: 1_000_000, currency: "NGN", cite: "19.18.2.1(a)(1)" }),
    ]);
  });
  it("international: $170", () => {
    const r = ok(bag({ scope: "international" }));
    expect(r.totals).toEqual([{ currency: "USD", minor: 17_000 }]);
  });
  it("bag fee comes back only after 24 hours", () => {
    expect(keys(ok(bag({ bagFee: "5000", bagLateMinutes: 24 * H })))).toEqual(["first-needs"]);
    const r = ok(bag({ bagFee: "5000", bagLateMinutes: 24 * H + 1 }));
    expect(keys(r)).toEqual(["first-needs", "bag-fee"]);
    expect(total(r)).toBe(1_500_000);
  });
  it("international bag with a naira fee shows two totals", () => {
    const r = ok(bag({ scope: "international", bagFee: "20000", bagLateMinutes: 2 * 24 * H }));
    expect(r.totals).toEqual([
      { currency: "USD", minor: 17_000 },
      { currency: "NGN", minor: 2_000_000 },
    ]);
  });
  it("presumed lost after 7 days domestic, 21 international", () => {
    expect(ok(bag({ bagLateMinutes: 7 * 24 * H })).notes.join(" ")).not.toMatch(/presumed lost/);
    expect(ok(bag({ bagLateMinutes: 7 * 24 * H + 1 })).notes.join(" ")).toMatch(/presumed lost/);
    expect(ok(bag({ scope: "international", bagLateMinutes: 8 * 24 * H })).notes.join(" ")).not.toMatch(/presumed lost/);
    expect(ok(bag({ scope: "international", bagLateMinutes: 21 * 24 * H + 1 })).notes.join(" ")).toMatch(/presumed lost/);
  });
});

describe("bad input", () => {
  it.each([
    [{ fare: "" }, /Fare is empty/],
    [{ fare: "0" }, /more than zero/],
    [{ fare: "-1000" }, /negative/],
    [{ fare: "abc" }, /number/],
    [{ noticeMinutes: -5 }, /Notice time can't be negative/],
    [{ noticeMinutes: undefined }, /Notice time is missing/],
    [{ noticeMinutes: Number.NaN }, /Notice time must be a number/],
    [{ noticeMinutes: 1.5 }, /whole minutes/],
    [{ currency: "USD" as const }, /Domestic fares are in naira/],
  ])("%j is rejected", (over, msg) => {
    const r = computeClaim(cancel(over as Partial<ClaimInput>));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(msg);
  });
  it("rejects a negative delay and a bad bag fee", () => {
    expect(computeClaim(delay(-1)).ok).toBe(false);
    expect(computeClaim(bag({ bagFee: "-3" })).ok).toBe(false);
  });
  it("rejects an unknown disruption type", () => {
    expect(computeClaim({ ...SAMPLE_INPUT, disruption: "diverted" as never }).ok).toBe(false);
  });
});

describe("citations", () => {
  it("sorts numerically", () => {
    expect(["19.10.1.2", "19.9.1.1(a)", "19.7.1.1(c)"].sort(compareCites)).toEqual(["19.7.1.1(c)", "19.9.1.1(a)", "19.10.1.2"]);
  });
  it("every claim card cites at least one section", () => {
    for (const input of [SAMPLE_INPUT, delay(7 * H), bag(), cancel({ scope: "international" })]) {
      expect(ok(input).citations.length).toBeGreaterThan(0);
    }
  });
});

describe("hoursText", () => {
  it("writes durations in words", async () => {
    const { hoursText } = await import("@/lib/rules");
    expect(hoursText(0)).toBe("0 minutes");
    expect(hoursText(1)).toBe("1 minute");
    expect(hoursText(60)).toBe("1 hour");
    expect(hoursText(24 * 60 - 1)).toBe("23 hours 59 minutes");
  });
});

describe("sample matches the airline SMS", () => {
  it('"operational reasons" is treated as no reason: compensation claimed, proof requested', () => {
    expect(SAMPLE_INPUT.cause).toBe("unknown");
    const r = ok(SAMPLE_INPUT);
    expect(r.causeNote).toMatch(/operational reasons/);
    expect(total(r)).toBe(13_187_500);
  });
});
