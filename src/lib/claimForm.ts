/**
 * Form state for TarmacDue, kept separate from the page so the sample /
 * personal-flight rules can be unit tested.
 *
 * Two modes:
 *  - "sample": the "Fire it for me" demo (Lagos → Abuja, Adaeze Okafor, Sample Air).
 *  - "personal": the passenger's own flight, which starts blank.
 * Any edit made while the sample is showing leaves sample mode and clears every
 * sample detail the passenger didn't type, so a letter can never go to
 * "Sample Air" or be signed "Adaeze Okafor" by accident.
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
  airlineReply: "" | "none" | "refused" | "unresolved";
}

export interface Eligibility {
  covered: boolean;
  confirmed: boolean;
  airlineInitiated: boolean;
  notPaid: boolean;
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

export const DEFAULT_ELIGIBILITY: Eligibility = {
  covered: true,
  confirmed: true,
  airlineInitiated: true,
  notPaid: true,
  unusedPortion: true,
};

export const ELIGIBILITY_QUESTIONS: { key: EligibilityKey; label: string; why: string }[] = [
  {
    key: "covered",
    label: "The flight is covered by Nigerian rules: it left Nigeria, or it flew into Nigeria from abroad",
    why: "Part 19 applies to flights within Nigeria, flights from Nigeria, and flights into Nigeria from abroad unless you were already compensated there (19.2.1.1).",
  },
  {
    key: "confirmed",
    label: "I had a confirmed booking and, unless it was cancelled, checked in on time",
    why: "Part 19 applies to passengers with a confirmed reservation who present themselves for check-in on time, except for cancellations (19.2.1.2).",
  },
  {
    key: "airlineInitiated",
    label: "The airline cancelled or delayed the flight (I didn't cancel my own booking)",
    why: "Part 19's cancellation and delay rights cover disruption by the airline, not a booking you cancelled yourself.",
  },
  {
    key: "notPaid",
    label: "I haven't already received a refund or compensation for this",
    why: "If the airline already paid the refund or compensation, there is nothing left to claim for it.",
  },
  {
    key: "unusedPortion",
    label: "The ticket price I entered is for the affected, unused part of the trip",
    why: "A refund covers the unutilised ticket, for the part or parts of the journey not made (19.9.1.1(a)).",
  },
];

export function eligibilityIssues(e: Eligibility): string[] {
  return ELIGIBILITY_QUESTIONS.filter((q) => !e[q.key]).map((q) => q.why);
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

function leaveSample(s: ClaimState, keep?: DetailKey): ClaimState {
  if (s.mode !== "sample") return s;
  return { ...s, mode: "personal", details: stripSampleDetails(s.details, keep) };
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
    eligibility: { ...DEFAULT_ELIGIBILITY },
  };
}

/** edit a calculation field */
export function editForm<K extends keyof Form>(s: ClaimState, key: K, value: Form[K]): ClaimState {
  let next = leaveSample(s);
  const form: Form = { ...next.form, [key]: value };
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

/** edit a letter detail */
export function editDetail(s: ClaimState, key: DetailKey, value: string): ClaimState {
  const next = leaveSample(s, key);
  return { ...next, details: { ...next.details, [key]: value } };
}

export function editEscalation<K extends keyof EscalationState>(s: ClaimState, key: K, value: EscalationState[K]): ClaimState {
  return { ...s, escalation: { ...s.escalation, [key]: value } };
}

export function editEligibility(s: ClaimState, key: EligibilityKey, value: boolean): ClaimState {
  return { ...s, eligibility: { ...s.eligibility, [key]: value } };
}

/** hours + minutes boxes → whole minutes; NaN if not a number */
export function toMinutes(h: string, m: string): number {
  const hh = h.trim() === "" ? 0 : Number(h);
  const mm = m.trim() === "" ? 0 : Number(m);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return Number.NaN;
  if (hh < 0 || mm < 0) return -1;
  return Math.round(hh * 60 + mm); // "2.5" hours → 150 minutes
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
