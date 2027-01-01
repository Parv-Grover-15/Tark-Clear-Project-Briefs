import test from "node:test";
import assert from "node:assert/strict";
import { verifyAnalysisQuotes } from "../server/verifier.js";
import { routeRequest } from "../server/router.js";
import { retrieveRagContext } from "../server/rag.js";
import { analyzeRequest } from "../server/analyzer.js";
import { handleFollowUpChat } from "../server/chat.js";
import { createAppServer } from "../server/index.js";

// Keep unit/integration tests offline without calling external AI APIs or consuming tokens
delete process.env.GEMINI_API_KEY;
delete process.env.GROQ_API_KEY;

test("1. Quote Verifier drops invented or paraphrased quotes before Confirmed/Unclear", () => {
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

test("2. Adversarial Fixture: Negation ('No login needed') is marked excluded, not requested", async () => {
  const msg = "We need a portfolio site with 5 case studies. No login needed. Budget is $3,500.";
  const result = await analyzeRequest(msg);
  const loginItem = result.confirmed.find((c) => /login/i.test(c.label));
  assert.ok(loginItem, "Expected login item to be extracted");
  assert.equal(loginItem.polarity, "excluded");
});

test("3. Adversarial Fixture: Contradictory constraints ('3 pages' + 'add a blog and shop') surface as Unclear", async () => {
  const msg = "We want a simple 3 pages website for our coffee roastery, but also add a blog and shop with Stripe checkout.";
  const result = await analyzeRequest(msg);
  const contradiction = result.unclear.find((u) => /contradiction/i.test(u.label));
  assert.ok(contradiction, "Expected scope contradiction in unclear list");
  assert.ok(contradiction.quotes.length >= 2);
});

test("4. Adversarial Fixture: Ultra-short vague message ('Build a modern website quickly') flags vague terms & missing details", async () => {
  const msg = "Build a modern website quickly.";
  const route = routeRequest(msg);
  assert.equal(route.tier, "fast");

  const result = await analyzeRequest(msg);
  assert.ok(result.unclear.some((u) => /modern/i.test(u.label)));
  assert.ok(result.unclear.some((u) => /quickly/i.test(u.label)));
  assert.ok(result.missing.some((m) => /budget/i.test(m.label)));
  assert.ok(result.missing.some((m) => /launch date|deadline/i.test(m.label)));
});

test("5. RAG Retriever selects domain-accurate playbooks for mobile & booking requests", () => {
  const mobileDocs = retrieveRagContext("Build an iOS and Android mobile app with push notifications", [], 2);
  assert.equal(mobileDocs[0].doc.id, "mobile-app");

  const bookingDocs = retrieveRagContext("Need a salon appointment booking calendar with reminders", ["booking"], 2);
  assert.equal(bookingDocs[0].doc.id, "booking");
});

test("6. Follow-up Chat answers 'why unclear?' grounded in the analyzed brief", async () => {
  const text = "Build a modern website quickly.";
  const analysis = await analyzeRequest(text);
  const chatRes = await handleFollowUpChat({
    question: "Why were those terms marked unclear?",
    sessionContext: { text, analysis },
    messages: [],
  });
  assert.ok(chatRes.reply.toLowerCase().includes("unclear"));
  assert.ok(chatRes.reply.toLowerCase().includes("modern"));
});

test("7. HTTP API integration: /api/health, /api/analyze, and /api/chat return 200 with valid payloads", async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    const analyzeRes = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Need a bakery website with menu page and contact form." }),
    });
    assert.equal(analyzeRes.status, 200);
    const analysis = await analyzeRes.json();
    assert.ok(analysis.meta.timings.totalMs >= 1);

    const chatRes = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "What is missing?",
        sessionContext: { text: "Need a bakery website.", analysis },
        messages: [],
      }),
    });
    assert.equal(chatRes.status, 200);
    const chat = await chatRes.json();
    assert.ok(chat.reply.length > 10);
  } finally {
    server.close();
  }
});

