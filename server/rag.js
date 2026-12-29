/**
 * Lightweight, zero-dependency RAG (Retrieval-Augmented Generation)
 * knowledge base & retriever for TARK project scoping.
 */

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "for", "with", "to", "of", "in", "on",
  "at", "by", "from", "is", "are", "was", "were", "be", "been", "we", "our",
  "my", "i", "you", "your", "they", "it", "this", "that", "need", "want",
  "hi", "hello", "hey", "thanks", "thank", "please", "also", "just", "very",
]);

export const KNOWLEDGE_DOCS = [
  {
    id: "business-website",
    title: "Local Business & Marketing Website Playbook",
    keywords: [
      "website", "site", "business", "company", "bakery", "restaurant", "cafe",
      "clinic", "salon", "agency", "landing", "menu", "contact", "form", "about",
      "services", "location", "hours", "map", "brochure",
    ],
    guidance:
      "Confirm exact page list (Home, About, Services/Menu, Contact), whether content/photos are ready, contact form email destination + spam protection, and Google Maps/hours integration.",
    commonMissing: [
      { label: "Exact page count and navigation structure", tier: 1 },
      { label: "Copywriting, logo, and photography readiness", tier: 1 },
      { label: "Domain, hosting, and SSL setup responsibility", tier: 2 },
      { label: "Contact form recipient email and spam protection", tier: 2 },
    ],
    recommendedQuestions: [
      { text: "How many pages do you need, and is the text/photography ready?", tier: 1 },
      { text: "Where should contact form submissions be sent, and do you need a CMS to edit text yourself?", tier: 2 },
    ],
    advice:
      "Clarify whether static pages are enough or if the client expects a CMS to update menus, prices, or hours themselves.",
  },
  {
    id: "e-commerce",
    title: "E-Commerce, Checkout & Subscriptions Playbook",
    keywords: [
      "shop", "store", "ecommerce", "e-commerce", "checkout", "stripe", "paypal",
      "cart", "product", "products", "catalog", "variant", "variants", "shipping",
      "tax", "subscription", "subscriptions", "recurring", "order", "orders",
      "inventory", "refund", "roastery", "retail",
    ],
    guidance:
      "Always probe SKU/product count, variants (size/color), payment gateway (Stripe/PayPal), shipping zones & rates, tax rules, inventory management, and whether subscriptions require customer portals.",
    commonMissing: [
      { label: "Number of products and product variants", tier: 1 },
      { label: "Shipping zones, carrier rates, and tax rules", tier: 2 },
      { label: "Inventory tracking and order fulfillment workflow", tier: 2 },
      { label: "Subscription billing intervals and cancellation rules", tier: 2 },
    ],
    recommendedQuestions: [
      { text: "How many products and variants will you launch with initially?", tier: 1 },
      { text: "Which countries/regions will you ship to, and how should shipping & taxes be calculated?", tier: 2 },
    ],
    advice:
      "E-commerce + subscriptions significantly increases QA and edge-case effort; propose a phased launch if budget or timeline is tight.",
  },
  {
    id: "portfolio",
    title: "Portfolio & Case Study Showcase Playbook",
    keywords: [
      "portfolio", "case", "study", "studies", "architecture", "studio", "design",
      "showcase", "gallery", "work", "projects", "photography", "creative",
    ],
    guidance:
      "Check how many case studies are needed at launch, whether high-res images/videos are ready, if category filtering is needed, and whether the client needs a CMS to add future projects.",
    commonMissing: [
      { label: "High-resolution project images and case study copy readiness", tier: 1 },
      { label: "CMS for publishing future projects", tier: 2 },
      { label: "Category/tag filtering requirements", tier: 3 },
    ],
    recommendedQuestions: [
      { text: "Are the photos and written descriptions for all case studies ready now?", tier: 1 },
      { text: "Do you want to add new projects yourself later via a CMS?", tier: 2 },
    ],
    advice:
      "Plan image optimization and lazy loading early so heavy portfolio media does not hurt page speed.",
  },
  {
    id: "saas-app",
    title: "SaaS, Web App & Dashboard Playbook",
    keywords: [
      "saas", "app", "webapp", "dashboard", "portal", "admin", "panel", "crm",
      "analytics", "users", "roles", "permissions", "login", "auth", "database",
      "api", "integration", "integrations", "webhook", "multi-tenant", "billing",
    ],
    guidance:
      "Probe user roles & permissions, authentication method (email/OAuth/SSO), data model, third-party API integrations, billing/plans, and MVP vs Phase 2 feature boundaries.",
    commonMissing: [
      { label: "User roles, permissions, and authentication flow", tier: 1 },
      { label: "Core data entities and third-party API integrations", tier: 1 },
      { label: "Admin moderation, analytics, and export requirements", tier: 2 },
    ],
    recommendedQuestions: [
      { text: "What distinct user roles exist (e.g., admin vs member) and what can each role do?", tier: 1 },
      { text: "Which third-party APIs or existing tools must this app integrate with?", tier: 2 },
    ],
    advice:
      "Define an explicit MVP scope for v1 to avoid open-ended dashboard feature creep.",
  },
  {
    id: "booking",
    title: "Booking, Appointments & Scheduling Playbook",
    keywords: [
      "book", "booking", "appointment", "appointments", "calendar", "schedule",
      "scheduling", "reservation", "reservations", "slot", "slots", "availability",
      "reminder", "reminders", "zoom", "calendly", "consultation",
    ],
    guidance:
      "Determine whether an embed (Calendly/Cal.com) suffices or custom availability/staff calendars are needed, plus deposit/prepayment, timezones, and SMS/email reminders.",
    commonMissing: [
      { label: "Single vs multi-staff calendar & availability rules", tier: 1 },
      { label: "Upfront payment/deposit vs pay-on-arrival", tier: 2 },
      { label: "Rescheduling, cancellation policy, and automated reminders", tier: 2 },
    ],
    recommendedQuestions: [
      { text: "Can we embed an existing tool like Calendly/Cal.com, or do you need custom booking logic?", tier: 1 },
      { text: "Do customers pay a deposit when booking, and do you need SMS/email reminders?", tier: 2 },
    ],
    advice:
      "Using an embedded scheduling provider (Cal.com/Calendly) can save weeks compared to building custom timezone & conflict logic.",
  },
  {
    id: "blog",
    title: "Blog & Editorial Content Playbook",
    keywords: [
      "blog", "article", "articles", "news", "post", "posts", "editorial",
      "cms", "markdown", "author", "authors", "seo", "newsletter", "rss",
    ],
    guidance:
      "Clarify publishing workflow (Markdown vs visual CMS), categories/tags, author profiles, search, and newsletter signup integration.",
    commonMissing: [
      { label: "CMS preference and editorial workflow", tier: 2 },
      { label: "Post migration from an existing site (if any)", tier: 2 },
      { label: "Newsletter signup and SEO metadata requirements", tier: 3 },
    ],
    recommendedQuestions: [
      { text: "Who will publish blog posts, and do you have an existing CMS preference?", tier: 2 },
    ],
    advice:
      "Confirm if existing blog posts need to be migrated with 301 redirects to preserve SEO.",
  },
  {
    id: "mobile-app",
    title: "Mobile App (iOS / Android) Playbook",
    keywords: [
      "mobile", "ios", "android", "iphone", "app", "react native", "flutter",
      "push", "notification", "notifications", "offline", "app store", "play store",
    ],
    guidance:
      "Confirm target platforms (iOS, Android, or both), offline support, push notifications, backend API readiness, and Apple/Google developer account ownership.",
    commonMissing: [
      { label: "Target platforms (iOS, Android, or cross-platform)", tier: 1 },
      { label: "Backend API readiness vs building backend from scratch", tier: 1 },
      { label: "Apple App Store & Google Play developer accounts", tier: 2 },
    ],
    recommendedQuestions: [
      { text: "Do you need both iOS and Android at launch, and is a backend API already built?", tier: 1 },
      { text: "Do you already have Apple Developer and Google Play Console accounts?", tier: 2 },
    ],
    advice:
      "App Store and Play Store review timelines (1–2 weeks) should be factored into the launch deadline.",
  },
  {
    id: "redesign-migration",
    title: "Website Redesign & Migration Playbook",
    keywords: [
      "redesign", "revamp", "refresh", "migrate", "migration", "existing",
      "old", "current", "wordpress", "wix", "squarespace", "shopify", "webflow",
      "rebrand", "slow", "outdated",
    ],
    guidance:
      "Check what platform the current site runs on, what must be migrated (pages, blog posts, products, analytics), and SEO 301 redirect requirements.",
    commonMissing: [
      { label: "Current platform/tech stack and hosting access", tier: 1 },
      { label: "Content migration scope and SEO 301 redirect list", tier: 2 },
    ],
    recommendedQuestions: [
      { text: "What is your current website URL and platform, and what content needs to be migrated?", tier: 1 },
    ],
    advice:
      "Audit existing high-traffic URLs before redesigning so 301 redirects prevent SEO traffic drops.",
  },
];

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

