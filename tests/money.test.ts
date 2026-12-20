import { describe, expect, it } from "vitest";
import { formatMoney, half, parseMajor, percentOf } from "@/lib/money";

describe("parseMajor", () => {
  it.each([
    ["105500", 10_550_000],
    ["105,500", 10_550_000],
    ["₦105,500", 10_550_000],
    [" 105500.5 ", 10_550_050],
    ["105500.05", 10_550_005],
    [105500, 10_550_000],
    ["0.01", 1],
  ])("parses %s", (raw, minor) => {
    expect(parseMajor(raw)).toEqual({ ok: true, minor });
  });

  it.each(["", "abc", "1.234", "1e5", "--5", "12.3.4", "NaN"])("rejects %s", (raw) => {
    expect(parseMajor(raw).ok).toBe(false);
  });

  it("rejects zero and negative amounts", () => {
    expect(parseMajor("0")).toEqual({ ok: false, error: "Amount must be more than zero." });
    expect(parseMajor("-500")).toEqual({ ok: false, error: "Amount can't be negative." });
  });

  it("rejects absurd amounts", () => {
    expect(parseMajor("100000000").ok).toBe(true);
    expect(parseMajor("100000000.01").ok).toBe(false);
  });
});

describe("percentOf and half", () => {
  it("is exact for the judge sample", () => {
    expect(percentOf(10_550_000, 25)).toBe(2_637_500);
  });
  it("rounds half a kobo up", () => {
    expect(percentOf(2, 25)).toBe(1); // 0.5 kobo -> 1
    expect(percentOf(1, 25)).toBe(0); // 0.25 kobo -> 0
    expect(percentOf(3, 30)).toBe(1); // 0.9 -> 1
  });
  it("never uses floats for large fares", () => {
    expect(percentOf(10_000_000_000, 30)).toBe(3_000_000_000);
  });
  it("rejects non-integers", () => {
    expect(() => percentOf(1.5, 25)).toThrow();
    expect(() => percentOf(-1, 25)).toThrow();
  });
  it("halves with half-up rounding", () => {
    expect(half(2_637_500)).toBe(1_318_750);
    expect(half(3)).toBe(2);
  });
});

describe("formatMoney", () => {
  it("formats naira and dollars", () => {
    expect(formatMoney(13_187_500, "NGN")).toBe("₦131,875");
    expect(formatMoney(1_000_000, "NGN")).toBe("₦10,000");
    expect(formatMoney(17_000, "USD")).toBe("$170");
    expect(formatMoney(10_550_050, "NGN")).toBe("₦105,500.50");
    expect(formatMoney(5, "NGN")).toBe("₦0.05");
  });
});
