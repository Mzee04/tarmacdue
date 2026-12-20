/**
 * Form state for TarmacDue, kept separate from the page so the sample /
 * personal-flight rules can be unit tested.
 *
 * Two modes:
 *  - "sample": the "Fire it for me" demo (Lagos → Abuja, Adaeze Okafor, Sample Air).
 *  - "personal": the passenger's own flight, which starts blank.
 * An edit made while the sample is showing keeps the whole session in SAMPLE
 * mode (the SAMPLE badge stays), so example values are never silently passed
 * off as a real flight. Sample mode ends only when the passenger clicks
 * "Use my own flight" (blank personal claim) or explicitly confirms
 * "Use these values as my real flight" (which clears the sample identity).
 */
import type { Currency } from "./money";
import type { Cause, Choice, Disruption, Scope } from "./rules";
import { SAMPLE_DETAILS } from "./sample";

export type Mode = "sample" | "personal";

export interface Form {
  cause: Cause;
  disruption: Disruption;
  scope: Scope;
  currency: Currency;
  fare: string;
  noticeH: string;
  noticeM: string;
  delayH: string;
  delayM: string;
  /** cancellation: refund or new flight. delay: flew (default), refund or new flight */
  choice: Choice;
  rerouteOffered: boolean;
  /** arrival: later or earlier than the original arrival, plus hours/minutes; "" = not known */
  rerouteArrival: "later" | "earlier" | "";
  rerouteH: string;
  rerouteM: string;
  /** departure: how much earlier the new flight leaves; "" = not known */
  rerouteEarlyH: string;
  rerouteEarlyM: string;
  bagH: string;
  bagFee: string;
}

export interface Details {
  passengerName?: string;
  airline?: string;
  flightNumber?: string;
  /** YYYY-MM-DD from the date picker, or free text */
  flightDate?: string;
  from?: string;
  to?: string;
  bookingRef?: string;
}

export type DetailKey = keyof Details;

export interface EscalationState {
  contacted: boolean;
  contactDate: string;
  airlineReply: "" | "none" | "refused" | "unresolved" | "resolved";
}

export interface Eligibility {
  covered: boolean;
  confirmed: boolean;
  airlineInitiated: boolean;
  /** opt-in deduction: ticked ONLY if the refund was already received (baggage: the delayed-bag first-needs payment). Unticked = not received. */
  refundAlreadyReceived: boolean;
  /** opt-in deduction: ticked ONLY if Part 19 compensation was already received. Unticked = not received. */
  compensationAlreadyReceived: boolean;
  /** baggage opt-in deduction: ticked ONLY if the checked-bag fee refund was already received */
  bagFeeAlreadyReceived: boolean;
  unusedPortion: boolean;
}

export type EligibilityKey = keyof Eligibility;

export interface ClaimState {
  mode: Mode;
  fired: boolean;
  form: Form;
  details: Details;
  escalation: EscalationState;
  eligibility: Eligibility;
}

export const SAMPLE_FORM: Form = {
  cause: "unknown",
  disruption: "cancellation",
  scope: "domestic",
  currency: "NGN",
  fare: "105,500",
  noticeH: "2",
  noticeM: "0",
  delayH: "7",
  delayM: "0",
  choice: "refund",
  rerouteOffered: false,
  rerouteArrival: "later",
  rerouteH: "0",
  rerouteM: "45",
  rerouteEarlyH: "0",
  rerouteEarlyM: "0",
  bagH: "30",
  bagFee: "",
};

/** personal mode starts blank: no fare, no times, so no amount is computed until the passenger types */
export const BLANK_FORM: Form = {
  cause: "unknown",
  disruption: "cancellation",
  scope: "domestic",
  currency: "NGN",
  fare: "",
  noticeH: "",
  noticeM: "",
  delayH: "",
  delayM: "",
  choice: "refund",
  rerouteOffered: false,
  rerouteArrival: "",
  rerouteH: "",
  rerouteM: "",
  rerouteEarlyH: "",
  rerouteEarlyM: "",
  bagH: "",
  bagFee: "",
};

export const BLANK_DETAILS: Details = {
  passengerName: "",
  airline: "",
  flightNumber: "",
  flightDate: "",
  from: "",
  to: "",
  bookingRef: "",
};

export const BLANK_ESCALATION: EscalationState = { contacted: false, contactDate: "", airlineReply: "" };

