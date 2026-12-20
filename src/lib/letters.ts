import { formatMoney } from "./money";
import { type ClaimResult, hoursText } from "./rules";

export interface LetterDetails {
  passengerName?: string;
  airline?: string;
  flightNumber?: string;
  flightDate?: string; // as the passenger writes it
  from?: string;
  to?: string;
  bookingRef?: string;
  /** date the letter is sent, YYYY-MM-DD */
  today: string;
}

export interface Letters {
  airline: string;
  ncaa: string;
  escalationDate: string; // YYYY-MM-DD
}

const or = (v: string | undefined, placeholder: string) => (v && v.trim() ? v.trim() : placeholder);

export function addDays(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new RangeError("date must be YYYY-MM-DD");
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function longDate(isoDate: string): string {
  const [y, mo, d] = isoDate.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${d} ${months[mo - 1]} ${y}`;
}

function whatHappened(r: ClaimResult): string {
  const i = r.input;
  if (i.disruption === "cancellation") {
    return `was cancelled. I was told ${hoursText(i.noticeMinutes ?? 0)} before the scheduled departure`;
  }
  if (i.disruption === "delay") return `was delayed by ${hoursText(i.delayMinutes ?? 0)}`;
  return `arrived without my checked bag, which was still not delivered ${hoursText(i.bagLateMinutes ?? 0)} after arrival`;
}

function causeSentence(r: ClaimResult): string {
  const c = r.input.cause;
  if (r.input.disruption === "bag") return "";
  if (c === "extraordinary") {
    return "You have said the cause was outside your control. Part 19 lets you refuse compensation only if you prove that the cause was beyond your control and could not have been avoided with all reasonable measures. Please send me that proof in writing; until then I claim the compensation below.";
  }
  if (c === "unknown") {
    return "I was given no reason, or only \"operational reasons\". If you intend to rely on extraordinary circumstances, please send me written proof; otherwise the compensation below is due.";
  }
  return "The cause was within your control, so no exemption applies.";
}

function moneyList(r: ClaimResult): string[] {
  const out = r.lines.map((l) => `- ${l.label}: ${formatMoney(l.minor, l.currency)}${l.math ? ` (${l.math})` : ""} [NCAR 2023 ${l.cite}]`);
  for (const l of r.atRisk) out.push(`- ${l.label}: ${formatMoney(l.minor, l.currency)}${l.math ? ` (${l.math})` : ""} [NCAR 2023 ${l.cite}], unless you prove extraordinary circumstances`);
  return out;
}

function totalText(r: ClaimResult, includeAtRisk: boolean): string {
  const sums = new Map<string, number>();
  const all = includeAtRisk ? [...r.lines, ...r.atRisk] : r.lines;
  for (const l of all) sums.set(l.currency, (sums.get(l.currency) ?? 0) + l.minor);
  return [...sums.entries()].map(([c, m]) => formatMoney(m, c as "NGN" | "USD")).join(" + ") || "nothing in cash";
}

export function buildLetters(r: ClaimResult, d: LetterDetails): Letters {
  const name = or(d.passengerName, "[Your full name]");
  const airline = or(d.airline, "[Airline]");
  const flight = or(d.flightNumber, "[Flight number]");
  const date = or(d.flightDate, "[Flight date]");
  const route = `${or(d.from, "[From]")} to ${or(d.to, "[To]")}`;
  const ref = or(d.bookingRef, "[Booking reference]");
  const escalationDate = addDays(d.today, 14);
  const sent = longDate(d.today);
  const due = longDate(escalationDate);
  const money = moneyList(r);
  const care = r.care.map((c) => `- ${c.label} [NCAR 2023 ${c.cite}]`);
  const claimTotal = totalText(r, true);

  const airlineLetter = [
    `To: ${airline}, Consumer Affairs Unit`,
    `Date: ${sent}`,
    `Subject: Claim under NCAR 2023 Part 19, flight ${flight} on ${date} (booking ${ref})`,
    "",
    "Dear Sir or Madam,",
    "",
    `My flight ${flight} from ${route} on ${date} ${whatHappened(r)}.`,
    causeSentence(r),
    "",
    money.length ? "Under the Nigeria Civil Aviation Regulations 2023, Part 19 (Consumer Protection), you owe me:" : "",
    ...money,
    money.length ? `Total claimed: ${claimTotal}.` : "",
    "",
    care.length ? "Part 19 also required you to provide, free of charge:" : "",
    ...care,
    care.length ? "If any of this was not provided, I ask you to reimburse what I had to pay for it." : "",
    "",
    r.deadline ? `${r.deadline.text} [NCAR 2023 ${r.deadline.cite}]` : "",
    money.length
      ? `Please pay by ${due}. If this claim is not settled by then, I will lodge a complaint with the Nigerian Civil Aviation Authority under sections 19.22.1.1 and 19.24 of Part 19.`
      : `Please reply by ${due}. If you don't, I will lodge a complaint with the Nigerian Civil Aviation Authority under sections 19.22.1.1 and 19.24 of Part 19.`,
    "",
    "Please reply in writing to the contact details on my booking.",
    "",
    "Yours faithfully,",
    name,
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  const ncaaLetter = [
    "To: The Director General, Nigerian Civil Aviation Authority",
    "Attention: The Director, Consumer Protection",
    "By email: cpd@ncaa.gov.ng (or by hand at an NCAA Consumer Protection desk)",
    `Date: [date you send this, on or after ${due}]`,
    `Subject: Complaint against ${airline} under NCAR 2023 Part 19, flight ${flight} on ${date}`,
    "",
    "Dear Sir or Madam,",
    "",
    `I lodge this complaint under section 19.22.1.1 of Part 19. My flight ${flight} from ${route} on ${date} ${whatHappened(r)}.`,
    "",
    `On ${sent} I wrote to ${airline} claiming ${claimTotal} under Part 19:`,
    ...money,
    "",
    `The claim was not settled by ${due}, 14 days later. As section 19.24.1.3 requires, I notified the airline first and the complaint remains unresolved. I send this complaint in writing as section 19.24.1.4 provides.`,
    "",
    `I ask the Authority to direct ${airline} to pay what Part 19 requires. I attach copies (not originals) of my ticket or booking confirmation (${ref}), my boarding pass or baggage tag, my letter to the airline, and any reply I received.`,
    "",
    "Yours faithfully,",
    name,
    "[Your phone number]",
    "[Your contact address]",
  ].join("\n");

  return { airline: airlineLetter, ncaa: ncaaLetter, escalationDate };
}
