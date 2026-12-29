import { routeRequest } from "./router.js";
import { verifyAnalysisQuotes } from "./verifier.js";

const SYSTEM_PROMPT = `You are TARK, an expert technical project scoping assistant.
Given a raw client message, extract a structured JSON object with these exact keys:
{
  "confirmed": [{ "id": "c1", "label": "Short requirement label", "quote": "exact substring from client message", "polarity": "requested" | "excluded" }],
  "unclear": [{ "id": "u1", "label": "Short unclear/contradiction label", "quotes": ["exact substring"], "why": "1-sentence explanation" }],
  "missing": [{ "id": "m1", "label": "Missing decision", "tier": 1 | 2 | 3 }],
  "advice": [{ "id": "a1", "text": "Actionable scoping advice (not a client requirement)" }],
  "questions": [{ "id": "q1", "text": "Clear question for the client", "tier": 1 | 2 | 3 }]
}
Rules:
- Every "quote" and every entry in "quotes" MUST be an exact, verbatim substring from the client message.
- Mark explicit exclusions (e.g. "no login needed") with polarity "excluded".
- Tier 1 = critical for quoting/timeline, Tier 2 = important functional detail, Tier 3 = visual/nice-to-have.
- Return ONLY valid JSON.`;

function buildHeuristicAnalysis(text, route) {
  const confirmed = [];
  const unclear = [];
  const missing = [];
  const advice = [];
  const questions = [];

  let cIdx = 1;
  let uIdx = 1;
  let mIdx = 1;
  let aIdx = 1;
  let qIdx = 1;

  const seenQuotes = new Set();
  const addConfirmed = (label, match, polarity = "requested") => {
    if (!match) return;
    const quote = match[0].trim();
    const key = quote.toLowerCase();
    if (!quote || seenQuotes.has(key)) return;
    seenQuotes.add(key);
    confirmed.push({ id: `c${cIdx++}`, label, quote, polarity });
  };

  // 1. Exclusions ("no login needed", "without blog", etc.)
  const exclusionPatterns = [
    { re: /\bno\s+(?:user\s+)?(?:login|accounts?|auth(?:entication)?)(?:\s+(?:needed|required))?\b/i, label: "User login / accounts" },
    { re: /\bno\s+e-?commerce(?:\s+(?:needed|required))?\b/i, label: "E-commerce / online store" },
    { re: /\bno\s+blog(?:\s+(?:needed|required))?\b/i, label: "Blog section" },
    { re: /\bwithout\s+(?:a\s+)?cms\b/i, label: "CMS integration" },
  ];
  for (const { re, label } of exclusionPatterns) {
    const m = text.match(re);
    if (m) addConfirmed(label, m, "excluded");
  }

  // 2. Budgets & deadlines
  const budgetMatch = text.match(/(?:budget(?:\s+is|\s+of)?\s*)?(?:\$|€|£|USD|EUR|INR)\s?\d[\d,]*(?:\s*[kK])?|\b\d+(?:\.\d+)?[kK]\s+budget\b/i);
  if (budgetMatch) {
    addConfirmed(`Budget: ${budgetMatch[0].replace(/^budget(?:\s+is|\s+of)?\s*/i, "").trim()}`, budgetMatch);
  }

  const deadlineMatch = text.match(/\b(?:launch|deliver|ready|live|done)?\s*(?:by|before)\s+(?:[A-Z][a-z]+\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|end of (?:the )?(?:month|week|year|Q[1-4])|next (?:week|month))\b/i);
  if (deadlineMatch) {
    addConfirmed(`Target timeline: ${deadlineMatch[0].trim()}`, deadlineMatch);
  }

  // 3. Concrete deliverables / features
  const featurePatterns = [
    { re: /\b(?:website|site)\s+for\s+(?:our|my|a)\s+[a-z0-9\s-]{2,30}/i, labelFn: (m) => `${m[0].replace(/^(?:website|site)\s+for\s+(?:our|my|a)\s+/i, "").trim()} website` },
    { re: /\b\d+\s+case\s+studies\b/i, labelFn: (m) => m[0].trim() },
    { re: /\bmenu\s+page\b/i, labelFn: () => "Menu page" },
    { re: /\bcontact\s+form\b/i, labelFn: () => "Contact form" },
    { re: /\bstripe\s+checkout\b/i, labelFn: () => "Stripe checkout" },
    { re: /\bsubscriptions?\b/i, labelFn: () => "Subscriptions" },
    { re: /\bcustomer\s+accounts?\b/i, labelFn: () => "Customer accounts" },
    { re: /\bbooking\s+(?:system|form|calendar)\b/i, labelFn: () => "Booking system" },
    { re: /\badmin\s+(?:panel|dashboard)\b/i, labelFn: () => "Admin dashboard" },
    { re: /\bmobile\s+app\b/i, labelFn: () => "Mobile app" },
    { re: /\blanding\s+page\b/i, labelFn: () => "Landing page" },
  ];

  for (const { re, labelFn } of featurePatterns) {
    const m = text.match(re);
    if (m) {
      const label = labelFn(m);
      addConfirmed(label.charAt(0).toUpperCase() + label.slice(1), m, "requested");
    }
  }

  // Fallback confirmed item if nothing specific matched
  if (confirmed.length === 0) {
    const firstClause = text.split(/[.!?\r\n]+/)[0]?.trim().slice(0, 60);
    if (firstClause) {
      confirmed.push({
        id: `c${cIdx++}`,
        label: "Core project request",
        quote: firstClause,
        polarity: "requested",
      });
    }
  }

  // 4. Scope contradictions (small page count vs complex features)
  const smallScopeMatch = text.match(/\b(?:1|2|3|one|two|three)[-\s]?pages?\b/i);
  const heavyScopeMatch = text.match(/\b(?:add\s+a\s+)?(?:blog|shop|store|e-?commerce|subscriptions?|dashboard|portal)\b/i);
  if (smallScopeMatch && heavyScopeMatch && smallScopeMatch[0].toLowerCase() !== heavyScopeMatch[0].toLowerCase()) {
    unclear.push({
      id: `u${uIdx++}`,
      label: `Scope contradiction (${smallScopeMatch[0].trim()} vs ${heavyScopeMatch[0].trim()})`,
      quotes: [smallScopeMatch[0].trim(), heavyScopeMatch[0].trim()],
      why: `Adding ${heavyScopeMatch[0].trim()} goes beyond a ${smallScopeMatch[0].trim()} scope and affects effort.`,
    });
  }

  // 5. Vague / subjective terms
  const vagueCatalog = [
    { word: "modern", why: "Subjective aesthetic term; could mean minimal, bold, editorial, or classic." },
    { word: "clean", why: "Subjective visual direction; needs 2–3 reference sites." },
    { word: "simple", why: "Unclear whether 'simple' refers to visual design, page count, or functionality." },
    { word: "quickly", why: "No concrete launch date or milestone deadline specified." },
    { word: "soon", why: "No concrete target date or urgency window specified." },
    { word: "asap", why: "Urgency is clear, but an exact target date is still missing." },
    { word: "fast", why: "Could mean delivery speed or site performance." },
    { word: "nice", why: "Subjective quality term; needs visual references." },
    { word: "user-friendly", why: "Broad UX goal without specific workflows or accessibility targets." },
    { word: "cheap", why: "No concrete budget ceiling specified." },
  ];

  for (const item of vagueCatalog) {
    const m = text.match(new RegExp(`\\b${item.word}\\b`, "i"));
    if (m) {
      unclear.push({
        id: `u${uIdx++}`,
        label: `Vague term ('${m[0]}')`,
        quotes: [m[0]],
        why: item.why,
      });
    }
  }

  // 6. Missing items based on what was NOT specified
  if (!budgetMatch) {
    missing.push({ id: `m${mIdx++}`, label: "Budget range", tier: 1 });
    questions.push({ id: `q${qIdx++}`, text: "What budget range are you working with for this project?", tier: 1 });
  }
  if (!deadlineMatch) {
    missing.push({ id: `m${mIdx++}`, label: "Exact target launch date", tier: 1 });
    questions.push({ id: `q${qIdx++}`, text: "What is your target launch date?", tier: 1 });
  }

  missing.push({ id: `m${mIdx++}`, label: "Copy, photography, and brand assets readiness", tier: 1 });
  questions.push({ id: `q${qIdx++}`, text: "Do you already have final copy, logo, and imagery ready?", tier: 1 });

  if (route.checklists.includes("e-commerce")) {
    missing.push({ id: `m${mIdx++}`, label: "Product catalog size, shipping zones, and tax rules", tier: 2 });
    questions.push({ id: `q${qIdx++}`, text: "How many products/variants will you sell, and what are your shipping & tax requirements?", tier: 2 });
    advice.push({ id: `a${aIdx++}`, text: "Consider a phased launch: core marketing pages first, then e-commerce checkout in Phase 2." });
  }

  if (route.checklists.includes("portfolio")) {
    missing.push({ id: `m${mIdx++}`, label: "CMS requirement for adding future projects", tier: 2 });
    questions.push({ id: `q${qIdx++}`, text: "Do you need a CMS to publish new projects yourself after launch?", tier: 2 });
  }

  if (!/\b(domain|hosting|vercel|netlify|dns)\b/i.test(text)) {
    missing.push({ id: `m${mIdx++}`, label: "Domain and hosting ownership", tier: 2 });
  }

  missing.push({ id: `m${mIdx++}`, label: "Visual style references (2–3 example sites)", tier: 3 });
  questions.push({ id: `q${qIdx++}`, text: "Can you share 2–3 websites whose look and feel you like?", tier: 3 });

  if (advice.length === 0) {
    advice.push({
      id: `a${aIdx++}`,
      text: "Lock down Tier 1 items (budget, launch date, and content readiness) before sending a fixed-price quote.",
    });
  }

  return {
    confirmed,
    unclear,
    missing,
    advice,
    questions,
    meta: {
      mockMode: true,
      provider: "heuristic",
      model: route.tier === "fast" ? "tark-fast-heuristic" : "tark-strong-heuristic",
      routerReason: route.routerReason,
      checklists: route.checklists,
    },
  };
}