/** sample mode: pre-confirmed so the 1-click demo works instantly */
export const DEFAULT_ELIGIBILITY: Eligibility = {
  covered: true,
  confirmed: true,
  airlineInitiated: true,
  refundAlreadyReceived: false,
  compensationAlreadyReceived: false,
  bagFeeAlreadyReceived: false,
  unusedPortion: true,
};

/** personal mode: nothing confirmed until the passenger ticks it; the "already received" deductions start unticked (= not received) */
export const UNCONFIRMED_ELIGIBILITY: Eligibility = {
  covered: false,
  confirmed: false,
  airlineInitiated: false,
  refundAlreadyReceived: false,
  compensationAlreadyReceived: false,
  bagFeeAlreadyReceived: false,
  unusedPortion: false,
};

export interface EligibilityQuestion {
  key: EligibilityKey;
  label: string;
  why: string;
  /**
   * confirm: must be ticked before an estimate or letter.
   * refund / compensation / bagFee: optional "already received" deductions, ticked ONLY if true; they remove only that part.
   */
  effect: "confirm" | "refund" | "compensation" | "bagFee";
  /** true for the optional "already received" deductions, which are never required */
  optional?: boolean;
}

const Q_COVERED: EligibilityQuestion = {
  key: "covered",
  label: "This flight was within, from, or into Nigeria",
  why: "Part 19 applies to flights within Nigeria, flights from Nigeria, and flights into Nigeria from abroad unless you were already compensated there (19.2.1.1).",
  effect: "confirm",
};
const Q_UNUSED: EligibilityQuestion = {
  key: "unusedPortion",
  label: "The ticket price I entered is for the affected, unused part of the trip",
  why: "A refund covers the unutilised ticket, for the part or parts of the journey not made (19.9.1.1(a)).",
  effect: "confirm",
};

/** is a ticket refund part of this claim? (so refund-related questions apply) */
export function refundRelevant(form: Pick<Form, "disruption" | "choice">): boolean {
  if (form.disruption === "cancellation") return form.choice !== "reroute";
  if (form.disruption === "delay") return form.choice === "refund";
  return false;
}

/** eligibility questions tailored to the disruption (and, for delays, to what the passenger did) */
export function eligibilityQuestions(form: Pick<Form, "disruption" | "scope" | "choice">): EligibilityQuestion[] {
  if (form.disruption === "bag") {
    return [
      Q_COVERED,
      {
        key: "confirmed",
        label: "I travelled on this flight with my bag checked in",
        why: "The delayed-baggage rules apply to a checked bag on a flight you took (19.18.2.1).",
        effect: "confirm",
      },
      {
        key: "refundAlreadyReceived",
        label: "I already received the delayed-bag first-needs payment for this bag (tick only if true)",
        why: "If the airline already paid the delayed-bag first-needs payment, there is nothing left to claim for it. The checked-bag fee refund is separate.",
        effect: "refund",
        optional: true,
      },
      {
        key: "bagFeeAlreadyReceived",
        label: "I already received my checked-bag fee refund (tick only if true)",
        why: "The checked-bag fee refund (19.18.2.1(d)) is separate from the first-needs payment, so each is deducted only if you tick it.",
        effect: "bagFee",
        optional: true,
      },
    ];
  }
  const refund = refundRelevant(form);
  const out: EligibilityQuestion[] = [
    Q_COVERED,
    form.disruption === "cancellation"
      ? {
          key: "confirmed",
          label: "I had a confirmed booking on this flight",
          why: "Part 19 applies to passengers with a confirmed reservation (19.2.1.2).",
          effect: "confirm",
        }
      : {
          key: "confirmed",
          label: "I had a confirmed booking and checked in on time",
          why: "Part 19 applies to passengers with a confirmed reservation who present themselves for check-in on time, except for cancellations (19.2.1.2).",
          effect: "confirm",
        },
    form.disruption === "cancellation"
      ? {
          key: "airlineInitiated",
          label: "The airline cancelled the flight (I didn't cancel my own booking)",
          why: "Part 19's cancellation rights cover disruption by the airline, not a booking you cancelled yourself.",
          effect: "confirm",
        }
      : {
          key: "airlineInitiated",
          label: "The airline delayed the flight (I didn't miss it or change it myself)",
          why: "Part 19's delay rights cover disruption by the airline, not a flight you missed or changed yourself.",
          effect: "confirm",
        },
  ];
  if (refund) {
    out.push({
      key: "refundAlreadyReceived",
      label: "I already received a refund for this ticket (tick only if true)",
      why: "If the airline already refunded the ticket, the refund isn't claimed again. Compensation is separate. Leave unticked if you haven't received it.",
      effect: "refund",
      optional: true,
    });
  }
  if (form.disruption === "cancellation") {
    out.push({
      key: "compensationAlreadyReceived",
      label: "I already received Part 19 compensation for this disruption (tick only if true)",
      why: "If the airline already paid the Part 19 compensation, it isn't claimed again. A refund is separate. Leave unticked if you haven't received it.",
      effect: "compensation",
      optional: true,
    });
  }
  if (refund) out.push(Q_UNUSED);
  if (form.disruption === "delay" && form.choice === "flew") {
    out.push({
      key: "unusedPortion",
      label: "I used this ticket on the delayed flight (I didn't get a refund or rebooking instead)",
      why: "A passenger who waited and took the delayed flight claims care, not a refund of the used ticket (19.6.1.1(b), 19.9.1.1(a)).",
      effect: "confirm",
    });
  }
  return out;
}

