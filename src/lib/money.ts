export type Currency = "NGN" | "USD";

export const MAX_FARE_MAJOR = 100_000_000; // ₦100m / $100m: anything above is a typo, not a ticket

const SYMBOL: Record<Currency, string> = { NGN: "₦", USD: "$" };

export type ParseResult = { ok: true; minor: number } | { ok: false; error: string };

/**
 * Turn an amount typed by a person ("105500", "105,500", "₦105,500.50") into
 * integer minor units (kobo or cents). All money math in TarmacDue is integer.
 *
 * Strict on purpose: at most one leading currency sign, and commas only as
 * thousands separators in groups of three. "₦$1,05,500", "1,05,500",
 * "105,50" and "10,5500" are rejected instead of being silently rewritten.
 */
export const CURRENCY_MISMATCH = "Currency symbol doesn't match selected currency";

export function parseMajor(raw: string | number, label = "Amount", currency?: Currency): ParseResult {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { ok: false, error: `${label} must be a number.` };
    raw = String(raw);
  }
  const original = String(raw).trim();
  if (original === "") return { ok: false, error: `${label} is empty.` };

  let text = original.replace(/\s+/g, "");
  let negative = false;
  if (text.startsWith("-")) {
    negative = true;
    text = text.slice(1);
  }

  // one optional leading currency sign or code
  const lead = /^(₦|\$|NGN|USD)/i.exec(text);
  if (lead) {
    const token = lead[1].toUpperCase();
    const tokenCurrency: Currency = token === "₦" || token === "NGN" ? "NGN" : "USD";
    if (currency && tokenCurrency !== currency) return { ok: false, error: `${label}: ${CURRENCY_MISMATCH}.` };
    text = text.slice(lead[1].length);
  }
  if (/[₦$]|NGN|USD/i.test(text)) {
    if (currency) {
      const other = currency === "NGN" ? /\$|USD/i : /₦|NGN/i;
      if (other.test(text)) return { ok: false, error: `${label}: ${CURRENCY_MISMATCH}.` };
    }
    return { ok: false, error: `${label} has more than one currency sign. Use one, like ₦105,500.` };
  }
  if (text === "") return { ok: false, error: `${label} is empty.` };

  const [whole, frac, ...rest] = text.split(".");
  if (rest.length > 0) return { ok: false, error: `${label} must be a number with at most 2 decimal places.` };
  if (frac !== undefined && !/^\d{1,2}$/.test(frac)) {
    return { ok: false, error: `${label} must be a number with at most 2 decimal places.` };
  }
  const wholeOk = /^\d+$/.test(whole) || /^\d{1,3}(,\d{3})+$/.test(whole);
  if (!wholeOk) {
    if (/^[\d,]+$/.test(whole) && whole.includes(",")) {
      return { ok: false, error: `${label} has commas in the wrong place. Group thousands like 105,500.` };
    }
    return { ok: false, error: `${label} must be a number with at most 2 decimal places.` };
  }

  const digits = whole.replace(/,/g, "");
  const minor = Number(digits) * 100 + Number(((frac ?? "") + "00").slice(0, 2));
  if (!Number.isSafeInteger(minor)) return { ok: false, error: `${label} looks too large.` };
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
