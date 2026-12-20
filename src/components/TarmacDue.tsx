"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { airportCode, cityName } from "@/lib/airports";
import {
  type ClaimState,
  type DetailKey,
  INITIAL_STATE,
  type Details,
  editCause,
  editDetail,
  editEligibility,
  editEscalation,
  editForm,
  durationErrors,
  eligibilityQuestions,
  eligibilityStatus,
  evidenceItems,
  eligibilityStepNumber,
  fireSample,
  needsInput,
  rerouteTiming,
  startOver,
  toMinutes,
  confirmSampleAsReal,
  useOwnFlight,
} from "@/lib/claimForm";
import {
  buildClaimPacket,
  buildLetters,
  editLetter,
  isISODate,
  isLetterEdited,
  type LetterEdits,
  type LetterKey,
  longDate,
  NCAA_DRAFT_LABEL,
  NO_LETTER_EDITS,
  noCashOwed,
  shownLetter,
} from "@/lib/letters";
import { type Currency, formatMoney } from "@/lib/money";
import { type Cause, type Choice, type ClaimOutcome, type ClaimResult, claimOutcome, computeClaim, type Disruption, GAZETTE_DELAY_NOTE, type Scope } from "@/lib/rules";

export const NCAA_PART_19_PDF = "https://ncaa.gov.ng/media/idpf5g44/nigcars-part-19-consumer-protection.pdf";
export const REPO_URL = "https://github.com/Mzee04/tarmacdue";
export const UNSUPPORTED_INTL_DELAY =
  "International flight delays are not currently supported. This calculator covers domestic flight delays, international cancellations, and delayed baggage.";
export const NO_MONEY = "Part 19 doesn't give you money for this";

function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const DISRUPTION_LABEL: Record<Disruption, string> = {
  cancellation: "Cancelled",
  delay: "Delayed",
  bag: "Bag missing",
};

export const CAUSE_OPTIONS: [Cause, string, string][] = [
  ["airline", "Airline's fault", "Crew, scheduling, overbooking, a fault it could fix"],
  ["unknown", "No reason given", 'Or just "operational reasons"'],
  ["extraordinary", "Weather or security", "Storm, security alert, air traffic control, airport closed"],
];

const INPUT = "rounded-lg border bg-tarmac-2 px-3 py-2.5 text-white placeholder:text-gray-400";
const OK_BORDER = "border-white/15";
const ERR_BORDER = "border-red-500";

