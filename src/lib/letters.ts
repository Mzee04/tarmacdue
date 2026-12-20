import { formatMoney } from "./money";
import { type ClaimOutcome, type ClaimResult, claimOutcome, hoursText } from "./rules";

export interface LetterDetails {
  passengerName?: string;
  airline?: string;
  flightNumber?: string;
  flightDate?: string; // as the passenger writes it, or YYYY-MM-DD from a date picker
  from?: string;
  to?: string;
  bookingRef?: string;
  /** date the letter is sent, YYYY-MM-DD */
  today: string;
}

/** Step 2 facts the passenger confirms. Without them the NCAA letter is only a draft. */
export interface Escalation {
  /** the passenger ticked "I have already contacted the airline" */
  contacted: boolean;
  /** the date the passenger actually contacted the airline, YYYY-MM-DD */
  contactDate?: string;
  /** did the airline reply? "" = not selected; "resolved" = the airline settled it */
  airlineReply?: "" | "none" | "refused" | "unresolved" | "resolved";
}

export interface Letters {
  airline: string;
  ncaa: string;
  /** the response date this letter asks the airline for (today + 14 days); not a regulatory deadline */
  responseDate: string; // YYYY-MM-DD
  /** @deprecated kept for older callers: same as responseDate */
  escalationDate: string;
  /** true when the NCAA letter is still a draft */
  ncaaDraft: boolean;
  /** why the NCAA letter is still a draft (empty when it is ready) */
  ncaaDraftReasons: string[];
  /** monetary claim, non-monetary assistance / re-routing request, or no supported entitlement */
  outcome: ClaimOutcome;
}

export const NCAA_DRAFT_LABEL = "DRAFT (send Step 1 to the airline first)";

const or = (v: string | undefined, placeholder: string) => (v && v.trim() ? v.trim() : placeholder);

