# TarmacDue: write-up

**Track:** Fintech & payments · **Builder:** Toyyib Olamilekan · **Built:** 20 December 2026, during Zura Hack: Beta Edition

## The problem

When a Nigerian flight is cancelled or badly delayed, passengers get an SMS that says "rebooked" and "we regret any inconvenience". Few know that the Nigeria Civil Aviation Regulations 2023, Part 19, give them a refund, 25% compensation on a domestic cancellation (30% international), care while they wait, and ₦10,000 when their bag doesn't arrive. Fewer know how to ask.

## What TarmacDue does

1. Asks the cause first, because that decides whether the airline can refuse compensation.
2. Takes the fare and what happened (cancellation notice, delay length, or a missing bag).
3. Shows a boarding-pass claim card: the estimated eligible claim, the sum written out, the Part 19 section on every line, the refund deadline and the free care owed.
4. Writes two letters: a claim to the airline with the response date you ask for, and a complaint to the NCAA that stays a draft until you confirm you contacted the airline.

One click on **Fire it for me** shows the sample: Lagos to Abuja, ₦105,500, cancelled two hours before departure for "operational reasons" → **Estimated eligible claim ₦131,875**.

## How it's built

Next.js (App Router), TypeScript and Tailwind CSS. The rules engine is a pure TypeScript function over integer kobo, with 160 vitest tests on every threshold in the regulation. No backend, no accounts, no API keys; nothing the passenger types leaves the browser.

## What was hard

The regulation's text. Section numbers and thresholds come from the NCAA's published Part 19. Some of it is odd: the published PDF lists international-delay rules in its contents but doesn't print them. Rather than guess, TarmacDue covers delays within Nigeria and says why in the README. Domestic delays get care, and a refund if you choose not to travel, but no cash compensation.

## Credits

- Rules: Nigerian Civil Aviation Authority, NCAR 2023 Part 19 (Consumer Protection); NCAA statement on delayed-bag first-needs payments, 25 October 2024.
- Framework: Next.js, React, Tailwind CSS, Vitest (all MIT).
- AI tools: built with AI coding assistants (Claude, and Grok for review); every rule was checked against the regulation's text.
