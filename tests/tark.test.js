import test from "node:test";
import assert from "node:assert/strict";
import { verifyAnalysisQuotes } from "../server/verifier.js";
import { routeRequest } from "../server/router.js";
import { analyzeRequest } from "../server/analyzer.js";

test("Quote Verifier drops invented or paraphrased quotes before Confirmed/Unclear", () => {
  const original = "Hi! We need a menu page and contact form for our bakery.";
  const raw = {
    confirmed: [
      { id: "c1", label: "Menu page", quote: "menu page", polarity: "requested" },
      { id: "c2", label: "Invented SEO", quote: "full SEO optimization", polarity: "requested" },
      { id: "c3", label: "Altered quote", quote: "menu pages", polarity: "requested" },
    ],
    unclear: [
      { id: "u1", label: "Invented unclear", quotes: ["ASAP launch"], why: "Not in text" },
    ],
    missing: [],
    advice: [],
    questions: [],
  };

  const verified = verifyAnalysisQuotes(original, raw);
  assert.equal(verified.confirmed.length, 1);
  assert.equal(verified.confirmed[0].quote, "menu page");
  assert.equal(verified.unclear.length, 0);
});

test("Adversarial Fixture 1: Negation ('No login needed') is marked excluded, not requested", async () => {
  const msg = "We need a portfolio site with 5 case studies. No login needed. Budget is $3,500.";
  const result = await analyzeRequest(msg);
  const loginItem = result.confirmed.find((c) => /login/i.test(c.label));
  assert.ok(loginItem, "Expected login item to be extracted");
  assert.equal(loginItem.polarity, "excluded");
});

test("Adversarial Fixture 2: Contradictory constraints ('3 pages' + 'add a blog and shop') surface as Unclear", async () => {
  const msg = "We want a simple 3 pages website for our coffee roastery, but also add a blog and shop with Stripe checkout.";
  const result = await analyzeRequest(msg);
  const contradiction = result.unclear.find((u) => /contradiction/i.test(u.label));
  assert.ok(contradiction, "Expected scope contradiction in unclear list");
  assert.ok(contradiction.quotes.length >= 2);
});

test("Adversarial Fixture 3: Ultra-short vague message ('Build a modern website quickly') flags vague terms & missing details", async () => {
  const msg = "Build a modern website quickly.";
  const route = routeRequest(msg);
  assert.equal(route.tier, "fast");

  const result = await analyzeRequest(msg);
  assert.ok(result.unclear.some((u) => /modern/i.test(u.label)));
  assert.ok(result.unclear.some((u) => /quickly/i.test(u.label)));
  assert.ok(result.missing.some((m) => /budget/i.test(m.label)));
  assert.ok(result.missing.some((m) => /launch date|deadline/i.test(m.label)));
});
