import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TarmacDue, { ClaimCard } from "@/components/TarmacDue";
import { computeClaim, type ClaimInput } from "@/lib/rules";
import { SAMPLE_DETAILS, SAMPLE_INPUT } from "@/lib/sample";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const card = (over: Partial<ClaimInput>) =>
  text(renderToStaticMarkup(createElement(ClaimCard, { result: computeClaim({ ...SAMPLE_INPUT, ...over }), details: SAMPLE_DETAILS, today: "2026-12-20", isSample: false })));

describe("page renders", () => {
  it("shows the hero, the Fire it for me button and the sample card", () => {
    const t = text(renderToStaticMarkup(createElement(TarmacDue)));
    expect(t).toContain("Fire it for me");
    expect(t).toContain("Estimated eligible claim");
    expect(t).toContain("Based on your answers and NCAR 2023 Part 19. Subject to eligibility and supporting evidence.");
    expect(t).not.toContain("Airline owes you");
    expect(t).toContain("₦131,875");
    expect(t).toContain("= ₦105,500 fare + ₦26,375 comp.");
    expect(t).toContain("Step 1 · Airline");
  });
});

describe("claim card renders every case", () => {
  it("sample: total, sum, sections, deadline date", () => {
    const t = card({});
    expect(t).toContain("LOS");
    expect(t).toContain("ABV");
    expect(t).toContain("NCAR 2023 Part 19 · 19.7.1.1(c), 19.8.1.1(a)");
    expect(t).toContain("Response date in your letter: 3 January 2027");
  });
  it("extraordinary: compensation shown as refusable, total is the refund", () => {
    const t = card({ cause: "extraordinary" });
    expect(t).toContain("airline can refuse only with proof");
    expect(t).toMatch(/Estimated eligible claim ₦105,500 =/);
  });
  it("short delay: ₦0 cash, explains why", () => {
    const t = card({ disruption: "delay", delayMinutes: 90 });
    expect(t).toContain("Estimated eligible claim ₦0");
    expect(t).toContain("Under 2 hours");
  });
  it("international bag with a naira fee: two currencies", () => {
    const t = card({ disruption: "bag", scope: "international", fare: "", bagLateMinutes: 48 * 60, bagFee: "20000" });
    expect(t).toContain("$170 + ₦20,000");
    expect(t).toContain("First-needs payment, delayed bag");
  });
  it("bad input: lists the errors instead of a card", () => {
    const t = card({ fare: "-5" });
    expect(t).toContain("Check your inputs");
    expect(t).toContain("Fare can't be negative.");
  });
});