export function addDays(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new RangeError("date must be YYYY-MM-DD");
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isISODate(s: string | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  try {
    return addDays(s, 0) === s;
  } catch {
    return false;
  }
}

export function longDate(isoDate: string): string {
  const [y, mo, d] = isoDate.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return (d + " " + months[mo - 1] + " " + y);
}

/** a date typed or picked by the passenger, written the way a letter writes it */
export function displayDate(v: string | undefined): string | undefined {
  if (!v) return v;
  return isISODate(v.trim()) ? longDate(v.trim()) : v;
}

/** true when Part 19 gives no money at all for this claim, not even conditional compensation */
export function noCashOwed(r: ClaimResult): boolean {
  return r.lines.length === 0 && r.atRisk.length === 0 && r.conditional.length === 0;
}

/**
 * The NCAA letter is ready only when ALL of these hold:
 *  (a) the passenger confirmed contacting the airline,
 *  (b) the contact date is a real date and not after today,
 *  (c) the passenger confirmed the complaint is still unresolved: "No reply", "Replied and refused"
 *      or "Replied, still unresolved" (not "not selected" and not "Resolved").
 */
export function ncaaDraftReasons(e: Escalation, today: string): string[] {
  const reasons: string[] = [];
  if (!e.contacted) reasons.push("Confirm that you have already contacted the airline.");
  const d = (e.contactDate ?? "").trim();
  if (!isISODate(d)) reasons.push("Enter the date you contacted the airline.");
  else if (isISODate(today) && d > today) reasons.push("The date you contacted the airline can't be in the future.");
  const reply = e.airlineReply ?? "";
  if (reply === "resolved") reasons.push("You said the airline resolved it, so there is nothing to escalate to the NCAA.");
  else if (reply !== "none" && reply !== "refused" && reply !== "unresolved")
    reasons.push("Say whether the airline replied: choose no reply, refused, or still unresolved.");
  return reasons;
}

function whatHappened(r: ClaimResult): string {
  const i = r.input;
  if (i.disruption === "cancellation") {
    return "was cancelled. I was told " + hoursText(i.noticeMinutes ?? 0) + " before the scheduled departure";
  }
  if (i.disruption === "delay") return "was delayed by " + hoursText(i.delayMinutes ?? 0);
  return "arrived without my checked bag, which was still not delivered " + hoursText(i.bagLateMinutes ?? 0) + " after arrival";
}

function wantsNewFlight(r: ClaimResult): boolean {
  return r.input.disruption !== "bag" && r.input.choice === "reroute";
}

function causeSentence(r: ClaimResult): string {
  const c = r.input.cause;
  if (r.input.disruption === "bag") return "";
  const hasComp = [...r.lines, ...r.atRisk, ...r.conditional].some((l) => l.key === "compensation");
  if (!hasComp) return "";
  if (c === "extraordinary") {
    return "You have said the cause was outside your control. Part 19 lets you refuse compensation only if you prove that the cause was beyond your control and could not have been avoided with all reasonable measures. Please send me that proof in writing; until then I claim the compensation below.";
  }
  if (c === "unknown") {
    return "I was given no reason, or only \"operational reasons\". If you intend to rely on extraordinary circumstances, please send me written proof; otherwise the compensation below is due.";
  }
  return "The cause was within your control, so no exemption applies.";
}

function lineText(l: ClaimResult["lines"][number], suffix = ""): string {
  return "- " + l.label + ": " + formatMoney(l.minor, l.currency) + (l.math ? " (" + l.math + ")" : "") + " [NCAR 2023 " + l.cite + "]" + suffix;
}

function moneyList(r: ClaimResult): string[] {
  const out = r.lines.map((l) => lineText(l));
  for (const l of r.atRisk) out.push(lineText(l, ", unless you prove extraordinary circumstances"));
  for (const l of r.conditional)
    out.push(
      lineText(
        l,
        r.compRange
          ? ", subject to the arrival time of the flight you offered: it may be halved if that flight lands within 1 hour of my original arrival (19.8.1.2)"
          : ", subject to the departure and arrival times of the flight you offered",
      ),
    );
  return out;
}

function totalText(r: ClaimResult): string {
  const sums = new Map<string, number>();
  for (const l of [...r.lines, ...r.atRisk, ...r.conditional]) sums.set(l.currency, (sums.get(l.currency) ?? 0) + l.minor);
  return [...sums.entries()].map(([c, m]) => formatMoney(m, c as "NGN" | "USD")).join(" + ") || "nothing in cash";
}

const tidy = (lines: string[]) => lines.filter((line, idx, arr) => !(line === "" && arr[idx - 1] === "")).join("\n");

export const SAMPLE_LETTER_BANNER = "[SAMPLE LETTER — DEMO ONLY · DO NOT SEND]";

export function buildLetters(r: ClaimResult, d: LetterDetails, e: Escalation = { contacted: false }, opts: { sample?: boolean } = {}): Letters {
  const name = or(d.passengerName, "[Your full name]");
  const airline = or(d.airline, "[Airline]");
  const flight = or(d.flightNumber, "[Flight number]");
  const date = or(displayDate(d.flightDate), "[Flight date]");
  const route = or(d.from, "[From]") + " to " + or(d.to, "[To]");
  const ref = or(d.bookingRef, "[Booking reference]");
  const responseDate = addDays(d.today, 14);
  const sent = longDate(d.today);
  const respondBy = longDate(responseDate);
  const money = moneyList(r);
  const care = r.care.map((c) => "- " + c.label + " [NCAR 2023 " + c.cite + "]");
  const claimTotal = totalText(r);
  const newFlight = wantsNewFlight(r);
  const outcome = claimOutcome(r);
  const nonMonetary = outcome === "non-monetary";
  const hasMoney = outcome === "monetary" && money.length > 0;

  const request = newFlight
    ? hasMoney
      ? "I ask you to re-route me on a new flight to my final destination under comparable transport conditions, at the earliest opportunity [NCAR 2023 19.9.1.1(b)], and to pay the compensation above by " + respondBy + ", the response date I request in this letter."
      : "I ask you to re-route me on a new flight to my final destination under comparable transport conditions, at the earliest opportunity [NCAR 2023 19.9.1.1(b)], and to confirm this in writing by " + respondBy + ", the response date I request in this letter."
    : nonMonetary
      ? "Please confirm in writing by " + respondBy + ", the response date I request in this letter, that this assistance will be provided, or reimburse what I had to pay for it myself."
      : hasMoney
        ? "Please pay by " + respondBy + ", the response date I request in this letter."
        : "Please reply by " + respondBy + ", the response date I request in this letter.";

  const subject = nonMonetary
    ? "Subject: Request for " + (newFlight ? "re-routing and assistance" : "assistance") + " under NCAR 2023 Part 19, flight " + flight + " on " + date + " (booking " + ref + ")"
    : "Subject: Claim under NCAR 2023 Part 19, flight " + flight + " on " + date + " (booking " + ref + ")";

  const choiceLine = nonMonetary
    ? newFlight
      ? "I am not asking for a refund. Instead of a refund, I choose re-routing on a new flight [NCAR 2023 19.9.1.1(b)]."
      : "I am not claiming money in this letter. I ask you to provide the assistance Part 19 requires, listed below."
    : newFlight
      ? "Instead of a refund, I choose re-routing on a new flight [NCAR 2023 19.9.1.1(b)]."
      : "";

  const airlineLetter = tidy([
    "To: " + airline + ", Consumer Affairs Unit",
    "Date: " + sent,
    subject,
    "",
    "Dear Sir or Madam,",
    "",
    "My flight " + flight + " from " + route + " on " + date + " " + whatHappened(r) + ".",
    causeSentence(r),
    "",
    hasMoney ? "Under the Nigeria Civil Aviation Regulations 2023, Part 19 (Consumer Protection), I claim:" : "",
    ...(hasMoney ? money : []),
    hasMoney ? "Total claimed: " + claimTotal + "." : "",
    choiceLine,
    "",
    care.length ? "Part 19 also required you to provide, free of charge:" : "",
    ...care,
    care.length ? "If any of this was not provided, I ask you to reimburse what I had to pay for it." : "",
    "",
    r.deadline ? "Regulatory payment timing: " + r.deadline.text + " [NCAR 2023 " + r.deadline.cite + "]" : "",
    request + " If this claim is not settled, I will lodge a complaint with the Nigerian Civil Aviation Authority under sections 19.22.1.1 and 19.24 of Part 19.",
    "",
    "Please reply in writing to the contact details on my booking.",
    "",
    "Yours faithfully,",
    name,
  ]);

  const draftReasons = ncaaDraftReasons(e, d.today);
  const contactRaw = (e.contactDate ?? "").trim();
  const dated = e.contacted && isISODate(contactRaw) && !(isISODate(d.today) && contactRaw > d.today);
  const ncaaDraft = draftReasons.length > 0;
  const contact = dated ? longDate(contactRaw) : "[date you contacted the airline]";
  const replyLine =
    e.airlineReply === "refused"
      ? airline + " replied but did not settle the claim."
      : e.airlineReply === "unresolved"
        ? airline + " replied, but the claim remains unresolved."
        : e.airlineReply === "none"
          ? airline + " has not replied."
          : e.airlineReply === "resolved"
            ? airline + " says the matter is resolved."
            : "[Say whether the airline replied, refused, or left it unresolved.]";

  const asked = newFlight ? "re-routing on a new flight" : "the assistance";
  const intro = dated ? "On " + contact + " I " : "I ";
  const tail = dated ? "" : " on " + contact;
  const history = nonMonetary
    ? [
        intro + "asked " + airline + " in writing" + tail + " for " + asked + " that Part 19 requires" + (care.length ? ", including:" : "."),
        ...care,
        newFlight ? "I also asked for the free assistance owed while I waited." : "",
      ]
    : [
        intro + "notified " + airline + " in writing" + tail + ", claiming " + claimTotal + " under Part 19:",
        ...money,
        newFlight ? "I also asked to be re-routed on a new flight." : "",
      ];
  history.push(
    "",
    replyLine +
      " " +
      (dated ? "As section 19.24.1.3 requires" : "Section 19.24.1.3 allows a complaint to the Authority after the airline has been notified and the complaint remains unresolved.") +
      (dated ? ", I notified the airline first and the complaint remains unresolved." : "") +
      " I send this complaint in writing as section 19.24.1.4 provides.",
  );

  const ask = nonMonetary
    ? "I ask the Authority to direct " + airline + " to provide the " + (newFlight ? "re-routing and assistance" : "assistance") + " that Part 19 requires. "
    : "I ask the Authority to direct " + airline + " to " + (newFlight ? "re-route me and " : "") + "pay what Part 19 requires. ";

  const ncaaLetter = tidy([
    ncaaDraft ? NCAA_DRAFT_LABEL + ". Fill in the date you contacted the airline and the airline's reply before sending." : "",
    "",
    "To: The Director General, Nigerian Civil Aviation Authority",
    "Attention: The Director, Consumer Protection",
    "By email: cpd@ncaa.gov.ng (or by hand at an NCAA Consumer Protection desk)",
    "Date: [date you send this]",
    "Subject: Complaint against " + airline + " under NCAR 2023 Part 19, flight " + flight + " on " + date,
    "",
    "Dear Sir or Madam,",
    "",
    "I lodge this complaint under section 19.22.1.1 of Part 19. My flight " + flight + " from " + route + " on " + date + " " + whatHappened(r) + ".",
    "",
    ...history,
    "",
    ask + "I attach copies (not originals) of my ticket or booking confirmation (" + ref + "), my boarding pass or baggage tag, my letter to the airline, and any reply I received.",
    "",
    "Yours faithfully,",
    name,
    "[Your phone number]",
    "[Your contact address]",
  ]);

  // sample mode: the letter text itself says SAMPLE, so a copied demo letter can never be mistaken for a real one
  const mark = (t: string) => (opts.sample ? SAMPLE_LETTER_BANNER + "\n\n" + t : t);
  return { airline: mark(airlineLetter), ncaa: mark(ncaaLetter), responseDate, escalationDate: responseDate, ncaaDraft, ncaaDraftReasons: draftReasons, outcome };
}

export interface PacketInput {
  /** claim summary lines shown on the card */
  summary: string[];
  evidence: { item: string; ready: boolean }[];
  airline: string;
  ncaa: string;
  ncaaDraft: boolean;
  sample: boolean;
}

/** one plain-text file with the claim summary, evidence checklist progress and both letters (including any edits) */
export function buildClaimPacket(p: PacketInput): string {
  const ready = p.evidence.filter((x) => x.ready).length;
  const rule = "=".repeat(60);
  return [
    "TARMACDUE CLAIM PACKET" + (p.sample ? " (SAMPLE)" : ""),
    "NCAR 2023 Part 19. A passenger-rights tool, not legal advice.",
    "",
    rule,
    "CLAIM SUMMARY",
    rule,
    ...p.summary,
    "",
    rule,
    "CLAIM EVIDENCE CHECKLIST: " + ready + "/" + p.evidence.length + " ready",
    rule,
    ...p.evidence.map((x) => (x.ready ? "[x] " : "[ ] ") + x.item),
    "",
    rule,
    "STEP 1: LETTER TO THE AIRLINE",
    rule,
    p.airline,
    "",
    rule,
    "STEP 2: NCAA COMPLAINT" + (p.ncaaDraft ? " (DRAFT: contact the airline first)" : ""),
    rule,
    p.ncaa,
    "",
  ].join("\n");
}

/**
 * Editable letter previews. An edit is tied to the exact generated text it was
 * made on: as soon as the generated letter changes (new inputs, mode switch,
 * different details), the edit no longer applies and the fresh generated text
 * is shown, so a stale edit can never stick to a different claim.
 */
export type LetterKey = "airline" | "ncaa";
export interface LetterEdit {
  text: string;
  /** the generated text this edit replaced */
  base: string;
}
export type LetterEdits = Record<LetterKey, LetterEdit | null>;
export const NO_LETTER_EDITS: LetterEdits = { airline: null, ncaa: null };

export function editLetter(edits: LetterEdits, key: LetterKey, text: string, generated: string): LetterEdits {
  return { ...edits, [key]: { text, base: generated } };
}

export function shownLetter(edits: LetterEdits, key: LetterKey, generated: string): string {
  const e = edits[key];
  return e && e.base === generated ? e.text : generated;
}

export function isLetterEdited(edits: LetterEdits, key: LetterKey, generated: string): boolean {
  const e = edits[key];
  return !!e && e.base === generated;
}
