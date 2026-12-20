"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildLetters, longDate, type LetterDetails } from "@/lib/letters";
import { type Currency, formatMoney } from "@/lib/money";
import { type Cause, type Choice, type ClaimResult, computeClaim, type Disruption, type Scope } from "@/lib/rules";
import { SAMPLE_DETAILS, SAMPLE_INPUT } from "@/lib/sample";

interface Form {
  cause: Cause;
  disruption: Disruption;
  scope: Scope;
  currency: Currency;
  fare: string;
  noticeH: string;
  noticeM: string;
  delayH: string;
  delayM: string;
  choice: Choice;
  rerouteOffered: boolean;
  rerouteH: string;
  rerouteM: string;
  bagH: string;
  bagFee: string;
}

const SAMPLE_FORM: Form = {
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
  rerouteH: "0",
  rerouteM: "45",
  bagH: "30",
  bagFee: "",
};

type Details = Omit<LetterDetails, "today">;

/** hours + minutes boxes → whole minutes; NaN if not whole non-negative numbers */
function toMinutes(h: string, m: string): number {
  const hh = h.trim() === "" ? 0 : Number(h);
  const mm = m.trim() === "" ? 0 : Number(m);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return Number.NaN;
  if (hh < 0 || mm < 0) return -1;
  return Math.round(hh * 60 + mm); // "2.5" hours → 150 minutes
}

function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function airportCode(place: string | undefined, fallback: string): string {
  if (!place) return fallback;
  const inParens = /\(([A-Za-z]{3})\)/.exec(place);
  if (inParens) return inParens[1].toUpperCase();
  const letters = place.replace(/[^A-Za-z]/g, "");
  return letters.length >= 3 ? letters.slice(0, 3).toUpperCase() : fallback;
}

function cityName(place: string | undefined, fallback: string): string {
  if (!place || !place.trim()) return fallback;
  return place.replace(/\s*\([^)]*\)\s*/, "").trim() || fallback;
}

const DISRUPTION_LABEL: Record<Disruption, string> = {
  cancellation: "Cancelled",
  delay: "Delayed",
  bag: "Bag missing",
};

