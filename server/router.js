const CHECKLIST_RULES = [
  {
    name: "e-commerce",
    pattern: /\b(shop|store|ecommerce|e-commerce|checkout|stripe|paypal|cart|product|products|subscription|subscriptions|order|ordering)\b/i,
  },
  {
    name: "portfolio",
    pattern: /\b(portfolio|case stud(?:y|ies)|showcase|gallery|studio|photography)\b/i,
  },
  {
    name: "blog",
    pattern: /\b(blog|articles|news|cms|editorial|posts)\b/i,
  },
  {
    name: "booking",
    pattern: /\b(book|booking|appointment|appointments|calendar|reservation|reservations|schedule)\b/i,
  },
  {
    name: "saas-app",
    pattern: /\b(saas|dashboard|portal|web app|webapp|api|analytics|admin panel|crm)\b/i,
  },
];

/**
 * Routes a client request to either the fast or strong model tier
 * and selects relevant domain checklists.
 */
export function routeRequest(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const clauses = text
    .split(/[.!?;]+|\r?\n|\bbut\b/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const checklists = CHECKLIST_RULES.filter((rule) => rule.pattern.test(text)).map(
    (rule) => rule.name
  );

  if (checklists.length === 0) {
    checklists.push("business-website");
  }

  const hasComplexSignals = checklists.some((c) => c !== "business-website");
  const isFast = words.length <= 45 && clauses.length <= 2 && !hasComplexSignals;

  const reasons = [`${words.length} words`, `${clauses.length} clause${clauses.length === 1 ? "" : "s"}`];
  if (hasComplexSignals) {
    reasons.push(`complex domain (${checklists.join(", ")})`);
  }

  return {
    tier: isFast ? "fast" : "strong",
    checklists,
    routerReason: reasons.join(", "),
    wordCount: words.length,
    clauseCount: clauses.length,
  };
}