export interface EligibilityStatus {
  /** core questions not yet confirmed: no estimate and no letter until they are ticked */
  unconfirmed: string[];
  /** the refund (baggage: delayed-bag first-needs payment) is not claimed because the passenger ticked "already received" */
  refundAlreadyPaid: boolean;
  /** compensation is not claimed because the passenger ticked "already received" */
  compensationAlreadyPaid: boolean;
  /** baggage: the checked-bag fee refund is not claimed because the passenger ticked "already received" */
  bagFeeAlreadyPaid: boolean;
  /** notes to show on the card */
  notes: string[];
}

export function eligibilityStatus(e: Eligibility, form: Pick<Form, "disruption" | "scope" | "choice">): EligibilityStatus {
  const qs = eligibilityQuestions(form);
  const unconfirmed = qs.filter((q) => q.effect === "confirm" && !e[q.key]).map((q) => q.why);
  // deductions are positive opt-ins: unticked means NOT received, so nothing is dropped
  const refundAlreadyPaid = qs.some((q) => q.effect === "refund") && !!e.refundAlreadyReceived;
  const compensationAlreadyPaid = qs.some((q) => q.effect === "compensation") && !!e.compensationAlreadyReceived;
  const bagFeeAlreadyPaid = qs.some((q) => q.effect === "bagFee") && !!e.bagFeeAlreadyReceived;
  const notes: string[] = [];
  if (refundAlreadyPaid)
    notes.push(
      form.disruption === "bag"
        ? "Delayed-bag first-needs payment already received: it isn't claimed. The checked-bag fee refund is separate."
        : "Refund already received: the refund isn't claimed. Compensation can still be claimed.",
    );
  if (bagFeeAlreadyPaid) notes.push("Checked-bag fee refund already received: it isn't claimed. The delayed-bag first-needs payment is separate.");
  if (compensationAlreadyPaid)
    notes.push("Compensation already received: compensation isn't claimed. A refund can still be claimed.");
  return { unconfirmed, refundAlreadyPaid, compensationAlreadyPaid, bagFeeAlreadyPaid, notes };
}

/** the step number of the eligibility check: the Cause step (2) is only shown for cancellations */
export function eligibilityStepNumber(disruption: Disruption): number {
  return disruption === "cancellation" ? 3 : 2;
}

export const INITIAL_STATE: ClaimState = {
  mode: "sample",
  fired: false,
  form: SAMPLE_FORM,
  details: { ...SAMPLE_DETAILS, flightDate: "2026-12-20" },
  escalation: BLANK_ESCALATION,
  eligibility: DEFAULT_ELIGIBILITY,
};

const DETAIL_KEYS: DetailKey[] = ["passengerName", "airline", "flightNumber", "flightDate", "from", "to", "bookingRef"];

/** clear every sample detail except the one the passenger is typing now */
export function stripSampleDetails(details: Details, keep?: DetailKey): Details {
  const next: Details = { ...details };
  for (const k of DETAIL_KEYS) {
    if (k === keep) continue;
    if ((next[k] ?? "") === SAMPLE_DETAIL_VALUES[k]) next[k] = "";
  }
  return next;
}

export const SAMPLE_DETAIL_VALUES: Record<DetailKey, string> = {
  passengerName: SAMPLE_DETAILS.passengerName ?? "",
  airline: SAMPLE_DETAILS.airline ?? "",
  flightNumber: SAMPLE_DETAILS.flightNumber ?? "",
  flightDate: "2026-12-20",
  from: SAMPLE_DETAILS.from ?? "",
  to: SAMPLE_DETAILS.to ?? "",
  bookingRef: SAMPLE_DETAILS.bookingRef ?? "",
};