export default function TarmacDue() {
  const [fired, setFired] = useState(false);
  const [form, setForm] = useState<Form>(SAMPLE_FORM);
  const [details, setDetails] = useState<Details>(SAMPLE_DETAILS);
  const [today, setToday] = useState("2026-12-20");
  const [letterTab, setLetterTab] = useState<"airline" | "ncaa">("airline");
  const [copied, setCopied] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(true);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => setToday(todayISO()), []);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setIsSample(false);
    setFired(true);
    setForm((f) => {
      const next = { ...f, [key]: value };
      // delays are covered for flights within Nigeria only (see README, Limits)
      if (next.disruption === "delay") next.scope = "domestic";
      return next;
    });
  };
  /** the cause toggle on the card keeps the sample label: same flight, different cause */
  const setCause = (cause: Cause) => {
    setFired(true);
    setForm((f) => ({ ...f, cause }));
  };
  const setD = <K extends keyof Details>(key: K, value: Details[K]) => {
    setIsSample(false);
    setDetails((d) => ({ ...d, [key]: value }));
  };

  const result = useMemo(
    () =>
      computeClaim({
        scope: form.scope,
        disruption: form.disruption,
        cause: form.cause,
        currency: form.scope === "domestic" ? "NGN" : form.currency,
        fare: form.fare,
        noticeMinutes: toMinutes(form.noticeH, form.noticeM),
        delayMinutes: toMinutes(form.delayH, form.delayM),
        choice: form.choice,
        rerouteLateMinutes: form.rerouteOffered ? toMinutes(form.rerouteH, form.rerouteM) : null,
        bagLateMinutes: toMinutes(form.bagH, "0"),
        bagFee: form.bagFee,
      }),
    [form],
  );

  const letters = useMemo(() => (result.ok ? buildLetters(result, { ...details, today }) : null), [result, details, today]);

  function fire() {
    setForm(SAMPLE_FORM);
    setDetails(SAMPLE_DETAILS);
    setIsSample(true);
    setFired(true);
  }

  function reset() {
    setFired(false);
    setForm(SAMPLE_FORM);
    setDetails(SAMPLE_DETAILS);
    setIsSample(true);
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

  const currentLetter = letters ? (letterTab === "airline" ? letters.airline : letters.ncaa) : "";

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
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
            Nigeria&apos;s aviation rules can give you a refund, 25% compensation and more when an airline cancels or delays you. Most passengers
            take the rebooking and never ask. TarmacDue works out the exact amount, cites the section, and writes the letters.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={fire}
              className="rounded-xl bg-runway px-6 py-4 text-lg font-extrabold text-tarmac shadow-[0_0_0_4px_rgba(250,204,21,0.25)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-runway/60"
            >
              Fire it for me
            </button>
            <button
              type="button"
              onClick={() => {
                setFired(true);
                setIsSample(false);
                setDetails({ passengerName: "", airline: "", flightNumber: "", flightDate: "", from: "", to: "", bookingRef: "" });
                formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="rounded-xl border border-white/20 px-5 py-4 font-semibold text-white hover:bg-white/5"
            >
              Use my own flight
            </button>
          </div>
          <p className="mt-3 text-sm text-gray-400">Sample: Lagos to Abuja, ₦105,500, cancelled 2 hours before departure for &ldquo;operational reasons&rdquo;.</p>
        </div>

        {/* the card that flips */}
        <div className={`flip ${fired ? "flipped" : ""}`}>
          <div className="flip-inner">
            <div className="flip-front no-print" aria-hidden={fired}>
              <AirlineSaid />
            </div>
            <div className="flip-back" aria-hidden={!fired}>
              <ClaimCard result={result} details={details} today={today} isSample={isSample} />
            </div>
          </div>
          {fired && form.disruption !== "bag" && (
            <div className="no-print mt-3">
              <p className="mb-1.5 text-xs uppercase tracking-widest text-gray-400">What caused it? Change it and watch the card</p>
              <div role="radiogroup" aria-label="Cause" className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["airline", "Airline's fault"],
                    ["unknown", "No reason given"],
                    ["extraordinary", "Weather or security"],
                  ] as [Cause, string][]
                ).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={form.cause === v}
                    onClick={() => setCause(v)}
                    className={`rounded-lg border px-2 py-2 text-xs font-bold sm:text-sm ${form.cause === v ? "border-runway bg-runway text-tarmac" : "border-white/20 text-gray-100 hover:border-white/40"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="runway-line no-print my-12 opacity-70" />

      {/* inputs */}
      <section ref={formRef} className="no-print grid scroll-mt-6 gap-8 lg:grid-cols-2">
        <div className="space-y-8">
          <Step n={1} title="What did the airline say caused it?">
            <p className="mb-3 text-sm text-gray-400">This decides whether the airline can refuse compensation. Your refund doesn&apos;t depend on it.</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <Choice active={form.cause === "airline"} onClick={() => set("cause", "airline")} title="Its own problem" sub="Crew, scheduling, overbooking, a fault it could fix" />
              <Choice active={form.cause === "unknown"} onClick={() => set("cause", "unknown")} title="No reason given" sub='Or just "operational reasons"' />
              <Choice active={form.cause === "extraordinary"} onClick={() => set("cause", "extraordinary")} title="Weather or security" sub="Storm, security alert, air traffic control, airport closed" />
            </div>
          </Step>

          <Step n={2} title="What happened?">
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
              {form.disruption === "delay" ? (
                <p className="text-sm text-gray-400">Delays: flights within Nigeria.</p>
              ) : (
                <Segmented
                  label="Flight"
                  value={form.scope}
                  options={[
                    ["domestic", "Within Nigeria"],
                    ["international", "International"],
                  ]}
                  onChange={(v) => set("scope", v as Scope)}
                />
              )}

              {form.disruption !== "bag" && (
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
                      value={form.fare}
                      onChange={(e) => set("fare", e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2.5 text-lg font-semibold text-white"
                    />
                  </div>
                </div>
              )}

              {form.disruption === "cancellation" && (
                <Duration
                  label="How long before departure were you told?"
                  h={form.noticeH}
                  m={form.noticeM}
                  onH={(v) => set("noticeH", v)}
                  onM={(v) => set("noticeM", v)}
                  hint={form.scope === "domestic" ? "Under 24 hours means compensation." : "Under 7 days (168 hours) means compensation."}
                />
              )}
              {form.disruption === "delay" && (
                <Duration
                  label="How late did the flight leave?"
                  h={form.delayH}
                  m={form.delayM}
                  onH={(v) => set("delayH", v)}
                  onM={(v) => set("delayM", v)}
                  hint="2 h: refreshments · over 3 h: refund · over 6 h: 25%."
                />
              )}
              {(form.disruption === "cancellation" || (form.disruption === "delay" && form.scope === "domestic" && toMinutes(form.delayH, form.delayM) > 180)) && (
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
              {form.disruption === "cancellation" && (
                <div className="rounded-lg border border-white/10 p-3">
                  <label className="flex items-center gap-2 text-sm text-gray-200">
                    <input type="checkbox" checked={form.rerouteOffered} onChange={(e) => set("rerouteOffered", e.target.checked)} className="h-4 w-4 accent-yellow-400" />
                    The airline offered me another flight
                  </label>
                  {form.rerouteOffered && (
                    <div className="mt-3">
                      <Duration
                        label="How much later than your original arrival would it land?"
                        h={form.rerouteH}
                        m={form.rerouteM}
                        onH={(v) => set("rerouteH", v)}
                        onM={(v) => set("rerouteM", v)}
                        hint="A close alternative can halve or remove compensation."
                      />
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
                  <Duration label="Hours since landing without your bag" h={form.bagH} m="" onH={(v) => set("bagH", v)} hint="Over 24 hours brings back any checked-bag fee." hoursOnly />
                  <div>
                    <Label>Checked-bag fee you paid, in {form.scope === "international" ? form.currency : "NGN"} (optional)</Label>
                    <input
                      inputMode="decimal"
                      aria-label="Checked-bag fee"
                      value={form.bagFee}
                      onChange={(e) => set("bagFee", e.target.value)}
                      placeholder="e.g. 5000"
                      className="w-full rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2.5 text-white placeholder:text-gray-500"
                    />
                  </div>
                </>
              )}
            </div>
          </Step>

          <Step n={3} title="Your details, for the letters">
            <p className="mb-3 text-sm text-gray-400">Stays in your browser. Nothing is sent anywhere.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Your full name" value={details.passengerName} onChange={(v) => setD("passengerName", v)} />
              <Text label="Airline" value={details.airline} onChange={(v) => setD("airline", v)} />
              <Text label="Flight number" value={details.flightNumber} onChange={(v) => setD("flightNumber", v)} />
              <Text label="Flight date" value={details.flightDate} onChange={(v) => setD("flightDate", v)} />
              <Text label="From" value={details.from} onChange={(v) => setD("from", v)} />
              <Text label="To" value={details.to} onChange={(v) => setD("to", v)} />
              <Text label="Booking reference" value={details.bookingRef} onChange={(v) => setD("bookingRef", v)} />
            </div>
            <button type="button" onClick={reset} className="mt-4 text-sm text-gray-400 underline underline-offset-4 hover:text-white">
              Start over
            </button>
          </Step>
        </div>

        {/* letters */}
        <div className="lg:sticky lg:top-6 lg:self-start">
          <Step n={4} title="Send it: two letters, in order">
            {letters ? (
              <>
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <TabButton active={letterTab === "airline"} onClick={() => setLetterTab("airline")} label="Step 1 · Airline" sub="Send today" />
                  <TabButton
                    active={letterTab === "ncaa"}
                    onClick={() => setLetterTab("ncaa")}
                    label="Step 2 · NCAA"
                    sub={`If unpaid by ${longDate(letters.escalationDate)}`}
                  />
                </div>
                <pre className="max-h-[460px] overflow-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-paper p-4 font-mono text-[13px] leading-relaxed text-gray-900">
                  {currentLetter}
                </pre>
                <div className="mt-3 flex flex-wrap gap-2">
                  <ActionButton onClick={() => copy(currentLetter, letterTab)}>
                    {copied === letterTab ? "Copied" : copied === "failed" ? "Copy failed: select the text" : "Copy letter"}
                  </ActionButton>
                  <ActionButton onClick={() => download(currentLetter, letterTab === "airline" ? "tarmacdue-airline-claim.txt" : "tarmacdue-ncaa-complaint.txt")}>Download .txt</ActionButton>
                  <ActionButton onClick={() => window.print()}>Print card + letters</ActionButton>
                </div>
              </>
            ) : (
              <p className="text-sm text-gray-400">Fix the highlighted input and the letters appear here.</p>
            )}
          </Step>
        </div>
      </section>

      {/* print-only letters */}
      {letters && (
        <section className="hidden print:block">
          <div className="print-letter font-mono text-sm">{letters.airline}</div>
          <div className="print-letter font-mono text-sm">{letters.ncaa}</div>
        </section>
      )}

      <footer className="no-print mt-16 border-t border-white/10 pt-6 text-sm text-gray-400">
        <p>
          Rules from the Nigeria Civil Aviation Regulations 2023, Part 19 (Consumer Protection), published by the NCAA. TarmacDue is a
          passenger-rights tool, not legal advice. Built by Toyyib Olamilekan for Zura Hack: Beta Edition.
        </p>
      </footer>
    </main>
  );
}

/* ---------- pieces ---------- */

function AirlineSaid() {
  return (
    <div className="rounded-3xl border border-white/10 bg-tarmac-2 p-6 shadow-2xl">
      <p className="text-xs uppercase tracking-widest text-gray-500">SMS · 2 hours before departure</p>
      <div className="mt-4 max-w-[85%] rounded-2xl rounded-tl-sm bg-gray-700/60 px-4 py-3 text-gray-100">
        Dear customer, your flight LOS to ABV has been cancelled due to operational reasons. You have been <b>rebooked</b> on tomorrow&apos;s
        flight. We regret any inconvenience.
      </div>
      <p className="mt-6 text-sm text-gray-400">Airline said: rebook.</p>
      <p className="text-2xl font-black text-white">Part 19 says: ₦131,875.</p>
      <p className="mt-2 text-sm text-gray-500">Press Fire it for me to see why.</p>
    </div>
  );
}

export function ClaimCard({ result, details, today, isSample }: { result: ReturnType<typeof computeClaim>; details: Details; today: string; isSample: boolean }) {
  if (!result.ok) {
    return (
      <div className="rounded-3xl border-2 border-red-400/60 bg-paper p-6 text-gray-900">
        <p className="text-sm font-bold uppercase tracking-wider text-red-700">Check your inputs</p>
        <ul className="mt-2 list-disc pl-5 text-sm">
          {result.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    );
  }
  return <BoardingPass r={result} details={details} today={today} isSample={isSample} />;
}

function BoardingPass({ r, details, today, isSample }: { r: ClaimResult; details: Details; today: string; isSample: boolean }) {
  const from = airportCode(details.from, "FROM");
  const to = airportCode(details.to, "TO");
  const owed = r.totals.map((t) => formatMoney(t.minor, t.currency)).join(" + ");
  const nothing = r.totals.length === 0;
  const due = r.deadline ? longDate(addDaysSafe(today, r.deadline.days)) : null;

  return (
    <article className="claim-card overflow-hidden rounded-3xl bg-paper text-gray-900 shadow-[0_30px_80px_-20px_rgba(250,204,21,0.35)]">
      <div className="flex items-center justify-between bg-runway px-5 py-2.5 text-tarmac">
        <span className="text-xs font-extrabold uppercase tracking-[0.2em]">Claim pass · Part 19</span>
        <span className="text-xs font-bold">{isSample ? "SAMPLE" : DISRUPTION_LABEL[r.input.disruption].toUpperCase()}</span>
      </div>

      <div className="px-5 pt-4">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-gray-500">{cityName(details.from, "From")}</p>
            <p className="font-mono text-4xl font-black">{from}</p>
          </div>
          <div className="pb-2 text-center text-gray-500">
            <span className="text-xl">✈</span>
            <p className="text-[10px] uppercase tracking-widest">{DISRUPTION_LABEL[r.input.disruption]}</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] uppercase tracking-widest text-gray-500">{cityName(details.to, "To")}</p>
            <p className="font-mono text-4xl font-black">{to}</p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-tarmac px-4 py-4 text-white">
          <p className="text-xs uppercase tracking-widest text-gray-400">{nothing ? "Cash owed right now" : "Airline owes you"}</p>
          <p className="font-mono text-4xl font-black text-runway sm:text-5xl" data-testid="owed" aria-live="polite">
            {nothing ? "₦0" : owed}
          </p>
          {r.lines.length > 0 && (
            <p className="mt-1 font-mono text-sm text-gray-300">
              = {r.lines.map((l) => `${formatMoney(l.minor, l.currency)} ${shortLabel(l.key)}`).join(" + ")}
            </p>
          )}
        </div>

        <ul className="mt-4 space-y-2 text-sm">
          {r.lines.map((l) => (
            <li key={l.key} className="flex justify-between gap-3">
              <span>
                <b>{l.label}</b>
                {l.math && <span className="ml-1 text-gray-600">· {l.math}</span>}
                <br />
                <span className="font-mono text-xs text-gray-500">NCAR 2023 Part 19 · {l.cite}</span>
              </span>
              <span className="font-mono font-bold">{formatMoney(l.minor, l.currency)}</span>
            </li>
          ))}
          {r.atRisk.map((l) => (
            <li key={`risk-${l.key}`} className="flex justify-between gap-3 text-gray-500">
              <span>
                <b className="line-through decoration-1">{l.label}</b>
                <span className="ml-1">· airline can refuse only with proof</span>
                <br />
                <span className="font-mono text-xs">NCAR 2023 Part 19 · {l.cite}</span>
              </span>
              <span className="font-mono">{formatMoney(l.minor, l.currency)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="perforation mx-0 my-4" />

      <div className="space-y-3 px-5 pb-5 text-sm">
        {r.deadline && (
          <p>
            <b>Deadline:</b> {r.deadline.text}{" "}
            {due && (
              <>
                Letter sent today → pay by <b>{due}</b>.
              </>
            )}{" "}
            <span className="font-mono text-xs text-gray-500">{r.deadline.cite}</span>
          </p>
        )}
        {r.care.length > 0 && (
          <p>
            <b>Also owed free:</b> {r.care.map((c) => c.label.charAt(0).toLowerCase() + c.label.slice(1)).join(", ")}.
          </p>
        )}
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
          <b>Cause:</b> {r.causeNote}
        </p>
        {r.notes.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-gray-600">
            {r.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        <p className="font-mono text-[11px] text-gray-600">Cites: {r.citations.join(" · ")}</p>
      </div>
    </article>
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

function Choice({ active, onClick, title, sub }: { active: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-xl border p-3 text-left transition ${active ? "border-runway bg-runway/10" : "border-white/15 hover:border-white/30"}`}
    >
      <span className="block font-semibold text-white">{title}</span>
      <span className="block text-xs text-gray-400">{sub}</span>
    </button>
  );
}

function Segmented({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div>
      <Label>{label}</Label>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${value === v ? "border-runway bg-runway text-tarmac" : "border-white/15 text-gray-200 hover:border-white/30"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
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
}: {
  label: string;
  h: string;
  m: string;
  onH: (v: string) => void;
  onM?: (v: string) => void;
  hint?: string;
  hoursOnly?: boolean;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input inputMode="numeric" aria-label={`${label} (hours)`} value={h} onChange={(e) => onH(e.target.value)} className="w-24 rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2.5 text-lg font-semibold text-white" />
        <span className="text-gray-400">h</span>
        {!hoursOnly && (
          <>
            <input inputMode="numeric" aria-label={`${label} (minutes)`} value={m} onChange={(e) => onM?.(e.target.value)} className="w-20 rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2.5 text-lg font-semibold text-white" />
            <span className="text-gray-400">min</span>
          </>
        )}
      </div>
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 text-sm font-medium text-gray-300">{children}</p>;
}

function Text({ label, value, onChange }: { label: string; value?: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-gray-400">{label}</span>
      <input value={value ?? ""} onChange={(e) => onChange(e.target.value)} className="w-full rounded-lg border border-white/15 bg-tarmac-2 px-3 py-2 text-white" />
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
