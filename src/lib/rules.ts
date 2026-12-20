/**
 * TarmacDue rules engine.
 *
 * Every rule here comes from the Nigeria Civil Aviation Regulations 2023,
 * Part 19 (Consumer Protection), as published by the NCAA. Section numbers
 * are the ones printed in that document. All money is integer minor units
 * (kobo or cents); all durations are integer minutes.
 *
 * This is a passenger-rights tool, not legal advice.
 */
import { type Currency, formatMoney, half, parseMajor, percentOf } from "./money";

export type Scope = "domestic" | "international";
export type Disruption = "cancellation" | "delay" | "bag";
/** airline: the airline's own problem; unknown: airline gave no reason or said "operational"; extraordinary: weather, security, airport closure and the like */
export type Cause = "airline" | "unknown" | "extraordinary";
/**
 * what the passenger wants back when Part 19 gives a choice (19.9.1.1).
 * "flew": a delayed passenger who waited and took the delayed flight, so the ticket was used
 * and no refund of it is claimed (19.9.1.1(a) reimburses the unutilised ticket). Default for delays.
 */
export type Choice = "refund" | "reroute" | "flew";

export interface ClaimInput {
  scope: Scope;
  disruption: Disruption;
  cause: Cause;
  currency: Currency;
  /** ticket price as typed, in major units ("105500" or 105500) */
  fare?: string | number;
  /** cancellation: how long before the scheduled departure you were told, in minutes */
  noticeMinutes?: number;
  /** delay: how late the flight left (or is expected to leave), in minutes */
  delayMinutes?: number;
  /** cancellation, or a domestic delay beyond 3 hours: refund or a new flight */
  choice?: Choice;
  /**
   * if the airline offered a new flight: how many minutes after your original arrival it lands
   * (negative = it lands earlier). null = none offered; undefined = offered, arrival timing unknown.
   */
  rerouteLateMinutes?: number | null;
  /** if offered: how many minutes before your original departure the new flight leaves (0 = not earlier). null/undefined = unknown */
  rerouteEarlyMinutes?: number | null;
  /** the offered new flight's arrival timing is not known */
  rerouteLateUnknown?: boolean;
  /** bag: minutes since your flight arrived that the bag is still missing (or arrived after) */
  bagLateMinutes?: number;
  /** bag: checked-baggage fee you paid, as typed, in the fare currency (optional) */
  bagFee?: string | number;
  /** eligibility: the passenger already received the refund (or delayed-bag payment), so it is not claimed again */
  refundAlreadyPaid?: boolean;
  /** eligibility: the passenger already received Part 19 compensation, so it is not claimed again */
  compensationAlreadyPaid?: boolean;
  /** eligibility (baggage): the passenger already received the checked-bag fee refund, so it is not claimed again (separate from the first-needs payment) */
  bagFeeAlreadyPaid?: boolean;
}

export interface MoneyLine {
  key: string;
  label: string;
  minor: number;
  currency: Currency;
  cite: string;
  /** e.g. "₦105,500 × 25%" */
  math?: string;
}

export interface CareItem {
  key: string;
  label: string;
  cite: string;
}

export interface ClaimResult {
  ok: true;
  input: ClaimInput;
  /** money the airline owes now */
  lines: MoneyLine[];
  /** compensation the airline may refuse only if it proves extraordinary circumstances */
  atRisk: MoneyLine[];
  /** free assistance owed in kind */
  care: CareItem[];
  totals: { currency: Currency; minor: number }[];
  /** when refunds are due */
  deadline: { text: string; cite: string; days: number } | null;
  /** compensation that depends on facts not yet known (e.g. the offered flight's departure time) */
  conditional: MoneyLine[];
  /** true when compensation can't be settled until the missing timing is known */
  uncertain: boolean;
  /** one line on what the cause answer does to this claim */
  causeNote: string;
  /** domestic cancellation, new flight offered, arrival time unknown: the compensation range (full, or halved under 19.8.1.2) */
  compRange?: { full: number; reduced: number; currency: Currency; text: string };
  notes: string[];
  citations: string[];
}

export interface ClaimError {
  ok: false;
  errors: string[];
}