test("8. Security & validation: rejects empty/oversized input (400) and blocks server source access (403)", async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const emptyRes = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "   " }),
    });
    assert.equal(emptyRes.status, 400);

    const tooLongRes = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "x".repeat(4001) }),
    });
    assert.equal(tooLongRes.status, 400);

    const blockedRes = await fetch(`${base}/server/index.js`);
    assert.equal(blockedRes.status, 403);
  } finally {
    server.close();
  }
});

test("9. Per-user rate limiter returns 429 after limit while allowing other users (when trustProxy=true)", async () => {
  const server = createAppServer({
    rateLimitWindowMs: 60_000,
    maxAnalyzePerWindow: 2,
    maxChatPerWindow: 2,
    trustProxy: true,
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const reqInit = (ip) => ({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": ip,
      },
      body: JSON.stringify({ text: "Need a bakery website with menu page." }),
    });

    const r1 = await fetch(`${base}/api/analyze`, reqInit("203.0.113.10"));
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("x-ratelimit-remaining"), "1");

    const r2 = await fetch(`${base}/api/analyze`, reqInit("203.0.113.10"));
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get("x-ratelimit-remaining"), "0");

    const r3 = await fetch(`${base}/api/analyze`, reqInit("203.0.113.10"));
    assert.equal(r3.status, 429);
    assert.ok(r3.headers.get("retry-after"));

    // A different user IP is unaffected
    const otherUser = await fetch(`${base}/api/analyze`, reqInit("203.0.113.99"));
    assert.equal(otherUser.status, 200);
    assert.equal(otherUser.headers.get("x-ratelimit-remaining"), "1");
  } finally {
    server.close();
  }
});

test("10. Hardened static allowlist, security headers, and X-Forwarded-For spoof protection", async () => {
  const server = createAppServer({
    rateLimitWindowMs: 60_000,
    maxAnalyzePerWindow: 1,
    trustProxy: false,
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Sensitive paths are blocked
    assert.equal((await fetch(`${base}/.git/config`)).status, 403);
    assert.equal((await fetch(`${base}/.env`)).status, 403);
    assert.equal((await fetch(`${base}/tests/tark.test.js`)).status, 403);
    assert.equal((await fetch(`${base}/package.json`)).status, 404);

    // Security headers on index.html
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(htmlRes.headers.get("x-frame-options"), "DENY");
    assert.ok(htmlRes.headers.get("content-security-policy"));

    // Spoofing X-Forwarded-For cannot bypass rate limit when trustProxy=false
    const first = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "1.1.1.1" },
      body: JSON.stringify({ text: "Need a bakery website." }),
    });
    assert.equal(first.status, 200);

    const spoofed = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "2.2.2.2" },
      body: JSON.stringify({ text: "Need a bakery website." }),
    });
    assert.equal(spoofed.status, 429);
  } finally {
    server.close();
  }
});

test("11. RAG metadata and advice are populated in analyzeRequest", async () => {
  const result = await analyzeRequest(
    "We need an e-commerce store with Stripe checkout and subscriptions."
  );
  assert.ok(Array.isArray(result.advice) && result.advice.length > 0);
  assert.ok(Array.isArray(result.meta.ragDocs) && result.meta.ragDocs.includes("e-commerce"));
});

test("12. Quote Verifier validates conflicts and drops unverified conflict quotes", () => {
  const original = "We need a 3-page site, plus add a blog and online shop.";
  const verified = verifyAnalysisQuotes(original, {
    confirmed: [],
    conflicts: [
      {
        id: "x1",
        label: "3-page site vs blog/shop",
        quotes: ["3-page site", "blog and online shop"],
        why: "A 3-page scope conflicts with adding a full blog and shop.",
      },
      {
        id: "x2",
        label: "Fake conflict",
        quotes: ["nonexistent quote"],
        why: "Should be dropped.",
      },
    ],
    unclear: [],
    missing: [],
    advice: [],
    questions: [],
  });

  assert.equal(verified.conflicts.length, 1);
  assert.equal(verified.conflicts[0].id, "x1");
  assert.deepEqual(verified.conflicts[0].quotes, ["3-page site", "blog and online shop"]);
});
