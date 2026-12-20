# TarmacDue for judges

**One click:** press **Fire it for me**. **One check:** then change the fare or the cause yourself.

## Impact (25%)

- Nigerian passengers routinely get a "rebooked, sorry" SMS and nothing else, though Part 19 gives a refund, **25% compensation** on domestic and **30%** on international cancellations, care during delays, and **₦10,000 / $170** for a delayed bag.
- The festive season is peak travel and peak cancellations; the sample (Lagos to Abuja, ₦105,500) turns into **₦131,875**.
- It closes the loop most people never start: the airline letter asks for a response within 14 days, and the NCAA complaint is drafted for after you have contacted the airline (19.22.1.1, 19.24).
- No other Zura Hack entry we found covers flights.

## Execution (25%)

- Rules engine is a pure function with **196 vitest tests** on every threshold: 23 h 59 min vs 24 h, 2 h / 3 h / 3 h 01 domestic delays, and no automatic cash compensation calculated for long domestic delays (with the NCAA version discrepancy noted), 7 days and the 3-to-7-day re-routing cases, 50% re-routing cut, extraordinary-cause override, domestic vs international, dollar fares, delayed bag and bag-fee refund, bad, zero and negative input.
- All money is integer kobo or cents. No floats touch a naira.
- `npm test`, `tsc --noEmit` and `next build` pass with no errors. Static page, no keys, no backend.
- Every line on the card cites the Part 19 section from the NCAA's own text (see README table).

## Design (25%)

- The first screen is the before and after: the airline's SMS ("rebooked") flips into a boarding-pass claim card ("Estimated eligible claim ₦131,875").
- The card shows the total, the sum written out (`= ₦105,500 fare + ₦26,375 comp.`), each line with its section, the refund deadline with a real date, free care owed, and the cause rule.
- Three cause buttons sit right under the card: tap *Weather or security* and the 25% strikes through while the refund stays.
- Compensation the airline can refuse with proof is shown struck through, not hidden, so the passenger sees the stakes.
- Responsive: one column on phones, card beside the inputs on desktop. Big inputs. Print gives the card (colours kept) plus both letters.

## Pitch (25%)

- 2-minute video shot list: `VIDEO.md`.
- Line: *"The airline said rebook. Part 19 says ₦131,875."*
- Honest limits are in the README, including why international delays are left out (the regulation's own text is odd there).
