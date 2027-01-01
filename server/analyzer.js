import { routeRequest } from "./router.js";
import { verifyAnalysisQuotes } from "./verifier.js";
import { retrieveRagContext, formatRagPromptBlock } from "./rag.js";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const FALLBACK_GEMINI_MODEL = "gemini-2.0-flash";
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

const SYSTEM_PROMPT = `You are BriefReady, an expert project scoping assistant.
Analyze the entire client message and turn it into an accurate, actionable scoping breakdown.

Rules:
1. Extract ALL explicitly stated requirements, constraints, budgets, timelines, existing assets, and explicit exclusions into "confirmed" (even if a budget or timeline is approximate and also flagged in "unclear").
   - Every "quote" MUST be an exact, verbatim substring from the client message.
   - Mark explicit exclusions (e.g., "no login needed", "No online fees for now") with "polarity": "excluded".
2. Flag direct contradictions or incompatible choices in "conflicts", each with exact "quotes" from the message and a 1-sentence "why".
3. Flag vague/subjective terms (including vague scope/platform/action words), ambiguous timelines/budgets, and impossible guarantees in "unclear", each with exact "quotes" and a 1-sentence "why".
4. List "missing" details that the project clearly needs to be scoped/quoted, ONLY if the client has NOT already answered them in the message.
   - Never mark as missing anything already answered (e.g., budget, page count, timeline, assets, exclusions).
   - Never invent features or requirements the client did not raise. No duplicates.
   - Tier 1 = blocker for quoting/timeline, Tier 2 = important functional detail, Tier 3 = nice-to-have.
5. Provide 2-3 concise, practical "advice" items for how the freelancer/agency should scope, phase, or quote this project based on the retrieved domain playbooks.
6. Draft at most 7 "questions" for the client:
   - Strictly ONE single question per item (never combine two questions with "and").
   - Plain language, no jargon, blockers (Tier 1) first, then Tier 2, then Tier 3. No duplicates.

Return ONLY valid JSON with this exact schema:
{
  "confirmed": [{ "id": "c1", "label": "Short requirement label", "quote": "exact substring from client message", "polarity": "requested" | "excluded" }],
  "conflicts": [{ "id": "x1", "label": "Short conflict label", "quotes": ["exact substring"], "why": "1-sentence explanation" }],
  "unclear": [{ "id": "u1", "label": "Short unclear/guarantee label", "quotes": ["exact substring"], "why": "1-sentence explanation" }],
  "missing": [{ "id": "m1", "label": "Missing decision", "tier": 1 | 2 | 3 }],
  "advice": [{ "id": "a1", "text": "1-sentence practical scoping or quoting advice" }],
  "questions": [{ "id": "q1", "text": "Plain-language question asking one thing", "tier": 1 | 2 | 3 }]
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

function describeProviderError(providerName, err) {
  const status = err?.status;
  if (err?.isTimeout) {
    return `${providerName} API request timed out. This is an upstream ${providerName} latency/availability issue, not an application bug.`;
  }
  if (status === 503) {
    return `${providerName} servers are temporarily overloaded (HTTP 503). This is an upstream ${providerName} service issue, not an application bug.`;
  }
  if (status === 429) {
    return `${providerName} API rate limit or quota exceeded (HTTP 429). This is an upstream ${providerName} limit, not an application bug.`;
  }
  if (status === 401 || status === 403) {
    return `${providerName} API key was rejected (HTTP ${status}). Please check the configured ${providerName} API key.`;
  }
  if (status === 404) {
    return `${providerName} model was not found (HTTP 404). This is an upstream ${providerName} model availability issue.`;
  }
  if (status) {
    return `${providerName} API failed (HTTP ${status}). This is an upstream ${providerName} service issue, not an application bug.`;
  }
  return err?.publicMessage || `${providerName} API failed due to an upstream provider error.`;
}

const AI_TIMEOUT_MS = 90_000;

async function callGemini(text, route, ragBlock, ragIds, apiKey, modelOverride = null) {
  const model =
    modelOverride || process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  let res;
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      res = await fetch(url, {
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
                  text: `Retrieved Domain Scoping Playbooks (RAG):\n${ragBlock}\n\nClient message:\n${text}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
          },
        }),
      });
    } catch (fetchErr) {
      const isTimeout = fetchErr?.name === "TimeoutError" || fetchErr?.name === "AbortError";
      const err = new Error(isTimeout ? "Gemini API request timed out." : `Gemini network error: ${fetchErr.message}`);
      err.isProviderError = true;
      err.isTimeout = isTimeout;
      err.publicMessage = isTimeout
        ? "Gemini API request timed out. This is an upstream Gemini latency/availability issue, not an application bug."
        : "Could not reach Google Gemini servers. This is an upstream network/provider issue, not an application bug.";
      throw err;
    }

    if (res.status === 503 && attempt < maxAttempts) {
      console.warn(`[TARK Gemini] HTTP 503 on attempt ${attempt}, retrying once in 2s...`);
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    break;
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error(`[TARK Gemini] HTTP ${res.status} (${model}): ${errText.slice(0, 500)}`);
    const err = new Error(`Gemini API error (${res.status})`);
    err.status = res.status;
    err.isProviderError = true;
    err.publicMessage = `AI request failed (HTTP ${res.status} for model ${model}).`;
    throw err;
  }

  const json = await res.json();
  const usage = json?.usageMetadata || {};
  const promptTokens = Number(usage.promptTokenCount || 0);
  const outputTokens = Number(usage.candidatesTokenCount || 0);
  const totalTokens = Number(usage.totalTokenCount || promptTokens + outputTokens);
  console.log(
    `[TARK Gemini] HTTP ${res.status} | model=${model} | inputTokens=${promptTokens} | outputTokens=${outputTokens} | totalTokens=${totalTokens}`
  );

  const rawContent = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawContent) {
    const err = new Error("Gemini API returned empty content.");
    err.isProviderError = true;
    err.publicMessage = "AI provider returned an empty response.";
    throw err;
  }

  let parsed;
  try {
    parsed = extractJsonObject(rawContent);
  } catch {
    const err = new Error("Gemini API returned invalid JSON.");
    err.isProviderError = true;
    err.publicMessage = "AI provider returned invalid JSON.";
    throw err;
  }

  parsed.meta = {
    mockMode: false,
    provider: "gemini",
    model,
    tier: route.tier,
    routerReason: route.routerReason,
    checklists: route.checklists,
    ragDocs: ragIds,
    tokens: {
      input: promptTokens,
      output: outputTokens,
      total: totalTokens,
    },
  };
  return parsed;
}

