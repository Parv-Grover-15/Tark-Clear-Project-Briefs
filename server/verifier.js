/**
 * Finds the exact substring in `source` matching `quote` case-insensitively.
 * Returns the original-casing substring if found, or null if not found.
 */
export function findExactQuote(source, quote) {
  if (!source || !quote || typeof quote !== "string") return null;
  const cleaned = quote.trim();
  if (!cleaned) return null;

  const idx = source.toLowerCase().indexOf(cleaned.toLowerCase());
  if (idx === -1) return null;

  return source.slice(idx, idx + cleaned.length);
}

function sanitizeId(rawId, fallback) {
  if (typeof rawId !== "string") return fallback;
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
  return cleaned || fallback;
}

/**
 * Verifies all cited quotes in `analysis` against `originalText`.
 * Drops unverified quotes and normalizes valid quotes to match source casing.
 */
export function verifyAnalysisQuotes(originalText, analysis) {
  const confirmed = (analysis.confirmed || [])
    .map((item, idx) => {
      const exactQuote = findExactQuote(originalText, item.quote);
      if (!exactQuote) return null;
      return {
        id: sanitizeId(item.id, `c${idx + 1}`),
        label: String(item.label || "").trim(),
        quote: exactQuote,
        polarity: item.polarity === "excluded" ? "excluded" : "requested",
      };
    })
    .filter((item) => item && item.label);

  const verifyQuoteItems = (items, prefix) =>
    (items || [])
      .map((item, idx) => {
        const rawQuotes = Array.isArray(item.quotes)
          ? item.quotes
          : item.quote
            ? [item.quote]
            : [];

        const verifiedQuotes = rawQuotes
          .map((q) => findExactQuote(originalText, q))
          .filter(Boolean);

        return {
          id: sanitizeId(item.id, `${prefix}${idx + 1}`),
          label: String(item.label || "").trim(),
          quotes: verifiedQuotes,
          why: String(item.why || "Needs clarification before quoting.").trim(),
        };
      })
      .filter((item) => item.label && item.quotes.length > 0);

  const conflicts = verifyQuoteItems(analysis.conflicts, "x");
  const unclear = verifyQuoteItems(analysis.unclear, "u");

  const seenMissing = new Set();
  const missing = (analysis.missing || [])
    .map((item, idx) => ({
      id: sanitizeId(item.id, `m${idx + 1}`),
      label: String(item.label || "").trim(),
      tier: [1, 2, 3].includes(Number(item.tier)) ? Number(item.tier) : 2,
    }))
    .filter((item) => {
      if (!item.label) return false;
      const key = item.label.toLowerCase();
      if (seenMissing.has(key)) return false;
      seenMissing.add(key);
      return true;
    });

  const advice = (analysis.advice || [])
    .map((item, idx) => ({
      id: sanitizeId(item.id, `a${idx + 1}`),
      text: String(item.text || "").trim(),
    }))
    .filter((item) => item.text);

  const seenQuestions = new Set();
  const questions = (analysis.questions || [])
    .map((item, idx) => ({
      id: sanitizeId(item.id, `q${idx + 1}`),
      text: String(item.text || "").trim(),
      tier: [1, 2, 3].includes(Number(item.tier)) ? Number(item.tier) : 2,
    }))
    .filter((item) => {
      if (!item.text) return false;
      const key = item.text.toLowerCase();
      if (seenQuestions.has(key)) return false;
      seenQuestions.add(key);
      return true;
    })
    .sort((a, b) => a.tier - b.tier)
    .slice(0, 7);

  return {
    confirmed,
    conflicts,
    unclear,
    missing,
    advice,
    questions,
    meta: analysis.meta || {},
  };
}
