export type Currency = "NGN" | "USD";

export const MAX_FARE_MAJOR = 100_000_000; // ₦100m / $100m: anything above is a typo, not a ticket

const SYMBOL: Record<Currency, string> = { NGN: "₦", USD: "$" };

export type ParseResult = { ok: true; minor: number } | { ok: false; error: string };

/**
 * Turn an amount typed by a person ("105500", "105,500", "₦105,500.50") into
 * integer minor units (kobo or cents). All money math in TarmacDue is integer.
 */
export function parseMajor(raw: string | number, label = "Amount"): ParseResult {
  const text = String(raw).trim().replace(/[₦$,\s]/g, "").replace(/^NGN|^USD/i, "");
  if (text === "") return { ok: false, error: `${label} is empty.` };
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) {
    return { ok: false, error: `${label} must be a number with at most 2 decimal places.` };
  }
  const negative = text.startsWith("-");
  const [whole, frac = ""] = text.replace("-", "").split(".");
  const minor = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  if (negative && minor !== 0) return { ok: false, error: `${label} can't be negative.` };
  if (minor === 0) return { ok: false, error: `${label} must be more than zero.` };
  if (minor > MAX_FARE_MAJOR * 100) return { ok: false, error: `${label} looks too large.` };
  return { ok: true, minor };
}

/** percent of an integer minor amount, rounded half up to the nearest minor unit */
export function percentOf(minor: number, percent: number): number {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new RangeError("minor must be a non-negative safe integer");
  // integer-only: (minor * percent + 50) / 100, floored
  return Math.floor((minor * percent + 50) / 100);
}

/** halve an integer minor amount, rounding half up */
export function half(minor: number): number {
  return Math.floor((minor + 1) / 2);
}

export function formatMoney(minor: number, currency: Currency): string {
  const negative = minor < 0;
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = frac === 0 ? grouped : `${grouped}.${frac.toString().padStart(2, "0")}`;
  return `${negative ? "-" : ""}${SYMBOL[currency]}${body}`;
}