/** true while any sample identity (name, airline, flight, booking, route) is still filled in */
export function hasSampleIdentity(details: Details): boolean {
  return DETAIL_KEYS.some((k) => (details[k] ?? "") !== "" && (details[k] ?? "") === SAMPLE_DETAIL_VALUES[k]);
}

/** "Fire it for me": load the sample */
export function fireSample(): ClaimState {
  return { ...INITIAL_STATE, fired: true };
}

/** "Start over": back to the unfired sample SMS */
export function startOver(): ClaimState {
  return { ...INITIAL_STATE };
}

/** "Use my own flight": personal mode with blank inputs and no sample identity */
export function useOwnFlight(s: ClaimState): ClaimState {
  return {
    ...s,
    mode: "personal",
    fired: true,
    form: { ...BLANK_FORM },
    details: { ...BLANK_DETAILS },
    escalation: { ...BLANK_ESCALATION },
    eligibility: { ...UNCONFIRMED_ELIGIBILITY },
  };
}

/**
 * "Use these values as my real flight": leave sample mode but keep the values
 * on screen. The sample identity (Adaeze Okafor, Sample Air, XX 123, ABC123) is
 * cleared so a real letter is never signed or addressed with demo names, and
 * eligibility starts unconfirmed like any personal claim.
 */
export function confirmSampleAsReal(s: ClaimState): ClaimState {
  if (s.mode !== "sample") return s;
  return {
    ...s,
    mode: "personal",
    fired: true,
    details: stripSampleDetails(s.details),
    escalation: { ...BLANK_ESCALATION },
    eligibility: { ...UNCONFIRMED_ELIGIBILITY },
  };
}

/** edit a calculation field (in sample mode the session stays SAMPLE) */
export function editForm<K extends keyof Form>(s: ClaimState, key: K, value: Form[K]): ClaimState {
  let next = s;
  const form: Form = { ...next.form, [key]: value };
  // a different disruption asks different eligibility statements under the same keys, so never carry ticks over
  if (key === "disruption" && value !== next.form.disruption) {
    next = { ...next, eligibility: { ...(next.mode === "sample" ? DEFAULT_ELIGIBILITY : UNCONFIRMED_ELIGIBILITY) } };
  } else if (key === "choice" && value !== next.form.choice && next.mode === "personal") {
    // refund vs "I still took the flight" swap the unused-ticket statement for its opposite: ask again
    next = { ...next, eligibility: { ...next.eligibility, unusedPortion: false } };
  }
  // switching to a delay: the default is that the passenger waited and took the flight
  if (key === "disruption" && value === "delay" && next.form.disruption !== "delay") form.choice = "flew";
  if (key === "disruption" && value === "cancellation" && form.choice === "flew") form.choice = "refund";
  // never silently change the passenger's flight type
  next = { ...next, fired: true, form };
  return next;
}

/** the cause buttons under the card change the cause of the same flight, so the sample stays the sample */
export function editCause(s: ClaimState, cause: Cause): ClaimState {
  return { ...s, fired: true, form: { ...s.form, cause } };
}

/** edit a letter detail (in sample mode the session stays SAMPLE) */
export function editDetail(s: ClaimState, key: DetailKey, value: string): ClaimState {
  const next = s;
  return { ...next, details: { ...next.details, [key]: value } };
}

export function editEscalation<K extends keyof EscalationState>(s: ClaimState, key: K, value: EscalationState[K]): ClaimState {
  return { ...s, escalation: { ...s.escalation, [key]: value } };
}

export function editEligibility(s: ClaimState, key: EligibilityKey, value: boolean): ClaimState {
  return { ...s, eligibility: { ...s.eligibility, [key]: value } };
}

export type DurationParse = { ok: true; minutes: number } | { ok: false; error: string };

/**
 * hours + minutes boxes -> whole minutes, validated independently:
 *  - each box is a whole number (no "1.5" minutes, no rounding)
 *  - no negative magnitudes ("-2" hours is rejected before any earlier/later direction)
 *  - minutes must be 0-59 when hours are also filled in
 */