async function callGemini(text, route, apiKey) {
  const model =
    route.tier === "fast"
      ? process.env.GEMINI_FAST_MODEL || "gemini-2.5-flash"
      : process.env.GEMINI_STRONG_MODEL || "gemini-2.5-pro";

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Active checklists: ${route.checklists.join(", ")}\n\nClient message:\n${text}`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const rawContent = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawContent) {
    throw new Error("Gemini API returned empty content.");
  }

  const parsed = JSON.parse(rawContent);
  parsed.meta = {
    mockMode: false,
    provider: "gemini",
    model,
    routerReason: route.routerReason,
    checklists: route.checklists,
  };
  return parsed;
}

async function callOpenAI(text, route, apiKey) {
  const model =
    route.tier === "fast"
      ? process.env.OPENAI_FAST_MODEL || "gpt-4o-mini"
      : process.env.OPENAI_STRONG_MODEL || "gpt-4o";

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: `Active checklists: ${route.checklists.join(", ")}\n\nClient message:\n${text}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI API error (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const rawContent = json?.choices?.[0]?.message?.content;
  if (!rawContent) {
    throw new Error("OpenAI API returned empty content.");
  }

  const parsed = JSON.parse(rawContent);
  parsed.meta = {
    mockMode: false,
    provider: "openai",
    model,
    routerReason: route.routerReason,
    checklists: route.checklists,
  };
  return parsed;
}

/**
 * Analyzes a client request using the configured AI provider (Gemini/OpenAI)
 * or falls back to the built-in heuristic analyzer, then verifies all quotes.
 */
export async function analyzeRequest(text) {
  const route = routeRequest(text);
  const preferred = (process.env.AI_PROVIDER || "gemini").toLowerCase();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  let rawAnalysis;

  try {
    if (preferred === "openai" && openaiKey) {
      rawAnalysis = await callOpenAI(text, route, openaiKey);
    } else if (geminiKey) {
      rawAnalysis = await callGemini(text, route, geminiKey);
    } else if (openaiKey) {
      rawAnalysis = await callOpenAI(text, route, openaiKey);
    } else {
      rawAnalysis = buildHeuristicAnalysis(text, route);
    }
  } catch (err) {
    console.warn("[TARK analyzer] Falling back to heuristic analyzer:", err.message);
    rawAnalysis = buildHeuristicAnalysis(text, route);
    rawAnalysis.meta.fallbackReason = err.message;
  }

  return verifyAnalysisQuotes(text, rawAnalysis);
}