export const H = 60;
export const DAY = 24 * H;

export const RULES = {
  domesticCompPercent: 25, // 19.8.1.1(a)
  internationalCompPercent: 30, // 19.8.1.1(b)
  domesticNoticeMinutes: DAY, // 19.7.1.1(c): at least 24 hours
  internationalNoticeMinutes: 7 * DAY, // 19.7.1.1(d)(1): at least 7 days
  internationalShortNoticeMinutes: 3 * DAY, // 19.7.1.1(d)(2): between 3 and 7 days
  rerouteHalfDomesticMinutes: 1 * H, // 19.8.1.2
  rerouteHalfInternationalMinutes: 3 * H, // 19.8.1.2
  bagDomesticMinor: 10_000 * 100, // 19.18.2.1(a)(1): ₦10,000
  bagInternationalMinor: 170 * 100, // 19.18.2.1(a)(2): $170
} as const;

export const SOURCE = "NCAR 2023 Part 19";

/** shown for domestic delays over 6 hours; see docs/SOURCES.md for the two NCAA-published versions */
export const GAZETTE_DELAY_NOTE =
  "No automatic cash compensation has been calculated under the September 2023 Gazette version used by TarmacDue. Other NCAA-published guidance differs; confirm any additional entitlement with the NCAA.";

function fmtPct(fareText: string, pct: number) {
  return `${fareText} × ${pct}%`;
}

function asMinutes(value: number | undefined, label: string, errors: string[]): number {
  if (value === undefined || value === null) {
    errors.push(`${label} is missing.`);
    return 0;
  }
  if (Number.isNaN(value)) {
    errors.push(`${label} must be a number.`);
    return 0;
  }
  if (!Number.isFinite(value) || value < 0) {
    errors.push(`${label} can't be negative.`);
    return 0;
  }
  if (!Number.isInteger(value)) {
    errors.push(`${label} must be whole minutes.`);
    return 0;
  }
  if (value > 365 * DAY) {
    errors.push(`${label} looks too large.`);
    return 0;
  }
  return value;
}

