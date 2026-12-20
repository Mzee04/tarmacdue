import { describe, expect, it } from "vitest";
import { addDays, buildLetters, longDate } from "@/lib/letters";
import { computeClaim, type ClaimResult } from "@/lib/rules";
import { SAMPLE_DETAILS, SAMPLE_INPUT } from "@/lib/sample";

const r = computeClaim(SAMPLE_INPUT) as ClaimResult;
const letters = buildLetters(r, { ...SAMPLE_DETAILS, today: "2026-12-20" });

describe("dates", () => {
  it("adds 14 days across a year end", () => {
    expect(addDays("2026-12-20", 14)).toBe("2027-01-03");
    expect(addDays("2028-02-20", 14)).toBe("2028-03-05"); // leap year
  });
  it("writes long dates", () => {
    expect(longDate("2027-01-03")).toBe("3 January 2027");
  });
  it("rejects bad dates", () => {
    expect(() => addDays("20/12/2026", 1)).toThrow();
  });
});

describe("airline letter (step 1)", () => {
  it("states the exact amounts and citations", () => {
    expect(letters.airline).toContain("Full ticket refund: ₦105,500 [NCAR 2023 19.7.1.1(b), 19.9.1.1(a)]");
    expect(letters.airline).toContain("Compensation (25% of fare): ₦26,375 (₦105,500 × 25%)");
    expect(letters.airline).toContain("Total claimed: ₦131,875.");
  });
  it("sets the 14-day clock", () => {
    expect(letters.airline).toContain("Please pay by 3 January 2027");
    expect(letters.escalationDate).toBe("2027-01-03");
  });
  it("goes to the airline's Consumer Affairs Unit first", () => {
    expect(letters.airline).toMatch(/^To: Sample Air, Consumer Affairs Unit/);
  });
  it("uses the passenger's details", () => {
    expect(letters.airline).toContain("Lagos (LOS) to Abuja (ABV)");
    expect(letters.airline).toMatch(/Adaeze Okafor$/);
  });
  it("has no doubled blank lines", () => {
    expect(letters.airline).not.toMatch(/\n\n\n/);
  });
  it("asks for proof when the airline blames extraordinary circumstances", () => {
    const x = computeClaim({ ...SAMPLE_INPUT, cause: "extraordinary" }) as ClaimResult;
    const l = buildLetters(x, { today: "2026-12-20" });
    expect(l.airline).toMatch(/send me that proof in writing/);
    expect(l.airline).toMatch(/unless you prove extraordinary circumstances/);
    expect(l.airline).toContain("Total claimed: ₦131,875.");
  });
  it("falls back to placeholders", () => {
    const l = buildLetters(r, { today: "2026-12-20" });
    expect(l.airline).toContain("[Your full name]");
    expect(l.airline).toContain("[Flight number]");
  });
});

describe("NCAA letter (step 2)", () => {
  it("is a draft until the passenger confirms contacting the airline", () => {
    expect(letters.ncaa).toContain("19.22.1.1");
    expect(letters.ncaa).toContain("19.24.1.3");
    expect(letters.ncaa).toContain("19.24.1.4");
    expect(letters.ncaa).toContain("DRAFT (send Step 1 to the airline first)");
    expect(letters.ncaa).toContain("claiming ₦131,875");
    expect(letters.ncaa).not.toMatch(/I wrote to/);
    expect(letters.ncaaDraft).toBe(true);
  });
  it("is addressed the way the NCAA's complaint page asks", () => {
    expect(letters.ncaa).toContain("To: The Director General, Nigerian Civil Aviation Authority");
    expect(letters.ncaa).toContain("Attention: The Director, Consumer Protection");
    expect(letters.ncaa).toContain("cpd@ncaa.gov.ng");
    expect(letters.ncaa).toContain("copies (not originals)");
    expect(letters.ncaa).toContain("[Your phone number]");
  });
});

describe("letters when no cash is owed", () => {
  it("asks for a reply instead of payment", () => {
    const x = computeClaim({ ...SAMPLE_INPUT, disruption: "delay", delayMinutes: 150 }) as ClaimResult;
    const l = buildLetters(x, { today: "2026-12-20" });
    expect(l.airline).toContain("Please confirm in writing by 3 January 2027");
    expect(l.airline).not.toContain("Please pay by");
    expect(l.airline).toContain("Refreshments");
  });
  it("covers the delayed-bag letter", () => {
    const x = computeClaim({ ...SAMPLE_INPUT, disruption: "bag", fare: "", bagLateMinutes: 30 * 60 }) as ClaimResult;
    const l = buildLetters(x, { today: "2026-12-20" });
    expect(l.airline).toContain("still not delivered 30 hours after arrival");
    expect(l.airline).toContain("First-needs payment, delayed bag: ₦10,000 [NCAR 2023 19.18.2.1(a)(1)]");
  });
});
