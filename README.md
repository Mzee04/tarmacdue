# TarmacDue

**Your flight was cancelled. The airline said "rebook". Nigerian law says it may owe you cash.**

TarmacDue turns a cancelled flight, a long delay or a delayed bag into a claim card that estimates what the airline owes under the **Nigeria Civil Aviation Regulations 2023, Part 19 (Consumer Protection)**, with the math written out and the section cited on every line. Then it writes the two letters you need: one to the airline, and one to the NCAA, kept as a draft until you confirm you contacted the airline.

Built for **Zura Hack: Beta Edition** (Fintech & payments) by **Toyyib Olamilekan**.

- No accounts, no API keys, no live flight data. Everything runs in the browser; nothing you type leaves it.
- Every naira is integer kobo. `₦131,875 = ₦105,500 fare + ₦26,375 (25%)`, exactly.
- 160 tests cover every threshold in the rules (23 h 59 min vs 24 h, 3 h vs 3 h 01 min, 6 h vs 6 h 01 min, 7 days, re-routing cut-offs, bad input).

## Try it in 10 seconds

Press **Fire it for me**. The sample is a Lagos to Abuja ticket (₦105,500) cancelled 2 hours before departure "due to operational reasons". The card flips from *Airline said: rebook* to **Estimated eligible claim ₦131,875**, with the sections, the refund deadline and the cause rule. Then tap the three cause buttons under the card, or change the fare, the notice time or the disruption type and watch the card recompute.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # vitest: 160 tests
npm run typecheck  # tsc --noEmit
npm run build      # next build
```

Node 20.9 or newer. GitHub Actions runs the same four checks on every push (`.github/workflows/ci.yml`). Deploys to Vercel as-is (static page, no environment variables).

## The rules it applies

All section numbers are from the NCAA's published text of NCAR 2023 Part 19. "Compensation" is a percentage of the ticket price, on top of any refund.

| Situation | What you're owed | Part 19 |
|---|---|---|
| **Cancelled, domestic**, told less than 24 h before departure | Refund (or new flight) **+ 25%** | 19.7.1.1(c), 19.8.1.1(a), 19.9.1.1 |
| **Cancelled, international**, told less than 7 days before | Refund (or new flight) **+ 30%** | 19.7.1.1(d)(1), 19.8.1.1(b) |
| International, told 3 to 7 days ahead and offered a flight leaving no more than 2 h early and landing under 4 h late | No compensation | 19.7.1.1(d)(2) |
| International, told under 7 days ahead and offered a flight leaving no more than 1 h early and landing under 2 h late | No compensation | 19.7.1.1(d)(3) |
| Offered a new flight landing within 1 h (domestic) or 3 h (international) of the original | Compensation may be halved | 19.8.1.2 |
| **Delayed, domestic**, 2 h | Refreshments, two calls/SMS/emails | 19.6.1.1(a), 19.10 |
| Domestic, beyond 3 h | Refund or new flight, if you choose not to travel (default: "I still took the flight", no refund) | 19.6.1.1(b), 19.9.1.1 |
| Domestic delay, 10 PM to 4 AM, or airport closed | Hotel and transport | 19.6.1.1(c), 19.10.1.1(c)/(d) |
| **Bag didn't arrive** | **₦10,000** domestic / **$170** international first-needs payment, bag sent on the next flight | 19.18.2.1(a) |
| Bag not delivered within 24 h | Checked-bag fee refunded too | 19.18.2.1(d) |
| Refund timing | Domestic cash: immediately. Card, transfer, voucher or international: within 14 days | 19.9.1.1(a) |
| Complaint to the regulator | After the airline's Consumer Affairs Unit was notified and didn't resolve it, in writing to the NCAA (cpd@ncaa.gov.ng), with copies of tickets and tags | 19.22.1.1, 19.24.1.3, 19.24.1.4 |

**The cause question.** Part 19 lets an airline refuse *compensation* for a cancellation (19.7.1.3) only if it **proves** extraordinary circumstances that couldn't have been avoided with all reasonable measures. The refund stays either way. So TarmacDue asks the cause first:

- *Its own problem* (crew, scheduling, overbooking): compensation is owed.
- *No reason, or "operational reasons"*: compensation is claimed, and the letter asks the airline for written proof.
- *Weather or security*: compensation is shown as "airline can refuse only with proof", struck through, and the refund still counts.

The ₦10,000 / $170 delayed-bag payment is in 19.18.2.1(a) and was restated by the NCAA on 25 October 2024 as a "first-needs" payment.

## How it's built

```
src/lib/money.ts     parse "₦105,500" → 10550000 kobo; integer percent and half; formatting
src/lib/rules.ts     computeClaim(input) → lines, at-risk compensation, care, deadline, citations
src/lib/letters.ts   step 1 airline claim and step 2 NCAA complaint (draft until the airline was contacted)
src/lib/sample.ts    the "Fire it for me" sample
src/lib/claimForm.ts sample vs personal-flight state, eligibility questions, evidence checklist
src/lib/airports.ts  real IATA codes for Nigerian and common international airports
src/components/TarmacDue.tsx   the page: cause question, inputs, boarding-pass card, letters
tests/               160 vitest tests
```

`computeClaim` is a pure function, so the judge demo and the tests run the same code.

## Limits

- **Not legal advice.** TarmacDue is a passenger-rights tool. It reads the regulation; it doesn't know your ticket's fare rules or what the airline can prove.
- **International delays are left out.** The NCAA's published Part 19 PDF lists "19.6.2 International Flights" in its contents but prints no international-delay rules in the text. Rather than guess, TarmacDue covers delays on flights within Nigeria and says so on screen. International cancellations and delayed bags are covered.
- **No cash compensation for domestic delays.** In the published Part 19 PDF, 19.6.1.1 has only (a) care after 2 hours, (b) refund or re-routing beyond 3 hours, and (c) hotel and transport for night delays. TarmacDue therefore shows no cash compensation for a domestic delay.
- **Re-routing departure time.** For international cancellations TarmacDue asks how much earlier the offered flight would leave, as well as its arrival. If either is left blank, the compensation is shown as uncertain.
- **Not modelled:** denied boarding, downgrading (19.11), lost or damaged bags beyond the first-needs payment (those follow the Civil Aviation Act, 19.18.2.1(b)), hotel rules for night delays (mentioned, not priced), and taxes or fees that may not be refundable.
- **Delay thresholds:** "after two hours" is read as 2 h 00 min or more; "beyond three hours" as strictly over.
- **NCAA contact** in the step 2 letter (Director General, attention the Director, Consumer Protection; cpd@ncaa.gov.ng; copies, never originals) is taken from the complaint guideline on ncaa.gov.ng. Check it is still current before you send.
- Rounding: percentages round half up to the nearest kobo or cent.

## License

MIT © 2026 Toyyib Olamilekan