export function parseDuration(h: string, m: string, label: string, hoursOnly = false): DurationParse {
  const ht = h.trim();
  const mt = hoursOnly ? "" : m.trim();
  const whole = /^\d+$/;
  if (ht.startsWith("-") || mt.startsWith("-")) return { ok: false, error: label + " can't be negative." };
  if (ht !== "" && !whole.test(ht)) return { ok: false, error: label + ": hours must be a whole number, like 2." };
  if (mt !== "" && !whole.test(mt)) return { ok: false, error: label + ": minutes must be a whole number, like 30." };
  const hh = ht === "" ? 0 : Number(ht);
  const mm = mt === "" ? 0 : Number(mt);
  if (!Number.isSafeInteger(hh) || !Number.isSafeInteger(mm)) return { ok: false, error: label + " looks too large." };
  if (ht !== "" && mm > 59) return { ok: false, error: label + ": minutes must be 0-59 when hours are filled in." };
  const total = hh * 60 + mm;
  if (total > 365 * 24 * 60) return { ok: false, error: label + " looks too large." };
  return { ok: true, minutes: total };
}

/** hours + minutes boxes -> whole minutes; NaN if invalid (never negative, never rounded) */
export function toMinutes(h: string, m: string): number {
  const r = parseDuration(h, m, "Time");
  return r.ok ? r.minutes : Number.NaN;
}

/** duration errors for every time field in use, keyed like the form's field errors */
export function durationErrors(form: Form): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const check = (key: string, h: string, m: string, label: string, hoursOnly = false) => {
    const r = parseDuration(h, m, label, hoursOnly);
    if (!r.ok) out[key] = [r.error];
  };
  if (form.disruption === "cancellation") {
    check("notice", form.noticeH, form.noticeM, "Notice time");
    if (form.rerouteOffered) {
      if (form.rerouteArrival !== "") check("arrival", form.rerouteH, form.rerouteM, "New flight's arrival difference");
      if (form.scope === "international") check("early", form.rerouteEarlyH, form.rerouteEarlyM, "New flight's earlier departure");
    }
  }
  if (form.disruption === "delay" && !(form.scope === "international")) check("delay", form.delayH, form.delayM, "Delay");
  if (form.disruption === "bag") check("bag", form.bagH, "", "Bag delay", true);
  return out;
}

export const blank = (h: string, m: string) => h.trim() === "" && m.trim() === "";

/** true in personal mode before the passenger has typed the facts the claim needs */
export function needsInput(form: Form): boolean {
  if (form.disruption === "bag") return blank(form.bagH, "");
  if (form.fare.trim() === "") return true;
  if (form.disruption === "cancellation") return blank(form.noticeH, form.noticeM);
  if (form.disruption === "delay") return blank(form.delayH, form.delayM);
  return false;
}

/** map the form to engine input for re-routing timing */
export function rerouteTiming(form: Form): { rerouteLateMinutes: number | null | undefined; rerouteLateUnknown?: boolean; rerouteEarlyMinutes: number | null } {
  if (form.disruption !== "cancellation" || !form.rerouteOffered) return { rerouteLateMinutes: null, rerouteEarlyMinutes: null };
  const lateUnknown = form.rerouteArrival === "" || blank(form.rerouteH, form.rerouteM);
  const mag = toMinutes(form.rerouteH, form.rerouteM);
  const rerouteLateMinutes = lateUnknown ? undefined : form.rerouteArrival === "earlier" ? -mag : mag;
  const earlyUnknown = blank(form.rerouteEarlyH, form.rerouteEarlyM);
  return {
    rerouteLateMinutes,
    rerouteLateUnknown: lateUnknown,
    rerouteEarlyMinutes: earlyUnknown ? null : toMinutes(form.rerouteEarlyH, form.rerouteEarlyM),
  };
}

/** evidence checklist items, by disruption */
export function evidenceItems(disruption: Disruption, rerouteOffered: boolean): string[] {
  const base = ["Booking confirmation or e-ticket", "Payment receipt or bank statement line"];
  if (disruption === "cancellation") base.push("Cancellation SMS or email (showing when you were told)");
  else if (disruption === "delay") base.push("Delay notice, and the actual departure time");
  else base.push("Baggage tag and delayed-bag report (PIR) from the airline");
  if (disruption !== "bag") base.push("Boarding pass, if you were given one");
  if (disruption === "cancellation" && rerouteOffered) base.push("The alternative flight the airline offered, with its times");
  if (disruption === "delay") base.push("Receipts for food or a hotel you paid for yourself");
  base.push("Previous letters or emails to the airline, and any reply");
  return base;
}