/** like asMinutes, but allows negative values (a new flight that lands before the original arrival) */
function asSignedMinutes(value: number, label: string, errors: string[]): number {
  if (Number.isNaN(value)) {
    errors.push(`${label} must be a number.`);
    return 0;
  }
  if (!Number.isFinite(value)) {
    errors.push(`${label} must be a number.`);
    return 0;
  }
  if (!Number.isInteger(value)) {
    errors.push(`${label} must be whole minutes.`);
    return 0;
  }
  if (Math.abs(value) > 365 * DAY) {
    errors.push(`${label} looks too large.`);
    return 0;
  }
  return value;
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

export function hoursText(minutes: number): string {
  const h = Math.floor(minutes / H);
  const m = minutes % H;
  const hs = `${h} hour${h === 1 ? "" : "s"}`;
  const ms = `${m} minute${m === 1 ? "" : "s"}`;
  if (h === 0) return ms;
  if (m === 0) return hs;
  return `${hs} ${ms}`;
}

/**
 * Work out what Part 19 says the airline owes. Pure function: same input,
 * same claim card, so the judge demo and the tests agree.
 */
export function computeClaim(input: ClaimInput): ClaimResult | ClaimError {
  const errors: string[] = [];
  const lines: MoneyLine[] = [];
  const atRisk: MoneyLine[] = [];
  const conditional: MoneyLine[] = [];
  let uncertain = false;
  const care: CareItem[] = [];
  const notes: string[] = [];
  let deadline: ClaimResult["deadline"] = null;
  const domestic = input.scope === "domestic";
  const compPct = domestic ? RULES.domesticCompPercent : RULES.internationalCompPercent;
  const compCite = domestic ? "19.8.1.1(a)" : "19.8.1.1(b)";
  const extraordinary = input.cause === "extraordinary";

  let fareMinor = 0;
  const needsFare = input.disruption !== "bag";
  if (needsFare) {
    const parsed = parseMajor(input.fare ?? "", "Fare", input.currency);
    if (!parsed.ok) errors.push(parsed.error);
    else fareMinor = parsed.minor;
  }
  if (input.currency !== "NGN" && input.currency !== "USD") errors.push("Currency must be NGN or USD.");
  if (domestic && input.currency !== "NGN" && needsFare) errors.push("Domestic fares are in naira.");

  const fareText = () => formatMoney(fareMinor, input.currency);
  const refundDeadline = () => {
    deadline = domestic
      ? {
          text: "Refund due immediately if you paid cash; within 14 days if you paid by card, transfer or voucher.",
          cite: "19.9.1.1(a)",
          days: 14,
        }
      : { text: "Refund due within 14 days.", cite: "19.9.1.1(a)", days: 14 };
  };
  const pushRefund = (cite: string) => {
    lines.push({ key: "refund", label: "Full ticket refund", minor: fareMinor, currency: input.currency, cite });
    refundDeadline();
  };

  let causeNote = "";

  if (input.disruption === "cancellation") {
    const notice = asMinutes(input.noticeMinutes, "Notice time", errors);
    const late = input.rerouteLateMinutes;
    const rerouteOffered = late !== null;
    const lateUnknown = rerouteOffered && (late === undefined || input.rerouteLateUnknown === true);
    const rerouteLate = rerouteOffered && !lateUnknown ? asSignedMinutes(late as number, "New flight's arrival delay", errors) : 0;
    const earlyRaw = input.rerouteEarlyMinutes;
    const earlyKnown = rerouteOffered && earlyRaw !== null && earlyRaw !== undefined;
    const rerouteEarly = earlyKnown ? asMinutes(earlyRaw as number, "New flight's earlier departure", errors) : 0;
    if (errors.length) return { ok: false, errors };

    // 19.7.1.1(a)/(b): care while waiting, and the refund-or-reroute choice
    care.push({ key: "refreshments", label: "Refreshments while you wait", cite: "19.7.1.1(a), 19.10.1.1(a)" });
    care.push({ key: "calls", label: "Two free calls, SMS or emails", cite: "19.10.1.2" });
    if ((input.choice ?? "refund") === "refund") pushRefund("19.7.1.1(b), 19.9.1.1(a)");
    else notes.push("You chose a new flight instead of a refund: the airline must re-route you at the earliest opportunity (19.9.1.1(b)).");
    if (domestic) {
      notes.push("Stuck overnight waiting for a new flight? 19.7.1.1(a) applies the delay assistance in 19.6, which includes a hotel and transport (19.6.1.1(c)).");
    }

    // is compensation owed at all?
    let compOwed: boolean;
    let compReason: string;
    // an offered flight can remove compensation only if both its departure and its arrival timing are known
    const timingUnknown = rerouteOffered && (lateUnknown || (!domestic && !earlyKnown));
    if (domestic) {
      compOwed = notice < RULES.domesticNoticeMinutes;
      compReason = compOwed
        ? `You were told ${hoursText(notice)} before departure, under the 24 hours that 19.7.1.1(c) requires.`
        : `You were told ${hoursText(notice)} before departure. 24 hours or more of notice means no compensation (19.7.1.1(c)).`;
    } else if (notice >= RULES.internationalNoticeMinutes) {
      compOwed = false;
      compReason = `You were told ${hoursText(notice)} before departure. 7 days or more of notice means no compensation (19.7.1.1(d)(1)).`;
    } else if (
      rerouteOffered &&
      !timingUnknown &&
      notice >= RULES.internationalShortNoticeMinutes &&
      rerouteEarly <= 2 * H &&
      rerouteLate < 4 * H
    ) {
      // 19.7.1.1(d)(2): 3-7 days, depart not more than 2 h early, arrive less than 4 h late
      compOwed = false;
      compReason =
        "Told 3 to 7 days ahead and offered a flight leaving no more than 2 hours early and landing less than 4 hours late: no compensation (19.7.1.1(d)(2)).";
    } else if (rerouteOffered && !timingUnknown && rerouteEarly <= 1 * H && rerouteLate < 2 * H) {
      // 19.7.1.1(d)(3): under 7 days, depart not more than 1 h early, arrive less than 2 h late
      compOwed = false;
      compReason =
        "Told under 7 days ahead but offered a flight leaving no more than 1 hour early and landing less than 2 hours late: no compensation (19.7.1.1(d)(3)).";
    } else {
      compOwed = true;
      compReason = `You were told ${hoursText(notice)} before departure, under the 7 days that 19.7.1.1(d) requires.`;
      if (rerouteOffered && !timingUnknown && notice < RULES.internationalNoticeMinutes) {
        compReason +=
          " The flight offered doesn't meet both timing conditions (departure and arrival) that would remove compensation (19.7.1.1(d)(2)/(3)).";
      }
    }
    if (domestic && rerouteOffered && lateUnknown && compOwed) {
      uncertain = true;
      notes.push(
        "The airline offered you another flight, but its arrival time isn't known. If it lands within 1 hour of your original arrival, the airline may halve the compensation (19.8.1.2), so the compensation below is uncertain until you add the arrival time.",
      );
    }
    if (!domestic && timingUnknown && notice < RULES.internationalNoticeMinutes) {
      compOwed = true;
      uncertain = true;
      compReason =
        "The airline offered another flight, but its departure or arrival timing isn't known. Whether that offer removes compensation depends on both (19.7.1.1(d)(2)/(3)), so the compensation below is uncertain until you add the times.";
    }
    notes.push(compReason);

    if (compOwed) {
      let comp = percentOf(fareMinor, compPct);
      let math = fmtPct(fareText(), compPct);
      let cite = `${domestic ? "19.7.1.1(c)" : "19.7.1.1(d)"}, ${compCite}`;
      const halfLimit = domestic ? RULES.rerouteHalfDomesticMinutes : RULES.rerouteHalfInternationalMinutes;
      if (rerouteOffered && !lateUnknown && rerouteLate <= halfLimit) {
        comp = half(comp);
        math += " × 50%";
        cite += ", 19.8.1.2";
        notes.push(
          `The new flight offered lands within ${domestic ? "1 hour" : "3 hours"} of your original arrival, so the airline may halve the compensation (19.8.1.2).`,
        );
      }
      const line: MoneyLine = { key: "compensation", label: `Compensation (${compPct}% of fare)`, minor: comp, currency: input.currency, cite, math };
      if (uncertain) conditional.push(line);
      else if (extraordinary) atRisk.push(line);
      else lines.push(line);
    }
    causeNote = causeText(input.cause, compOwed, "19.7.1.3", lines.some((l) => l.key === "refund"));
  } else if (input.disruption === "delay") {
    if (!domestic) {
      // the published Part 19 PDF prints no international-delay rules; out of scope, see README Limits
      return {
        ok: false,
        errors: [
          "International flight delays are not currently supported. This calculator covers domestic flight delays, international cancellations, and delayed baggage.",
        ],
      };
    }
    const delay = asMinutes(input.delayMinutes, "Delay", errors);
    if (errors.length) return { ok: false, errors };

    {
      if (delay >= 2 * H) {
        care.push({ key: "refreshments", label: "Refreshments", cite: "19.6.1.1(a), 19.10.1.1(a)" });
        care.push({ key: "calls", label: "Two free calls, SMS or emails", cite: "19.6.1.1(a), 19.10.1.2" });
      }
      // Default for a delay: the passenger waited and took the flight, so the ticket was used.
      const choice = input.choice ?? "flew";
      if (delay > 3 * H) {
        if (choice === "refund") pushRefund("19.6.1.1(b), 19.9.1.1(a)");
        else if (choice === "reroute")
          notes.push("Past 3 hours you can take a refund or a new flight; you chose a new flight (19.6.1.1(b), 19.9.1.1(b)).");
        else
          notes.push(
            "You waited and took the delayed flight, so no ticket refund is counted: a refund under 19.9.1.1(a) is for the unutilised ticket, which applies if you choose not to travel after a delay beyond 3 hours (19.6.1.1(b)).",
          );
      } else if (choice === "refund" || choice === "reroute") {
        notes.push("The refund or new-flight choice starts only beyond 3 hours (19.6.1.1(b)).");
      }
      if (delay < 2 * H) notes.push("Under 2 hours, the airline only has to tell you the reason within 30 minutes of departure time (19.6.1.1).");
      else if (delay <= 3 * H) notes.push("The refund option starts beyond 3 hours (19.6.1.1(b)).");
      if (delay >= 2 * H)
        notes.push(
          "The September 2023 Gazette version of Part 19 used by TarmacDue gives care for a domestic delay, and beyond 3 hours a refund or a new flight if you choose not to travel (19.6.1.1).",
        );
      if (delay > 6 * H) notes.push(GAZETTE_DELAY_NOTE);
      if (delay >= 2 * H) notes.push("Delayed between 10 PM and 4 AM, or the airport closed? You're also owed a hotel and transport (19.6.1.1(c)).");
      causeNote =
        "The cause doesn't change a domestic delay in this calculator: the September 2023 Gazette version used by TarmacDue gives care, and beyond 3 hours a refund or a new flight if you choose not to travel, whatever the cause (19.6.1.1).";
    }
  } else if (input.disruption === "bag") {
    const late = asMinutes(input.bagLateMinutes, "Bag delay", errors);
    let feeMinor = 0;
    const feeRaw = input.bagFee;
    if (feeRaw !== undefined && feeRaw !== null && String(feeRaw).trim() !== "") {
      const parsed = parseMajor(feeRaw, "Bag fee", input.currency);
      if (!parsed.ok) errors.push(parsed.error);
      else feeMinor = parsed.minor;
    }
    if (errors.length) return { ok: false, errors };

    lines.push({
      key: "first-needs",
      label: "First-needs payment, delayed bag",
      minor: domestic ? RULES.bagDomesticMinor : RULES.bagInternationalMinor,
      currency: domestic ? "NGN" : "USD",
      cite: domestic ? "19.18.2.1(a)(1)" : "19.18.2.1(a)(2)",
    });
    care.push({ key: "next-flight", label: "Your bag on the next flight with space, delivered to you", cite: "19.18.2.1(a)" });
    if (late > DAY) {
      if (feeMinor > 0) {
        lines.push({ key: "bag-fee", label: "Checked-bag fee refund", minor: feeMinor, currency: input.currency, cite: "19.18.2.1(d)" });
      } else {
        notes.push("Paid a checked-bag fee? Not delivered within 24 hours means that fee comes back too (19.18.2.1(d)).");
      }
    } else if (feeMinor > 0) {
      notes.push("The checked-bag fee comes back if the bag isn't delivered within 24 hours of arrival (19.18.2.1(d)).");
    }
    const lostAfter = domestic ? 7 * DAY : 21 * DAY;
    if (late > lostAfter) {
      notes.push(
        `Missing more than ${domestic ? "7" : "21"} days: the bag is presumed lost (19.18.2.1(c)), and compensation follows the Civil Aviation Act (19.18.2.1(b)).`,
      );
    }
    notes.push("The NCAA restated this ₦10,000 domestic / $170 international first-needs payment on 25 Oct 2024.");
    deadline = {
      text: "The first-needs payment is to be tendered immediately.",
      cite: "19.18.2.1(a)",
      days: 0,
    };
    causeNote = "The cause doesn't change the delayed-bag payment.";
  } else {
    return { ok: false, errors: ["Pick cancellation, delay or delayed bag."] };
  }

  const isRefundLine = (l: MoneyLine) => l.key === "refund" || l.key === "first-needs";
  const isFeeLine = (l: MoneyLine) => l.key === "bag-fee";
  const feeAlready = input.disruption === "bag" && !!input.bagFeeAlreadyPaid;
  if (feeAlready) {
    const before = lines.length;
    for (let k = lines.length - 1; k >= 0; k--) if (isFeeLine(lines[k])) lines.splice(k, 1);
    if (lines.length !== before) notes.push("You said you already received your checked-bag fee refund, so it isn't claimed again.");
  }
  if (input.refundAlreadyPaid) {
    const before = lines.length;
    for (let k = lines.length - 1; k >= 0; k--) if (isRefundLine(lines[k])) lines.splice(k, 1);
    if (lines.length !== before) {
      notes.push(
        input.disruption === "bag"
          ? "You said you already received the delayed-bag first-needs payment, so it isn't claimed again. The checked-bag fee refund is separate."
          : "You said you already received the refund, so it isn't claimed again. Compensation is separate and can still be claimed.",
      );
      if (!lines.some(isRefundLine)) deadline = null;
    }
  }
  if (input.compensationAlreadyPaid) {
    const had = [...lines, ...atRisk, ...conditional].some((l) => l.key === "compensation");
    for (const arr of [lines, atRisk, conditional]) for (let k = arr.length - 1; k >= 0; k--) if (arr[k].key === "compensation") arr.splice(k, 1);
    if (had) {
      notes.push("You said you already received Part 19 compensation, so it isn't claimed again. A refund you haven't received can still be claimed.");
      uncertain = false;
    }
  }

  let compRange: ClaimResult["compRange"];
  const condComp = conditional.find((l) => l.key === "compensation");
  if (domestic && input.disruption === "cancellation" && uncertain && condComp) {
    const reduced = half(condComp.minor);
    compRange = {
      full: condComp.minor,
      reduced,
      currency: condComp.currency,
      text:
        "Compensation is uncertain: " +
        formatMoney(condComp.minor, condComp.currency) +
        " if the offered flight lands more than 1 hour from your original arrival, or " +
        formatMoney(reduced, condComp.currency) +
        " if it lands within 1 hour (19.8.1.2).",
    };
  }

  const totalsMap = new Map<Currency, number>();
  for (const l of lines) totalsMap.set(l.currency, (totalsMap.get(l.currency) ?? 0) + l.minor);
  const totals = [...totalsMap.entries()].map(([currency, minor]) => ({ currency, minor }));

  const citations = unique(
    [...lines, ...atRisk, ...conditional, ...care]
      .flatMap((x) => x.cite.split(", "))
      .concat(deadline ? [(deadline as { cite: string }).cite] : []),
  ).sort(compareCites);

  return {
    ok: true,
    input,
    lines,
    atRisk,
    care: dedupeCare(care),
    totals,
    deadline,
    conditional,
    uncertain,
    causeNote,
    notes,
    citations,
    compRange,
  };
}

export type ClaimOutcome = "monetary" | "non-monetary" | "none";

/**
 * Three outcomes for letters:
 *  - monetary: cash is claimed (refund, compensation, conditional compensation or delayed-bag payment)
 *  - non-monetary: no cash, but Part 19 gives re-routing or free care/assistance
 *  - none: no supported Part 19 entitlement identified
 */
export function claimOutcome(r: ClaimResult): ClaimOutcome {
  if (r.lines.length > 0 || r.atRisk.length > 0 || r.conditional.length > 0) return "monetary";
  const wantsReroute =
    r.input.choice === "reroute" &&
    (r.input.disruption === "cancellation" || (r.input.disruption === "delay" && (r.input.delayMinutes ?? 0) > 3 * H));
  if (wantsReroute || r.care.length > 0) return "non-monetary";
  return "none";
}

function dedupeCare(items: CareItem[]): CareItem[] {
  const seen = new Set<string>();
  return items.filter((c) => (seen.has(c.key) ? false : (seen.add(c.key), true)));
}

function causeText(cause: Cause, compOwed: boolean, exemptionCite: string, hasRefund: boolean): string {
  const refund = hasRefund ? " Your refund stands either way." : "";
  if (!compOwed) return `No compensation applies here, so the cause doesn't change this claim.${refund}`;
  if (cause === "extraordinary") {
    return `Weather, security and similar causes let the airline refuse the compensation, but only if it proves the cause was beyond its control and unavoidable (${exemptionCite}).${refund}`;
  }
  if (cause === "unknown") {
    return `No reason, or just "operational reasons"? The airline must prove extraordinary circumstances to refuse compensation (${exemptionCite}), so claim it and ask for that proof in writing.`;
  }
  return `The airline's own problem (crew, scheduling, a fault it could have prevented, overbooking) isn't covered by the exemption in ${exemptionCite}.`;
}

/** sort "19.6.1.1(a)" style citations numerically */
export function compareCites(a: string, b: string): number {
  const parse = (s: string) => s.split(/[.()]/).filter(Boolean).map((p) => (/^\d+$/.test(p) ? Number(p) : p));
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i];
    const y = pb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x) < String(y) ? -1 : 1;
  }
  return 0;
}
