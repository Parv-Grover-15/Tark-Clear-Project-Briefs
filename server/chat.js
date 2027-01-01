import { retrieveRagContext, formatRagPromptBlock } from "./rag.js";

function buildLocalChatReply(question, sessionContext) {
  const q = question.toLowerCase();
  const analysis = sessionContext?.analysis || {};
  const confirmed = analysis.confirmed || [];
  const unclear = analysis.unclear || [];
  const missing = analysis.missing || [];
  const advice = analysis.advice || [];
  const questions = analysis.questions || [];

  if (/\b(why|unclear|vague|contradict)\b/i.test(q)) {
    if (unclear.length > 0) {
      return (
        "Here is why those items were flagged as unclear:\n" +
        unclear.map((u) => `• ${u.label}: ${u.why}`).join("\n")
      );
    }
    return "No unclear items were flagged in this request—everything stated was concrete.";
  }

  if (/\b(missing|lack|forgot|gap|tier)\b/i.test(q)) {
    if (missing.length > 0) {
      return (
        "Key missing details to confirm before quoting:\n" +
        missing.map((m) => `• [Priority ${m.tier}] ${m.label}`).join("\n")
      );
    }
    return "All major project details appear to be covered.";
  }

  if (/\b(confirm|deliverable|scope|include|exclude)\b/i.test(q)) {
    if (confirmed.length > 0) {
      return (
        "Confirmed items from the client's message:\n" +
        confirmed
          .map((c) => `• ${c.label} (${c.polarity === "excluded" ? "Excluded" : "Requested"}: "${c.quote}")`)
          .join("\n")
      );
    }
    return "No explicit deliverables were confirmed yet.";
  }

  if (/\b(question|ask|reply|email|client)\b/i.test(q)) {
    if (questions.length > 0) {
      return (
        "Recommended questions to send the client:\n" +
        questions.map((item, i) => `${i + 1}. ${item.text}`).join("\n")
      );
    }
  }

  if (/\b(price|cost|quote|estimate|timeline|phase|advice|how)\b/i.test(q)) {
    const tips = advice.map((a) => `• ${a.text}`).join("\n");
    return (
      `Before giving a fixed quote, lock down the ${missing.length} missing details (especially Tier 1 budget, deadline, and content readiness).` +
      (tips ? `\n\nScoping advice:\n${tips}` : "")
    );
  }

  return (
    `Based on the brief (${confirmed.length} confirmed, ${unclear.length} unclear, ${missing.length} missing):\n` +
    (advice[0]?.text ? `• Tip: ${advice[0].text}\n` : "") +
    `Ask me about "why" something is unclear, what's missing, how to phase/quote it, or what to ask the client.`
  );
}

const AI_TIMEOUT_MS = 25_000;
const MAX_CONTEXT_CHARS = 4000;

async function callGeminiChat(systemPrompt, messages, question, apiKey) {
  const models = [
    process.env.GEMINI_FAST_MODEL?.trim() || "gemini-2.5-flash",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
  ].filter((m, idx, arr) => m && arr.indexOf(m) === idx);

  const contents = [
    ...messages.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text: question }] },
  ];

  let lastErr = null;
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
      }),
    });

    if (!res.ok) {
      lastErr = new Error(`Gemini chat error (${res.status})`);
      if ([404, 503].includes(res.status)) continue;
      throw lastErr;
    }
    const json = await res.json();
    const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!reply) {
      lastErr = new Error("Empty Gemini chat reply");
      continue;
    }
    return { reply, provider: "gemini", model };
  }
  throw lastErr || new Error("Gemini chat failed");
}

async function callGroqChat(systemPrompt, messages, question, apiKey) {
  const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
  const chatMessages = [
    { role: "system", content: systemPrompt },
    ...messages.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    })),
    { role: "user", content: question },
  ];

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, messages: chatMessages }),
  });

  if (!res.ok) throw new Error(`Groq chat error (${res.status})`);
  const json = await res.json();
  const reply = json?.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error("Empty Groq chat reply");
  return { reply, provider: "groq", model };
}

/**
 * Handles follow-up Q&A on an already-analyzed client brief.
 * Uses Gemini -> Groq failover -> local RAG-grounded responder.
 */
export async function handleFollowUpChat({ question, sessionContext, messages = [] }) {
  const start = performance.now();
  const originalText =
    typeof sessionContext?.text === "string"
      ? sessionContext.text.slice(0, MAX_CONTEXT_CHARS)
      : "";
  const analysis =
    sessionContext?.analysis && typeof sessionContext.analysis === "object"
      ? sessionContext.analysis
      : {};
  const safeMessages = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && typeof m.content === "string" && m.content.trim())
    .slice(-8)
    .map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content.slice(0, MAX_CONTEXT_CHARS),
    }));
  const checklists = Array.isArray(analysis?.meta?.checklists) ? analysis.meta.checklists : [];
  const retrieved = retrieveRagContext(originalText + " " + question, checklists, 2);
  const ragBlock = formatRagPromptBlock(retrieved);

  const systemPrompt = `You are TARK, an expert project scoping assistant helping a user understand and act on their client brief analysis.
Answer concisely, clearly, and practically in plain text (bullet points when helpful).

Original Client Message:
"""
${originalText}
"""

Extracted Analysis JSON:
${JSON.stringify({
  confirmed: analysis.confirmed || [],
  unclear: analysis.unclear || [],
  missing: analysis.missing || [],
  advice: analysis.advice || [],
  questions: analysis.questions || [],
})}

Retrieved Domain Playbooks (RAG):
${ragBlock}`;

  const geminiKeys = [
    process.env.GEMINI_API_KEY?.trim(),
    process.env.GEMINI_API_KEY_2?.trim(),
  ].filter((k, idx, arr) => k && arr.indexOf(k) === idx);
  const groqKey = process.env.GROQ_API_KEY?.trim();

  let result;
  if (geminiKeys.length > 0) {
    for (const key of geminiKeys) {
      try {
        result = await callGeminiChat(systemPrompt, safeMessages, question, key);
        break;
      } catch {
        // try next key
      }
    }
    if (!result) {
      if (groqKey) {
        try {
          result = await callGroqChat(systemPrompt, safeMessages, question, groqKey);
        } catch {
          result = {
            reply: buildLocalChatReply(question, sessionContext),
            provider: "heuristic",
            model: "tark-local-chat",
          };
        }
      } else {
        result = {
          reply: buildLocalChatReply(question, sessionContext),
          provider: "heuristic",
          model: "tark-local-chat",
        };
      }
    }
  } else if (groqKey) {
    try {
      result = await callGroqChat(systemPrompt, safeMessages, question, groqKey);
    } catch {
      result = {
        reply: buildLocalChatReply(question, sessionContext),
        provider: "heuristic",
        model: "tark-local-chat",
      };
    }
  } else {
    result = {
      reply: buildLocalChatReply(question, sessionContext),
      provider: "heuristic",
      model: "tark-local-chat",
    };
  }

  return {
    ...result,
    timingMs: Math.max(1, Math.round(performance.now() - start)),
  };
}
