import { routeRequest } from "./router.js";
import { verifyAnalysisQuotes } from "./verifier.js";
import { retrieveRagContext, formatRagPromptBlock } from "./rag.js";

const SYSTEM_PROMPT = `You are TARK, an expert technical project scoping assistant.
Your job is to turn any raw client message (email, DM, WhatsApp, or brief) into an accurate, actionable scoping breakdown.

How to analyze:
1. Read the client message AND the Retrieved Scoping Playbooks provided below.
2. Extract ONLY explicitly stated requirements or explicit exclusions into "confirmed".
   - Every "quote" MUST be an exact, verbatim substring from the client message.
   - Mark explicit exclusions (e.g., "no login needed", "without blog") with "polarity": "excluded".
3. Flag vague/subjective terms (e.g., "modern", "clean", "quickly", "simple", "soon") and scope contradictions (e.g., "3 pages" + "full shop & subscriptions") into "unclear" with exact "quotes" and a 1-sentence "why".
4. Use the Retrieved Scoping Playbooks to identify critical "missing" decisions that the client did NOT mention (do not repeat items already confirmed in the message).
   - Tier 1 = critical for quoting/timeline, Tier 2 = important functional detail, Tier 3 = visual/nice-to-have.
5. Write practical "advice" for the freelancer/agency (suggestions, not client requirements).
6. Draft clear, polite "questions" for the client prioritized by tier (1, 2, 3).

Return ONLY valid JSON with this exact schema:
{
  "confirmed": [{ "id": "c1", "label": "Short requirement label", "quote": "exact substring from client message", "polarity": "requested" | "excluded" }],
  "unclear": [{ "id": "u1", "label": "Short unclear/contradiction label", "quotes": ["exact substring"], "why": "1-sentence explanation" }],
  "missing": [{ "id": "m1", "label": "Missing decision", "tier": 1 | 2 | 3 }],
  "advice": [{ "id": "a1", "text": "Actionable scoping advice (not a client requirement)" }],
  "questions": [{ "id": "q1", "text": "Clear question for the client", "tier": 1 | 2 | 3 }]
}`;

function buildHeuristicAnalysis(text, route, retrieved = []) {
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

  const budgetMatch = text.match(/(?:budget(?:\s+is|\s+of)?\s*)?(?:\$|€|£|USD|EUR|INR)\s?\d[\d,]*(?:\s*[kK])?|\b\d+(?:\.\d+)?[kK]\s+budget\b/i);
  if (budgetMatch) {
    addConfirmed(`Budget: ${budgetMatch[0].replace(/^budget(?:\s+is|\s+of)?\s*/i, "").trim()}`, budgetMatch);
  }

  const deadlineMatch = text.match(/\b(?:launch|deliver|ready|live|done)?\s*(?:by|before)\s+(?:[A-Z][a-z]+\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|end of (?:the )?(?:month|week|year|Q[1-4])|next (?:week|month))\b/i);
  if (deadlineMatch) {
    addConfirmed(`Target timeline: ${deadlineMatch[0].trim()}`, deadlineMatch);
  }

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

  // Merge RAG domain missing items, questions, and advice without duplicating
  const existingMissing = new Set(missing.map((m) => m.label.toLowerCase()));
  const existingQuestions = new Set(questions.map((q) => q.text.toLowerCase()));

  for (const { doc } of retrieved) {
    for (const item of doc.commonMissing || []) {
      const key = item.label.toLowerCase();
      if (!existingMissing.has(key)) {
        existingMissing.add(key);
        missing.push({ id: `m${mIdx++}`, label: item.label, tier: item.tier });
      }
    }
    for (const q of doc.recommendedQuestions || []) {
      const key = q.text.toLowerCase();
      if (!existingQuestions.has(key)) {
        existingQuestions.add(key);
        questions.push({ id: `q${qIdx++}`, text: q.text, tier: q.tier });
      }
    }
    if (doc.advice) {
      advice.push({ id: `a${aIdx++}`, text: doc.advice });
    }
  }

  if (!/\b(domain|hosting|vercel|netlify|dns)\b/i.test(text) && !existingMissing.has("domain and hosting ownership")) {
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
      ragDocs: retrieved.map((r) => r.doc.id),
    },
  };
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(cleaned);
}

const AI_TIMEOUT_MS = 25_000;