/**
 * Retrieves the top-K most relevant scoping playbooks for a client message.
 */
export function retrieveRagContext(text, checklists = [], topK = 3) {
  const tokens = new Set(tokenize(text));
  const lowerText = text.toLowerCase();

  const scored = KNOWLEDGE_DOCS.map((doc) => {
    let score = 0;
    const matchedTerms = [];

    for (const kw of doc.keywords) {
      if (kw.includes(" ")) {
        if (lowerText.includes(kw)) {
          score += 3;
          matchedTerms.push(kw);
        }
      } else if (tokens.has(kw)) {
        score += 2;
        matchedTerms.push(kw);
      }
    }

    if (checklists.includes(doc.id)) {
      score += 4;
    }

    return { doc, score, matchedTerms };
  });

  scored.sort((a, b) => b.score - a.score);

  const selected = scored.filter((s) => s.score > 0).slice(0, topK);
  if (selected.length === 0) {
    return [scored.find((s) => s.doc.id === "business-website") || scored[0]];
  }
  return selected;
}

/**
 * Formats retrieved RAG playbooks into concise instructions for the LLM prompt.
 */
export function formatRagPromptBlock(retrieved) {
  return retrieved
    .map(
      ({ doc, matchedTerms }) =>
        `### ${doc.title}${matchedTerms.length ? ` (matched: ${matchedTerms.join(", ")})` : ""}
- How to scope: ${doc.guidance}
- Typical missing items to check: ${doc.commonMissing.map((m) => `[T${m.tier}] ${m.label}`).join("; ")}
- Key advice pattern: ${doc.advice}`
    )
    .join("\n\n");
}