async function callGroq(text, route, ragBlock, ragIds, apiKey) {
  const model = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: `Retrieved Domain Scoping Playbooks (RAG):\n${ragBlock}\n\nClient message:\n${text}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const err = new Error(`Groq API error (${res.status})`);
    err.status = res.status;
    err.isProviderError = true;
    err.publicMessage = `AI request failed (HTTP ${res.status} for model ${model}).`;
    throw err;
  }

  const json = await res.json();
  const usage = json?.usage || {};
  const promptTokens = Number(usage.prompt_tokens || 0);
  const outputTokens = Number(usage.completion_tokens || 0);
  const totalTokens = Number(usage.total_tokens || promptTokens + outputTokens);
  console.log(
    `[TARK Groq] HTTP ${res.status} | model=${model} | inputTokens=${promptTokens} | outputTokens=${outputTokens} | totalTokens=${totalTokens}`
  );

  const rawContent = json?.choices?.[0]?.message?.content;
  if (!rawContent) {
    const err = new Error("Groq API returned empty content.");
    err.isProviderError = true;
    err.publicMessage = "AI provider returned an empty response.";
    throw err;
  }

  let parsed;
  try {
    parsed = extractJsonObject(rawContent);
  } catch {
    const err = new Error("Groq API returned invalid JSON.");
    err.isProviderError = true;
    err.publicMessage = "AI provider returned invalid JSON.";
    throw err;
  }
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

  const geminiKeys = [
    process.env.GEMINI_API_KEY?.trim(),
    process.env.GEMINI_API_KEY_2?.trim(),
  ].filter((k, idx, arr) => k && arr.indexOf(k) === idx);
  const groqKey = process.env.GROQ_API_KEY?.trim();

  let rawAnalysis;

  const aiStart = performance.now();
  if (geminiKeys.length > 0) {
    let lastGeminiErr = null;
    const geminiModels = [
      process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
      FALLBACK_GEMINI_MODEL,
    ].filter((m, idx, arr) => m && arr.indexOf(m) === idx);

    outer: for (let i = 0; i < geminiKeys.length; i++) {
      for (const modelName of geminiModels) {
        try {
          rawAnalysis = await callGemini(text, route, ragBlock, ragIds, geminiKeys[i], modelName);
          if (i > 0) rawAnalysis.meta.failoverFrom = "gemini-primary-key";
          else if (modelName !== geminiModels[0]) rawAnalysis.meta.failoverFrom = geminiModels[0];
          lastGeminiErr = null;
          break outer;
        } catch (err) {
          lastGeminiErr = err;
          console.warn(`[TARK analyzer] Gemini key #${i + 1} (${modelName}) failed:`, err.message);
          // Only try another model on 503/404; on 401/403/429 move to next key
          if (err.status && ![503, 404].includes(err.status)) break;
        }
      }
    }

    if (lastGeminiErr) {
      const geminiReason = describeProviderError("Gemini", lastGeminiErr);
      if (groqKey) {
        console.warn("[TARK analyzer] All Gemini keys failed, failing over to Groq.");
        try {
          rawAnalysis = await callGroq(text, route, ragBlock, ragIds, groqKey);
          rawAnalysis.meta.failoverFrom = "gemini";
        } catch (groqErr) {
          const groqReason = describeProviderError("Groq", groqErr);
          const err = new Error(`Both Gemini and Groq failed: ${geminiReason} | ${groqReason}`);
          err.isProviderError = true;
          err.publicMessage = `${geminiReason} Fallback Groq also failed: ${groqReason}`;
          throw err;
        }
      } else {
        const err = new Error(geminiReason);
        err.isProviderError = true;
        err.publicMessage = geminiReason;
        throw err;
      }
    }
  } else if (groqKey) {
    try {
      rawAnalysis = await callGroq(text, route, ragBlock, ragIds, groqKey);
    } catch (groqErr) {
      const groqReason = describeProviderError("Groq", groqErr);
      const err = new Error(groqReason);
      err.isProviderError = true;
      err.publicMessage = groqReason;
      throw err;
    }
  } else {
    rawAnalysis = buildHeuristicAnalysis(text, route, retrieved);
  }
  const aiMs = Math.max(1, Math.round(performance.now() - aiStart));

  const verifyStart = performance.now();
  const verified = verifyAnalysisQuotes(text, rawAnalysis);
  if (verified.advice.length === 0) {
    const ragAdvice = retrieved
      .map((r, idx) => (r.doc.advice ? { id: `a${idx + 1}`, text: r.doc.advice } : null))
      .filter(Boolean);
    verified.advice =
      ragAdvice.length > 0
        ? ragAdvice
        : [{ id: "a1", text: "Lock down Tier 1 items (budget, launch date, and content readiness) before sending a fixed-price quote." }];
  }
  const verificationMs = Math.max(1, Math.round(performance.now() - verifyStart));

  const totalMs = Math.max(1, Math.round(performance.now() - totalStart));

  verified.meta = {
    ...verified.meta,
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