export default function TarmacDue() {
  const [s, setS] = useState<ClaimState>(INITIAL_STATE);
  const [today, setToday] = useState("2026-12-20");
  const [letterTab, setLetterTab] = useState<"airline" | "ncaa">("airline");
  const [copied, setCopied] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<Record<string, boolean>>({});
  // editable letter previews: null = show the generated text
  const [edits, setEdits] = useState<LetterEdits>(NO_LETTER_EDITS);
  const [cardVisible, setCardVisible] = useState(true);
  const formRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const lettersRef = useRef<HTMLDivElement>(null);
  const pendingScroll = useRef(false);

  const { form, details, mode, fired, escalation, eligibility } = s;
  const isSample = mode === "sample";

  useEffect(() => setToday(todayISO()), []);

  // mobile: after "Fire it for me", bring the flipped claim card into view
  useEffect(() => {
    if (!fired || !pendingScroll.current) return;
    pendingScroll.current = false;
    if (window.innerWidth < 1024) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setTimeout(() => cardRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }), 850);
    }
  }, [fired, s]);

  // sticky running total: show it once the claim card has scrolled out of view
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setCardVisible(entry.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setS((cur) => editForm(cur, key, value));
  const setCause = (cause: Cause) => setS((cur) => editCause(cur, cause));
  const setD = (key: DetailKey, value: string) => setS((cur) => editDetail(cur, key, value));

  const unsupportedIntlDelay = form.disruption === "delay" && form.scope === "international";
  const waiting = !isSample && needsInput(form);
  const elig = eligibilityStatus(eligibility, form);
  const questions = eligibilityQuestions(form);
  const timeErrors = useMemo(() => durationErrors(form), [form]);
  const badTimes = Object.keys(timeErrors).length > 0;

  const result = useMemo(() => {
    if (badTimes) return { ok: false as const, errors: Object.values(timeErrors).flat() };
    const timing = rerouteTiming(form);
    const blankNotice = form.noticeH.trim() === "" && form.noticeM.trim() === "";
    const blankDelay = form.delayH.trim() === "" && form.delayM.trim() === "";
    return computeClaim({
      scope: form.scope,
      disruption: form.disruption,
      cause: form.cause,
      currency: form.scope === "domestic" ? "NGN" : form.currency,
      fare: form.fare,
      noticeMinutes: form.disruption === "cancellation" && blankNotice ? undefined : toMinutes(form.noticeH, form.noticeM),
      delayMinutes: form.disruption === "delay" && blankDelay ? undefined : toMinutes(form.delayH, form.delayM),
      choice: form.choice,
      rerouteLateMinutes: timing.rerouteLateMinutes,
      rerouteLateUnknown: timing.rerouteLateUnknown,
      rerouteEarlyMinutes: timing.rerouteEarlyMinutes,
      bagLateMinutes: form.disruption === "bag" && form.bagH.trim() === "" ? undefined : toMinutes(form.bagH, "0"),
      bagFee: form.bagFee,
      refundAlreadyPaid: elig.refundAlreadyPaid,
      compensationAlreadyPaid: elig.compensationAlreadyPaid,
      bagFeeAlreadyPaid: elig.bagFeeAlreadyPaid,
    });
  }, [form, badTimes, timeErrors, elig.refundAlreadyPaid, elig.compensationAlreadyPaid, elig.bagFeeAlreadyPaid]);

  const issues = elig.unconfirmed;
  const eligible = issues.length === 0;
  const outcome: ClaimOutcome | null = result.ok && !waiting && !unsupportedIntlDelay && eligible ? claimOutcome(result) : null;

  const letters = useMemo(() => {
    if (!result.ok || outcome === null || outcome === "none") return null;
    return buildLetters(
      result,
      { ...details, today },
      { contacted: escalation.contacted, contactDate: escalation.contactDate, airlineReply: escalation.airlineReply || undefined },
      { sample: mode === "sample" },
    );
  }, [result, details, today, escalation, outcome, mode]);

  // an edit only applies while the generated letter is exactly the one it was made on
  const airlineText = letters ? shownLetter(edits, "airline", letters.airline) : "";
  const ncaaText = letters ? shownLetter(edits, "ncaa", letters.ncaa) : "";
  const clearEdits = () => setEdits(NO_LETTER_EDITS);

  // field-level errors, shown right under the input that caused them
  const fieldErrors = useMemo(() => {
    const out: Record<string, string[]> = { ...timeErrors };
    if (badTimes) return out;
    if (!result.ok && !waiting && !unsupportedIntlDelay) {
      for (const e of result.errors) {
        const key = /^Fare/.test(e)
          ? "fare"
          : /^Notice/.test(e)
            ? "notice"
            : /^Delay/.test(e)
              ? "delay"
              : /^Bag delay/.test(e)
                ? "bag"
                : /^Bag fee/.test(e)
                  ? "bagFee"
                  : /arrival/i.test(e)
                    ? "arrival"
                    : /earlier departure/i.test(e)
                      ? "early"
                      : "other";
        (out[key] ??= []).push(e);
      }
    }
    return out;
  }, [result, waiting, unsupportedIntlDelay, timeErrors, badTimes]);

  function fire() {
    pendingScroll.current = true;
    setS(fireSample());
    clearEdits();
  }

  function ownFlight() {
    setS((cur) => useOwnFlight(cur));
    clearEdits();
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  function reset() {
    setS(startOver());
    setEvidence({});
    clearEdits();
  }

  function confirmReal() {
    setS((cur) => confirmSampleAsReal(cur));
    clearEdits();
  }

  async function copy(text: string, which: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied("failed");
    }
  }

  function download(text: string, name: string) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const delayLong = form.disruption === "delay" && toMinutes(form.delayH, form.delayM) > 180;
  const items = evidenceItems(form.disruption, form.rerouteOffered);
  const ready = items.filter((i) => evidence[i]).length;

  const stickyTotal = unsupportedIntlDelay
    ? "Not supported yet"
    : waiting
      ? "Enter your flight"
      : !result.ok
        ? "Check inputs"
        : !eligible
          ? "Confirm eligibility"
          : result.totals.length
            ? result.totals.map((t) => formatMoney(t.minor, t.currency)).join(" + ")
            : result.conditional.length
              ? "Uncertain"
              : "₦0";

  return (
    <main className="mx-auto max-w-6xl px-4 pb-28 sm:px-6">
      {/* header */}
      <header className="no-print flex items-center justify-between py-5">
        <div className="flex items-center gap-2">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-md bg-runway text-lg font-black text-tarmac">
            ✈
          </span>
          <span className="text-lg font-extrabold tracking-tight text-white">TarmacDue</span>
        </div>
        <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-gray-300">NCAR 2023 Part 19 · Nigeria</span>
      </header>

      {/* hero */}
      <section className="grid items-center gap-8 pt-4 lg:grid-cols-[1fr_minmax(0,520px)]">
        <div className="no-print">
          <h1 className="text-4xl font-black leading-tight tracking-tight text-white sm:text-5xl">
            Flight cancelled?
            <br />
            <span className="text-runway">The airline may owe you cash.</span>
          </h1>
          <p className="mt-4 max-w-xl text-lg text-gray-300">
            Nigeria&apos;s aviation rules can give you a refund, 25% compensation and more when an airline cancels you, and care and refunds when it delays you. Most passengers
            take the rebooking and never ask. TarmacDue estimates what you may be able to claim, cites the section, and writes the letters.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={fire}
              className="rounded-xl bg-runway px-6 py-4 text-lg font-extrabold text-tarmac shadow-[0_0_0_4px_rgba(250,204,21,0.25)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-runway/60"
            >
              Fire it for me
            </button>
            <button type="button" onClick={ownFlight} className="rounded-xl border border-white/20 px-5 py-4 font-semibold text-white hover:bg-white/5">
              Use my own flight
            </button>
          </div>
          {fired && isSample && <SampleBanner onBlank={ownFlight} onConfirm={confirmReal} compact />}
          <p className="mt-3 text-sm text-gray-400">Sample: Lagos to Abuja, ₦105,500, cancelled 2 hours before departure for &ldquo;operational reasons&rdquo;.</p>
        </div>

        {/* the card that flips */}
        <div ref={cardRef} className={`flip scroll-mt-4 ${fired ? "flipped" : ""}`}>
          <div className="flip-inner">
            <div className="flip-front no-print" aria-hidden={fired}>
              <AirlineSaid />
            </div>
            <div className="flip-back" aria-hidden={!fired}>
              <ClaimCard
                result={result}
                details={details}
                today={today}
                isSample={isSample}
                waiting={waiting}
                unsupported={unsupportedIntlDelay}
                eligibilityIssues={issues}
                eligibilityNotes={elig.notes}
              />
            </div>
          </div>
          {fired && form.disruption === "cancellation" && (
            <div className="no-print mt-3">
              <p className="mb-1.5 text-xs uppercase tracking-widest text-gray-400">What caused it? Change it and watch the card</p>
              <RadioGroup label="Cause" value={form.cause} options={CAUSE_OPTIONS.map(([v, l]) => [v, l])} onChange={(v) => setCause(v as Cause)} cols />
            </div>
          )}
        </div>
      </section>

      <div className="runway-line no-print my-12 opacity-70" />

      {/* inputs */}
      <section ref={formRef} className="no-print grid scroll-mt-6 gap-8 lg:grid-cols-2">
        <div className="space-y-8">
          <Step n={1} title="What happened?">
            <div className="space-y-4">
              <Segmented
                label="Disruption"
                value={form.disruption}
                options={[
                  ["cancellation", "Cancelled"],
                  ["delay", "Delayed"],
                  ["bag", "Bag didn't arrive"],
                ]}
                onChange={(v) => set("disruption", v as Disruption)}
              />
              <Segmented
                label="Flight"
                value={form.scope}
                options={[
                  ["domestic", "Within Nigeria"],
                  ["international", "International"],
                ]}
                onChange={(v) => set("scope", v as Scope)}
              />
              {unsupportedIntlDelay && (
                <p role="status" className="rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-sm text-amber-100" data-testid="unsupported">
                  {UNSUPPORTED_INTL_DELAY}
                </p>
              )}

              {form.disruption !== "bag" && !unsupportedIntlDelay && (
                <div>
                  <Label>Ticket price you paid</Label>
                  <div className="flex gap-2">
                    {form.scope === "international" ? (
                      <select
                        aria-label="Currency"
                        value={form.currency}
                        onChange={(e) => set("currency", e.target.value as Currency)}
                        className="rounded-lg border border-white/15 bg-tarmac-2 px-3 text-white"
                      >
                        <option value="NGN">₦ NGN</option>
                        <option value="USD">$ USD</option>
                      </select>
                    ) : (
                      <span className="grid place-items-center rounded-lg border border-white/15 bg-tarmac-2 px-3 text-white">₦</span>
                    )}
                    <input
                      inputMode="decimal"
                      aria-label="Ticket price"
                      aria-invalid={!!fieldErrors.fare}
                      aria-describedby={fieldErrors.fare ? "err-fare" : undefined}
                      placeholder="e.g. 105,500"
                      value={form.fare}
                      onChange={(e) => set("fare", e.target.value)}
                      className={`${INPUT} w-full text-lg font-semibold ${fieldErrors.fare ? ERR_BORDER : OK_BORDER}`}
                    />
                  </div>
                  <FieldError id="err-fare" errors={fieldErrors.fare} />
                </div>
              )}

              {form.disruption === "cancellation" && (
                <Duration
                  label="How long before departure were you told?"
                  h={form.noticeH}
                  m={form.noticeM}
                  onH={(v) => set("noticeH", v)}
                  onM={(v) => set("noticeM", v)}
                  errors={fieldErrors.notice}
                  hint={form.scope === "domestic" ? "Under 24 hours means compensation." : "Under 7 days (168 hours) means compensation."}
                />
              )}
              {form.disruption === "delay" && !unsupportedIntlDelay && (
                <Duration
                  label="How late did the flight leave?"
                  h={form.delayH}
                  m={form.delayM}
                  onH={(v) => set("delayH", v)}
                  onM={(v) => set("delayM", v)}
                  errors={fieldErrors.delay}
                  hint="2 h: refreshments and calls · over 3 h: refund or new flight if you don't travel · night delays: hotel."
                />
              )}
              {form.disruption === "cancellation" && (
                <Segmented
                  label="What do you want back?"
                  value={form.choice}
                  options={[
                    ["refund", "My money (refund)"],
                    ["reroute", "A new flight"],
                  ]}
                  onChange={(v) => set("choice", v as Choice)}
                />
              )}
              {delayLong && !unsupportedIntlDelay && (
                <Segmented
                  label="What did you do after the delay?"
                  value={form.choice}
                  options={[
                    ["flew", "I still took the flight"],
                    ["refund", "My money (refund)"],
                    ["reroute", "A new flight"],
                  ]}
                  onChange={(v) => set("choice", v as Choice)}
                />
              )}
              {form.disruption === "cancellation" && (
                <div className="rounded-lg border border-white/10 p-3">
                  <label className="flex items-center gap-2 text-sm text-gray-200">
                    <input type="checkbox" checked={form.rerouteOffered} onChange={(e) => set("rerouteOffered", e.target.checked)} className="h-4 w-4 accent-yellow-400" />
                    The airline offered me another flight
                  </label>
                  {form.rerouteOffered && (
                    <div className="mt-3 space-y-3">
                      <Segmented
                        label="Compared with your original arrival, the new flight would land"
                        value={form.rerouteArrival}
                        options={[
                          ["later", "Later"],
                          ["earlier", "Earlier"],
                          ["", "Not sure"],
                        ]}
                        onChange={(v) => set("rerouteArrival", v as "later" | "earlier" | "")}
                      />
                      {form.rerouteArrival !== "" && (
                        <Duration
                          label={form.rerouteArrival === "earlier" ? "How much earlier would it land?" : "How much later would it land?"}
                          h={form.rerouteH}
                          m={form.rerouteM}
                          onH={(v) => set("rerouteH", v)}
                          onM={(v) => set("rerouteM", v)}
                          errors={fieldErrors.arrival}
                          hint="A close alternative can halve or remove compensation."
                        />
                      )}
                      {form.scope === "international" && (
                        <Duration
                          label="How much earlier would the alternative flight depart? (leave blank if not sure)"
                          h={form.rerouteEarlyH}
                          m={form.rerouteEarlyM}
                          onH={(v) => set("rerouteEarlyH", v)}
                          onM={(v) => set("rerouteEarlyM", v)}
                          errors={fieldErrors.early}
                          hint="0 if it leaves at or after your original departure. Part 19 checks departure and arrival (19.7.1.1(d)(2)/(3))."
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
              {form.disruption === "bag" && (
                <>
                  {form.scope === "international" && (
                    <Segmented
                      label="Bag fee currency"
                      value={form.currency}
                      options={[
                        ["NGN", "₦ NGN"],
                        ["USD", "$ USD"],
                      ]}
                      onChange={(v) => set("currency", v as Currency)}
                    />
                  )}
                  <Duration label="Hours since landing without your bag" h={form.bagH} m="" onH={(v) => set("bagH", v)} errors={fieldErrors.bag} hint="Over 24 hours brings back any checked-bag fee." hoursOnly />
                  <div>
                    <Label>Checked-bag fee you paid, in {form.scope === "international" ? form.currency : "NGN"} (optional)</Label>
                    <input
                      inputMode="decimal"
                      aria-label="Checked-bag fee"
                      aria-invalid={!!fieldErrors.bagFee}
                      value={form.bagFee}
                      onChange={(e) => set("bagFee", e.target.value)}
                      placeholder="e.g. 5000"
                      className={`${INPUT} w-full ${fieldErrors.bagFee ? ERR_BORDER : OK_BORDER}`}
                    />
                    <FieldError errors={fieldErrors.bagFee} />
                  </div>
                </>
              )}
            </div>
          </Step>

          {form.disruption === "cancellation" && (
          <Step n={2} title="What did the airline say caused it?">
            <p className="mb-3 text-sm text-gray-400">
              This decides whether the airline can refuse compensation. Your refund doesn&apos;t depend on it.
            </p>
            <div
              role="radiogroup"
              aria-label="Cause"
              className="grid gap-2 sm:grid-cols-3"
              onKeyDown={(e) => arrowKeys(e, CAUSE_OPTIONS.map(([v]) => v), form.cause, (v) => set("cause", v))}
            >
              {CAUSE_OPTIONS.map(([v, title, sub]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={form.cause === v}
                  tabIndex={form.cause === v ? 0 : -1}
                  onClick={() => set("cause", v)}
                  className={`rounded-xl border p-3 text-left transition ${form.cause === v ? "border-runway bg-runway/10" : "border-white/15 hover:border-white/30"}`}
                >
                  <span className="block font-semibold text-white">{title}</span>
                  <span className="block text-xs text-gray-400">{sub}</span>
                </button>
              ))}
            </div>
          </Step>
          )}

          <Step n={form.disruption === "cancellation" ? 3 : 2} title="Quick eligibility check">
            {fired && isSample && <SampleBanner onBlank={ownFlight} onConfirm={confirmReal} />}
            <p className="mb-3 text-sm text-gray-400">
              {isSample
                ? "The sample is pre-confirmed. On your own flight you tick each statement that is true for you."
                : "Tick each statement that is true for you. Nothing is assumed. Only tick an “already received” box if that payment really reached you; leave it unticked otherwise."}
            </p>
            <ul className="space-y-2">
              {questions.map((q) => (
                <li key={q.key}>
                  <label className="flex items-start gap-2 text-sm text-gray-200">
                    <input
                      type="checkbox"
                      checked={eligibility[q.key]}
                      onChange={(e) => setS((cur) => editEligibility(cur, q.key, e.target.checked))}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-yellow-400"
                    />
                    <span>{q.label}</span>
                  </label>
                </li>
              ))}
            </ul>
            {!eligible && (
              <p role="status" className="mt-3 rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-sm text-amber-100" data-testid="eligibility-pending">
                {isSample ? "Part 19 cash eligibility may not apply." : "Confirm your eligibility to see your estimate and letters."} {issues.join(" ")}
              </p>
            )}
            {eligible && elig.notes.length > 0 && (
              <p role="status" className="mt-3 rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-sm text-amber-100">
                {elig.notes.join(" ")}
              </p>
            )}
          </Step>

          <Step n={form.disruption === "cancellation" ? 4 : 3} title="Your details, for the letters">
            <p className="mb-3 text-sm text-gray-400">Stays in your browser. Nothing is sent anywhere.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Your full name" value={details.passengerName} onChange={(v) => setD("passengerName", v)} />
              <Text label="Airline" value={details.airline} onChange={(v) => setD("airline", v)} />
              <Text label="Flight number" value={details.flightNumber} onChange={(v) => setD("flightNumber", v)} />
              <label className="block text-sm">
                <span className="mb-1 block text-gray-400">Flight date</span>
                <input
                  type="date"
                  value={isISODate(details.flightDate) ? details.flightDate : ""}
                  onChange={(e) => setD("flightDate", e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2 text-white [color-scheme:dark]"
                />
              </label>
              <Text label="From" value={details.from} onChange={(v) => setD("from", v)} placeholder="e.g. Lagos" />
              <Text label="To" value={details.to} onChange={(v) => setD("to", v)} placeholder="e.g. Abuja" />
              <Text label="Booking reference" value={details.bookingRef} onChange={(v) => setD("bookingRef", v)} />
            </div>
            <button type="button" onClick={reset} className="mt-4 text-sm text-gray-400 underline underline-offset-4 hover:text-white">
              Start over
            </button>
          </Step>

          <Step n={form.disruption === "cancellation" ? 5 : 4} title="Claim evidence checklist">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm text-gray-400">Tick what you have. Documents stay on your device; nothing is uploaded.</p>
              <span className="shrink-0 rounded-full bg-runway px-2.5 py-0.5 text-xs font-black text-tarmac" data-testid="evidence-count">
                {ready}/{items.length} ready
              </span>
            </div>
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item}>
                  <label className="flex items-start gap-2 text-sm text-gray-200">
                    <input
                      type="checkbox"
                      checked={!!evidence[item]}
                      onChange={(e) => setEvidence((cur) => ({ ...cur, [item]: e.target.checked }))}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-yellow-400"
                    />
                    <span className={evidence[item] ? "text-gray-400 line-through" : ""}>{item}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Step>
        </div>

        {/* letters */}
        <div ref={lettersRef} className="scroll-mt-6 lg:sticky lg:top-6 lg:self-start">
          <Step n={form.disruption === "cancellation" ? 6 : 5} title="Send it: two letters, in order">
            <LettersPanel
              letters={letters}
              outcome={outcome}
              airlineText={airlineText}
              ncaaText={ncaaText}
              edited={{ airline: !!letters && isLetterEdited(edits, "airline", letters.airline), ncaa: !!letters && isLetterEdited(edits, "ncaa", letters.ncaa) }}
              setEdit={(k, v) => (v === null || !letters ? setEdits((cur) => ({ ...cur, [k]: null })) : setEdits((cur) => editLetter(cur, k, v, letters[k])))}
              eligibilityStep={eligibilityStepNumber(form.disruption)}
              downloadPacket={() =>
                letters &&
                result.ok &&
                download(
                  buildClaimPacket({
                    summary: claimSummary(result, isSample),
                    evidence: items.map((item) => ({ item, ready: !!evidence[item] })),
                    airline: airlineText,
                    ncaa: ncaaText,
                    ncaaDraft: letters.ncaaDraft,
                    sample: isSample,
                  }),
                  "tarmacdue-claim-packet.txt",
                )
              }
              result={result}
              waiting={waiting}
              unsupported={unsupportedIntlDelay}
              eligible={eligible}
              letterTab={letterTab}
              setLetterTab={setLetterTab}
              copied={copied}
              copy={copy}
              download={download}
              escalation={escalation}
              setEscalation={(k, v) => setS((cur) => editEscalation(cur, k, v))}
              today={today}
            />
          </Step>
        </div>
      </section>

      {/* print-only letters */}
      {letters && (
        <section className="hidden print:block">
          <div className="print-letter font-mono text-sm">{airlineText}</div>
          <div className="print-letter font-mono text-sm">{ncaaText}</div>
        </section>
      )}

      {/* sticky running total */}
      {fired && !cardVisible && (
        <div className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-runway/40 bg-tarmac/95 px-4 py-2.5 backdrop-blur" data-testid="sticky-total">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-widest text-gray-400">
                Estimated eligible claim · {isSample ? "Sample" : DISRUPTION_LABEL[form.disruption]}
              </p>
              <p className="truncate font-mono text-xl font-black text-runway">{stickyTotal}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" onClick={() => cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="rounded-lg bg-runway px-3 py-2 text-sm font-bold text-tarmac">
                See card
              </button>
              <button type="button" onClick={() => lettersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white">
                Letters
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="no-print mt-16 border-t border-white/10 pt-6 text-sm text-gray-400">
        <p>
          Rules from the{" "}
          <a href={NCAA_PART_19_PDF} target="_blank" rel="noopener noreferrer" className="text-runway underline underline-offset-4">
            Nigeria Civil Aviation Regulations 2023, Part 19 (Consumer Protection)
          </a>
          , published by the{" "}
          <a href="https://ncaa.gov.ng" target="_blank" rel="noopener noreferrer" className="text-runway underline underline-offset-4">
            NCAA
          </a>
          . TarmacDue is a passenger-rights tool, not legal advice. Built by Toyyib Olamilekan for Zura Hack: Beta Edition.
        </p>
        <p className="mt-2">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-runway underline underline-offset-4">
            Source code on GitHub
          </a>
        </p>
      </footer>
    </main>
  );
}

/* ---------- pieces ---------- */

function AirlineSaid() {
  return (
    <div className="rounded-3xl border border-white/10 bg-tarmac-2 p-6 shadow-2xl">
      <p className="text-xs uppercase tracking-widest text-gray-400">SMS · 2 hours before departure</p>
      <div className="mt-4 max-w-[85%] rounded-2xl rounded-tl-sm bg-gray-700/60 px-4 py-3 text-gray-100">
        Dear customer, your flight LOS to ABV has been cancelled due to operational reasons. You have been <b>rebooked</b> on tomorrow&apos;s
        flight. We regret any inconvenience.
      </div>
      <p className="mt-6 text-sm text-gray-400">Airline said: rebook.</p>
      <p className="text-2xl font-black text-white">Part 19 says: ₦131,875.</p>
      <p className="mt-2 text-sm text-gray-400">Press Fire it for me to see why.</p>
    </div>
  );
}

export interface ClaimCardProps {
  result: ReturnType<typeof computeClaim>;
  details: Details;
  today: string;
  isSample: boolean;
  waiting?: boolean;
  unsupported?: boolean;
  eligibilityIssues?: string[];
  /** notes about refund / compensation already received */
  eligibilityNotes?: string[];
}

export function ClaimCard({ result, details, today, isSample, waiting, unsupported, eligibilityIssues: issues = [], eligibilityNotes = [] }: ClaimCardProps) {
  if (unsupported) {
    return (
      <Notice title="Not supported yet" testId="card-unsupported">
        {UNSUPPORTED_INTL_DELAY}
      </Notice>
    );
  }
  if (waiting) {
    return (
      <Notice title="Your flight" testId="card-waiting">
        Enter your ticket price and what happened to see your estimated claim.
      </Notice>
    );
  }
  if (!result.ok) {
    return (
      <div className="rounded-3xl border-2 border-red-400/60 bg-paper p-6 text-gray-900">
        <p className="text-sm font-bold uppercase tracking-wider text-red-700">Check your inputs</p>
        <ul className="mt-2 list-disc pl-5 text-sm">
          {result.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-gray-700">The problem is marked in red under the input.</p>
      </div>
    );
  }
  if (issues.length > 0) {
    return (
      <div className="rounded-3xl border border-white/15 bg-tarmac-2 p-6 text-gray-100" data-testid="card-eligibility">
        <p className="text-xs font-bold uppercase tracking-widest text-runway">Confirm eligibility</p>
        <p className="mt-3 text-lg font-semibold">Tick the eligibility statements that are true for you to see your estimated claim.</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-gray-300">
          {issues.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </div>
    );
  }
  return <BoardingPass r={result} details={details} today={today} isSample={isSample} issues={issues} notes={eligibilityNotes} />;
}

function Notice({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="rounded-3xl border border-white/15 bg-tarmac-2 p-6 text-gray-100" data-testid={testId}>
      <p className="text-xs font-bold uppercase tracking-widest text-runway">{title}</p>
      <p className="mt-3 text-lg font-semibold">{children}</p>
    </div>
  );
}

function BoardingPass({ r, details, today, isSample, issues, notes: eligNotes = [] }: { r: ClaimResult; details: Details; today: string; isSample: boolean; issues: string[]; notes?: string[] }) {
  const fromCity = cityName(details.from, "From");
  const toCity = cityName(details.to, "To");
  const from = airportCode(details.from) ?? fromCity;
  const to = airportCode(details.to) ?? toCity;
  const owed = r.totals.map((t) => formatMoney(t.minor, t.currency)).join(" + ");
  const nothing = r.totals.length === 0;
  const eligible = issues.length === 0;
  const conditionalTotal = r.conditional.map((t) => formatMoney(t.minor, t.currency)).join(" + ");
  const atRiskTotal = r.atRisk.map((t) => formatMoney(t.minor, t.currency)).join(" + ");
  const letterDate = longDate(addDaysSafe(today, 14));
  const codeClass = (code: string) => (code.length <= 4 ? "font-mono text-4xl font-black" : "text-2xl font-black leading-tight break-words");

  return (
    <article className="claim-card overflow-hidden rounded-3xl bg-paper text-gray-900 shadow-[0_30px_80px_-20px_rgba(250,204,21,0.35)]">
      <div className="flex items-center justify-between bg-runway px-5 py-2.5 text-tarmac">
        <span className="text-xs font-extrabold uppercase tracking-[0.2em]">Claim pass · Part 19</span>
        <span className="text-xs font-bold" data-testid="badge">
          {isSample ? "SAMPLE" : DISRUPTION_LABEL[r.input.disruption].toUpperCase()}
        </span>
      </div>

      <div className="px-5 pt-4">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-widest text-gray-600">{fromCity}</p>
            <p className={codeClass(from)}>{from}</p>
          </div>
          <div className="pb-2 text-center text-gray-600">
            <span className="text-xl">✈</span>
            <p className="text-[10px] uppercase tracking-widest">{DISRUPTION_LABEL[r.input.disruption]}</p>
          </div>
          <div className="min-w-0 text-right">
            <p className="text-[11px] uppercase tracking-widest text-gray-600">{toCity}</p>
            <p className={codeClass(to)}>{to}</p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-tarmac px-4 py-4 text-white">
          <p className="text-xs uppercase tracking-widest text-gray-400">
            {!eligible ? "Estimate, eligibility unconfirmed" : nothing && r.conditional.length ? "Compensation uncertain" : "Estimated eligible claim"}
          </p>
          <p className="font-mono text-4xl font-black text-runway sm:text-5xl" data-testid="owed" aria-live="polite">
            {nothing ? (r.conditional.length ? conditionalTotal : "₦0") : owed}
          </p>
          {r.lines.length > 0 && (
            <p className="mt-1 font-mono text-sm text-gray-300">
              = {r.lines.map((l) => `${formatMoney(l.minor, l.currency)} ${shortLabel(l.key)}`).join(" + ")}
            </p>
          )}
          <p className="mt-2 text-xs text-gray-300">Based on your answers and NCAR 2023 Part 19. Subject to eligibility and supporting evidence.</p>
        </div>

        {!eligible && (
          <div role="status" className="mt-3 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="eligibility-warning">
            <b>Part 19 cash eligibility may not apply.</b> {issues.join(" ")}
          </div>
        )}
        {eligNotes.length > 0 && (
          <div role="status" className="mt-3 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="eligibility-notes">
            {eligNotes.join(" ")}
          </div>
        )}
        {r.compRange && (
          <div role="status" className="mt-3 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="comp-range">
            <b>Arrival time of the offered flight not known.</b> {r.compRange.text}
          </div>
        )}

        <ul className="mt-4 space-y-2 text-sm">
          {r.lines.map((l) => (
            <li key={l.key} className="flex justify-between gap-3">
              <span>
                <b>{l.label}</b>
                {l.math && <span className="ml-1 text-gray-600">· {l.math}</span>}
                <br />
                <CiteLink cite={l.cite} />
              </span>
              <span className="font-mono font-bold">{formatMoney(l.minor, l.currency)}</span>
            </li>
          ))}
          {r.atRisk.map((l) => (
            <li key={`risk-${l.key}`} className="flex justify-between gap-3 text-gray-600">
              <span>
                <b className="line-through decoration-1">{l.label}</b>
                <span className="ml-1">· airline can refuse only with proof</span>
                <br />
                <CiteLink cite={l.cite} />
              </span>
              <span className="font-mono">{formatMoney(l.minor, l.currency)}</span>
            </li>
          ))}
          {r.conditional.map((l) => (
            <li key={`cond-${l.key}`} className="flex justify-between gap-3 text-gray-700">
              <span>
                <b>{l.label}</b>
                <span className="ml-1">· uncertain until the offered flight&apos;s times are known</span>
                <br />
                <CiteLink cite={l.cite} />
              </span>
              <span className="font-mono">{formatMoney(l.minor, l.currency)}</span>
            </li>
          ))}
        </ul>
        {r.atRisk.length > 0 && (
          <p className="mt-3 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-800" data-testid="atrisk-note">
            The total above counts only money the airline can&apos;t refuse. Your letter also claims the {atRiskTotal} compensation, unless the airline
            proves in writing that the cause was beyond its control.
          </p>
        )}
      </div>

      <div className="perforation mx-0 my-4" />

      <div className="space-y-3 px-5 pb-5 text-sm">
        {r.deadline && (
          <p>
            <b>Regulatory payment timing:</b> {r.deadline.text} <CiteLink cite={r.deadline.cite} />
          </p>
        )}
        {claimOutcome(r) !== "none" && (
          <p>
            <b>Response date in your letter:</b> {letterDate} (14 days from today, the date your letter asks the airline to reply by).
          </p>
        )}
        {r.care.length > 0 && (
          <p>
            <b>Also owed free:</b> {r.care.map((c) => c.label.charAt(0).toLowerCase() + c.label.slice(1)).join(", ")}.
          </p>
        )}
        {r.notes.includes(GAZETTE_DELAY_NOTE) && (
          <p className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-amber-900" data-testid="gazette-note">
            {GAZETTE_DELAY_NOTE}
          </p>
        )}
        {r.input.disruption === "cancellation" && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
            <b>Cause:</b> {r.causeNote}
          </p>
        )}
        {r.notes.length > 0 && (
          <details className="text-gray-700">
            <summary className="cursor-pointer font-semibold">Why this amount?</summary>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-700">
              {r.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </details>
        )}
        <p className="font-mono text-[11px] text-gray-600">
          Cites:{" "}
          <a href={NCAA_PART_19_PDF} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            NCAR 2023 Part 19
          </a>{" "}
          · {r.citations.join(" · ")}
        </p>
      </div>
    </article>
  );
}

function CiteLink({ cite }: { cite: string }) {
  return (
    <a href={NCAA_PART_19_PDF} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-gray-600 underline decoration-dotted underline-offset-2">
      NCAR 2023 Part 19 · {cite}
    </a>
  );
}

function LettersPanel({
  letters,
  outcome,
  airlineText,
  ncaaText,
  edited: editedByTab,
  setEdit,
  eligibilityStep,
  downloadPacket,
  result,
  waiting,
  unsupported,
  eligible,
  letterTab,
  setLetterTab,
  copied,
  copy,
  download,
  escalation,
  setEscalation,
  today,
}: {
  letters: ReturnType<typeof buildLetters> | null;
  outcome: ClaimOutcome | null;
  airlineText: string;
  ncaaText: string;
  edited: Record<LetterKey, boolean>;
  setEdit: (k: "airline" | "ncaa", v: string | null) => void;
  eligibilityStep: number;
  downloadPacket: () => void;
  result: ReturnType<typeof computeClaim>;
  waiting: boolean;
  unsupported: boolean;
  eligible: boolean;
  letterTab: "airline" | "ncaa";
  setLetterTab: (t: "airline" | "ncaa") => void;
  copied: string | null;
  copy: (t: string, w: string) => void;
  download: (t: string, n: string) => void;
  escalation: ClaimState["escalation"];
  setEscalation: <K extends keyof ClaimState["escalation"]>(k: K, v: ClaimState["escalation"][K]) => void;
  today: string;
}) {
  if (unsupported) return <p className="text-sm text-gray-300">{UNSUPPORTED_INTL_DELAY} No letter is generated for this case.</p>;
  if (waiting) return <p className="text-sm text-gray-300">Enter your flight details and the letters appear here.</p>;
  if (!result.ok) return <p className="text-sm text-gray-300">Fix the input marked in red and the letters appear here.</p>;
  if (!eligible)
    return (
      <p className="text-sm text-gray-300" data-testid="letters-eligibility">
        Confirm the eligibility statements in step {eligibilityStep} to see your estimate and letters.
      </p>
    );
  if (!letters || outcome === "none") {
    return (
      <div className="rounded-xl border border-white/10 bg-tarmac-2 p-4" data-testid="no-money">
        <p className="text-lg font-bold text-white">No supported Part 19 entitlement identified.</p>
        <p className="mt-2 text-sm text-gray-300">{NO_MONEY}, and no re-routing or free assistance applies to these answers. No letter is generated, so nothing wrong gets sent.</p>
        {result.notes.includes(GAZETTE_DELAY_NOTE) && <p className="mt-2 text-sm text-gray-300">{GAZETTE_DELAY_NOTE}</p>}
      </div>
    );
  }
  const nonMonetary = outcome === "non-monetary";
  const currentLetter = letterTab === "airline" ? airlineText : ncaaText;
  const edited = editedByTab[letterTab];
  const replyBy = longDate(letters.responseDate);
  return (
    <>
      {nonMonetary && (
        <p className="mb-3 rounded-lg border border-runway/40 bg-runway/10 px-3 py-2 text-sm text-gray-100" data-testid="non-monetary">
          <b className="text-runway">No cash claimed, but you have rights.</b> These letters ask the airline for the{" "}
          {result.input.choice === "reroute" && result.input.disruption !== "bag" ? "re-routing and free assistance" : "free assistance"} Part 19 requires.
        </p>
      )}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <TabButton active={letterTab === "airline"} onClick={() => setLetterTab("airline")} label={nonMonetary ? "Step 1 · Airline request" : "Step 1 · Airline"} sub="Send today" />
        <TabButton
          active={letterTab === "ncaa"}
          onClick={() => setLetterTab("ncaa")}
          label="Step 2 · NCAA"
          sub={letters.ncaaDraft ? "Draft: contact the airline first" : "If the airline doesn't settle it"}
        />
      </div>

      {letterTab === "ncaa" && (
        <div className="mb-3 space-y-3 rounded-xl border border-white/10 p-3">
          <label className="flex items-center gap-2 text-sm text-gray-200">
            <input
              type="checkbox"
              checked={escalation.contacted}
              onChange={(e) => setEscalation("contacted", e.target.checked)}
              className="h-4 w-4 accent-yellow-400"
            />
            I have already contacted the airline
          </label>
          {escalation.contacted && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-gray-400">Date you contacted the airline</span>
                <input
                  type="date"
                  max={today}
                  value={escalation.contactDate}
                  onChange={(e) => setEscalation("contactDate", e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2 text-white [color-scheme:dark]"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-gray-400">Did the airline reply?</span>
                <select
                  value={escalation.airlineReply}
                  onChange={(e) => setEscalation("airlineReply", e.target.value as ClaimState["escalation"]["airlineReply"])}
                  className="w-full rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2 text-white"
                >
                  <option value="">Choose…</option>
                  <option value="none">No reply yet</option>
                  <option value="refused">Replied and refused</option>
                  <option value="unresolved">Replied, still unresolved</option>
                  <option value="resolved">Resolved by the airline</option>
                </select>
              </label>
            </div>
          )}
          {letters.ncaaDraft && (
            <div role="status" className="rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-sm text-amber-100" data-testid="ncaa-draft">
              <p>
                {NCAA_DRAFT_LABEL}. The NCAA asks you to notify the airline first (19.24.1.3).
              </p>
              <ul className="mt-1 list-disc pl-5">
                {letters.ncaaDraftReasons.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <label className="mb-1.5 block text-xs text-gray-400" htmlFor="letter-editor">
        You can edit this letter before copying or downloading. Fill in your details first. Changing any input resets your manual edits.
      </label>
      <textarea
        id="letter-editor"
        aria-label={letterTab === "airline" ? "Airline letter (editable)" : "NCAA letter (editable)"}
        value={currentLetter}
        onChange={(e) => setEdit(letterTab, e.target.value)}
        spellCheck={false}
        className="h-[460px] w-full resize-y rounded-xl border border-white/10 bg-paper p-4 font-mono text-[13px] leading-relaxed text-gray-900"
        data-testid="letter"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton onClick={() => copy(currentLetter, letterTab)}>
          {copied === letterTab ? "Copied" : copied === "failed" ? "Copy failed: select the text" : "Copy letter"}
        </ActionButton>
        <ActionButton onClick={() => download(currentLetter, letterTab === "airline" ? "tarmacdue-airline-claim.txt" : "tarmacdue-ncaa-complaint.txt")}>
          Download .txt
        </ActionButton>
        {edited && <ActionButton onClick={() => setEdit(letterTab, null)}>Reset to generated text</ActionButton>}
        <ActionButton onClick={downloadPacket}>Download claim packet (.txt)</ActionButton>
        <ActionButton onClick={() => window.print()}>Print card + letters</ActionButton>
      </div>
      <p className="mt-2 text-xs text-gray-400">
        Your letter asks the airline to respond by {replyBy}. That is your requested date, not a deadline set by Part 19. The claim packet bundles the summary,
        evidence checklist and both letters.
      </p>
    </>
  );
}

function addDaysSafe(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function shortLabel(key: string): string {
  switch (key) {
    case "refund":
      return "fare";
    case "compensation":
      return "comp.";
    case "first-needs":
      return "first needs";
    case "bag-fee":
      return "bag fee";
    default:
      return key;
  }
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-tarmac-2/60 p-5">
      <h2 className="mb-3 flex items-center gap-3 text-lg font-bold text-white">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-runway text-sm font-black text-tarmac">{n}</span>
        {title}
      </h2>
      {children}
    </div>
  );
}

/** arrow-key navigation for radio-style button groups */
function arrowKeys<T extends string>(e: React.KeyboardEvent, values: T[], current: T, onChange: (v: T) => void) {
  const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!dir) return;
  e.preventDefault();
  const i = Math.max(0, values.indexOf(current));
  const next = values[(i + dir + values.length) % values.length];
  onChange(next);
  const group = e.currentTarget as HTMLElement;
  setTimeout(() => group.querySelectorAll<HTMLButtonElement>('[role="radio"]')[values.indexOf(next)]?.focus(), 0);
}

function RadioGroup({
  label,
  value,
  options,
  onChange,
  cols,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
  cols?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cols ? "grid grid-cols-3 gap-2" : "flex flex-wrap gap-2"}
      onKeyDown={(e) => arrowKeys(e, options.map(([v]) => v), value, onChange)}
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          tabIndex={value === v ? 0 : -1}
          onClick={() => onChange(v)}
          className={`rounded-lg border px-3 py-2 font-semibold transition ${cols ? "px-2 text-xs sm:text-sm" : "text-sm"} ${
            value === v ? "border-runway bg-runway text-tarmac" : "border-white/15 text-gray-200 hover:border-white/30"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Segmented({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div>
      <Label>{label}</Label>
      <RadioGroup label={label} value={value} options={options} onChange={onChange} />
    </div>
  );
}

function FieldError({ id, errors }: { id?: string; errors?: string[] }) {
  if (!errors || errors.length === 0) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm font-semibold text-red-400">
      {errors.join(" ")}
    </p>
  );
}

function Duration({
  label,
  h,
  m,
  onH,
  onM,
  hint,
  hoursOnly,
  errors,
}: {
  label: string;
  h: string;
  m: string;
  onH: (v: string) => void;
  onM?: (v: string) => void;
  hint?: string;
  hoursOnly?: boolean;
  errors?: string[];
}) {
  const bad = !!errors?.length;
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          inputMode="numeric"
          aria-label={`${label} (hours)`}
          aria-invalid={bad}
          value={h}
          onChange={(e) => onH(e.target.value)}
          className={`${INPUT} w-24 text-lg font-semibold ${bad ? ERR_BORDER : OK_BORDER}`}
        />
        <span className="text-gray-400">h</span>
        {!hoursOnly && (
          <>
            <input
              inputMode="numeric"
              aria-label={`${label} (minutes)`}
              aria-invalid={bad}
              value={m}
              onChange={(e) => onM?.(e.target.value)}
              className={`${INPUT} w-20 text-lg font-semibold ${bad ? ERR_BORDER : OK_BORDER}`}
            />
            <span className="text-gray-400">min</span>
          </>
        )}
      </div>
      <FieldError errors={errors} />
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 text-sm font-medium text-gray-300">{children}</p>;
}

function Text({ label, value, onChange, placeholder }: { label: string; value?: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-gray-400">{label}</span>
      <input
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2 text-white placeholder:text-gray-400"
      />
    </label>
  );
}

function TabButton({ active, onClick, label, sub }: { active: boolean; onClick: () => void; label: string; sub: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-xl border px-3 py-2 text-left ${active ? "border-runway bg-runway/10" : "border-white/15 hover:border-white/30"}`}
    >
      <span className="block text-sm font-bold text-white">{label}</span>
      <span className="block text-xs text-gray-400">{sub}</span>
    </button>
  );
}

function ActionButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white hover:bg-white/5">
      {children}
    </button>
  );
}

function SampleBanner({ onBlank, onConfirm, compact }: { onBlank: () => void; onConfirm: () => void; compact?: boolean }) {
  return (
    <div className={"no-print rounded-xl border border-runway/50 bg-runway/10 p-3 " + (compact ? "mt-4" : "mb-3")} data-testid="sample-banner">
      <p className="text-sm text-gray-100">
        <b className="text-runway">SAMPLE.</b> You&apos;re looking at the demo flight. Any edits stay labelled SAMPLE until you switch.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={onConfirm} className="rounded-lg bg-runway px-3 py-2 text-sm font-bold text-tarmac">
          Use these values as my real flight
        </button>
        <button type="button" onClick={onBlank} className="rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white hover:bg-white/5">
          Switch to blank personal claim
        </button>
      </div>
    </div>
  );
}

/** plain-text claim summary for the downloadable packet */
function claimSummary(r: ClaimResult, isSample: boolean): string[] {
  const out: string[] = [];
  const label = r.input.disruption === "cancellation" ? "Cancellation" : r.input.disruption === "delay" ? "Delay" : "Delayed bag";
  out.push((isSample ? "Sample · " : "") + label + " · " + (r.input.scope === "domestic" ? "within Nigeria" : "international"));
  const owed = r.totals.map((t) => formatMoney(t.minor, t.currency)).join(" + ");
  out.push("Estimated eligible claim: " + (r.totals.length ? owed : "no cash counted"));
  for (const l of r.lines) out.push("- " + l.label + ": " + formatMoney(l.minor, l.currency) + " [NCAR 2023 " + l.cite + "]");
  for (const l of r.atRisk) out.push("- " + l.label + ": " + formatMoney(l.minor, l.currency) + " (airline can refuse only with proof) [NCAR 2023 " + l.cite + "]");
  for (const l of r.conditional) out.push("- " + l.label + ": " + formatMoney(l.minor, l.currency) + " (uncertain until the offered flight's times are known) [NCAR 2023 " + l.cite + "]");
  if (r.compRange) out.push(r.compRange.text);
  if (r.care.length) out.push("Also owed free: " + r.care.map((c) => c.label.charAt(0).toLowerCase() + c.label.slice(1)).join(", ") + ".");
  if (r.deadline) out.push("Regulatory payment timing: " + r.deadline.text);
  if (r.notes.includes(GAZETTE_DELAY_NOTE)) out.push(GAZETTE_DELAY_NOTE);
  out.push("Subject to eligibility and supporting evidence.");
  return out;
}