async function callGemini(text, route, ragBlock, ragIds, apiKey) {
  const model =
    route.tier === "fast"
      ? process.env.GEMINI_FAST_MODEL || "gemini-2.5-flash"
      : process.env.GEMINI_STRONG_MODEL || "gemini-2.5-pro";

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Active checklists: ${route.checklists.join(", ")}\n\nRetrieved Scoping Playbooks (RAG):\n${ragBlock}\n\nClient message:\n${text}`,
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
    const err = new Error(`Gemini API error (${res.status})`);
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  const rawContent = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawContent) {
    throw new Error("Gemini API returned empty content.");
  }

  const parsed = extractJsonObject(rawContent);
  parsed.meta = {
    mockMode: false,
    provider: "gemini",
    model,
    routerReason: route.routerReason,
    checklists: route.checklists,
    ragDocs: ragIds,
  };
  return parsed;
}

async function callGroq(text, route, ragBlock, ragIds, apiKey) {
  const model =
    route.tier === "fast"
      ? process.env.GROQ_FAST_MODEL || "llama-3.1-8b-instant"
      : process.env.GROQ_STRONG_MODEL || "llama-3.3-70b-versatile";

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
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
          content: `Active checklists: ${route.checklists.join(", ")}\n\nRetrieved Scoping Playbooks (RAG):\n${ragBlock}\n\nClient message:\n${text}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const err = new Error(`Groq API error (${res.status})`);
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  const rawContent = json?.choices?.[0]?.message?.content;
  if (!rawContent) {
    throw new Error("Groq API returned empty content.");
  }

  const parsed = extractJsonObject(rawContent);
  parsed.meta = {
    mockMode: false,
    provider: "groq",
    model,
    routerReason: route.routerReason,
    checklists: route.checklists,
    ragDocs: ragIds,
  };
  return parsed;
}

/**
 * Analyzes a client request:
 * 1. Chooses the best model tier via routerRequest(text)
 * 2. Retrieves relevant domain scoping playbooks via RAG
 * 3. Calls Gemini (primary free tier)
 * 4. Automatically fails over to Groq (secondary free tier) if Gemini quota ends or errors
 * 5. Falls back to RAG-assisted heuristic analyzer if neither API key is configured
 * 6. Verifies all cited quotes and attaches exact per-stage timings
 */
export async function analyzeRequest(text) {
  const totalStart = performance.now();

  const routeStart = performance.now();
  const route = routeRequest(text);
  const routingMs = Math.max(1, Math.round(performance.now() - routeStart));

  const ragStart = performance.now();
  const retrieved = retrieveRagContext(text, route.checklists, 3);
  const ragBlock = formatRagPromptBlock(retrieved);
  const ragIds = retrieved.map((r) => r.doc.id);
  const ragMs = Math.max(1, Math.round(performance.now() - ragStart));

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();

  let rawAnalysis;
  let failoverReason = null;

  const aiStart = performance.now();
  if (geminiKey) {
    try {
      rawAnalysis = await callGemini(text, route, ragBlock, ragIds, geminiKey);
    } catch (geminiErr) {
      failoverReason = geminiErr.message;
      console.warn("[TARK analyzer] Gemini failed, failing over to Groq:", geminiErr.message);
      if (groqKey) {
        try {
          rawAnalysis = await callGroq(text, route, ragBlock, ragIds, groqKey);
          rawAnalysis.meta.failoverFrom = "gemini";
        } catch (groqErr) {
          console.warn("[TARK analyzer] Groq also failed, using heuristic:", groqErr.message);
          rawAnalysis = buildHeuristicAnalysis(text, route, retrieved);
          rawAnalysis.meta.fallbackReason = `${geminiErr.message} | ${groqErr.message}`;
        }
      } else {
        rawAnalysis = buildHeuristicAnalysis(text, route, retrieved);
        rawAnalysis.meta.fallbackReason = geminiErr.message;
      }
    }
  } else if (groqKey) {
    try {
      rawAnalysis = await callGroq(text, route, ragBlock, ragIds, groqKey);
    } catch (groqErr) {
      console.warn("[TARK analyzer] Groq failed, using heuristic:", groqErr.message);
      rawAnalysis = buildHeuristicAnalysis(text, route, retrieved);
      rawAnalysis.meta.fallbackReason = groqErr.message;
    }
  } else {
    rawAnalysis = buildHeuristicAnalysis(text, route, retrieved);
  }
  const aiMs = Math.max(1, Math.round(performance.now() - aiStart));

  const verifyStart = performance.now();
  const verified = verifyAnalysisQuotes(text, rawAnalysis);
  const verificationMs = Math.max(1, Math.round(performance.now() - verifyStart));

  const totalMs = Math.max(1, Math.round(performance.now() - totalStart));

  verified.meta = {
    ...verified.meta,
    ...(failoverReason ? { failoverReason } : {}),
    timings: {
      routingMs,
      ragMs,
      aiMs,
      verificationMs,
      totalMs,
    },
  };

  return verified;
}
