import { initHeroScene } from "./scene.js";

const MAX_CHARS = 4000;
const STORAGE_KEY = "tark:frontend:v1";

const SAMPLES = {
  bakery: {
    text: "Hi! We need a modern website for our bakery quickly. Must have a menu page and contact form. Thanks!",
    data: {
      confirmed: [
        { id: "c1", label: "Bakery website", quote: "website for our bakery", polarity: "requested" },
        { id: "c2", label: "Menu page", quote: "menu page", polarity: "requested" },
        { id: "c3", label: "Contact form", quote: "contact form", polarity: "requested" },
      ],
      unclear: [
        { id: "u1", label: "Design style ('modern')", quotes: ["modern"], why: "Vague aesthetic term; could mean minimal, rustic, or editorial." },
        { id: "u2", label: "Timeline ('quickly')", quotes: ["quickly"], why: "No concrete launch date or deadline specified." },
      ],
      missing: [
        { id: "m1", label: "Budget range", tier: 1 },
        { id: "m2", label: "Exact launch deadline", tier: 1 },
        { id: "m3", label: "Page count and content readiness (photos, copy, menu items)", tier: 1 },
        { id: "m4", label: "Online ordering or pickup/delivery support", tier: 2 },
        { id: "m5", label: "Domain and hosting setup", tier: 2 },
        { id: "m6", label: "Brand colors, typography, and visual references", tier: 3 },
      ],
      advice: [
        { id: "a1", text: "Confirm whether the menu is a static page, downloadable PDF, or needs a CMS for daily updates." },
        { id: "a2", text: "Clarify if the contact form needs spam protection and where submissions should be emailed." },
      ],
      questions: [
        { id: "q1", text: "What is your target launch date?", tier: 1 },
        { id: "q2", text: "What budget range are you working with for this project?", tier: 1 },
        { id: "q3", text: "Do you already have photography, logo, and menu text ready?", tier: 1 },
        { id: "q4", text: "Will customers only view the menu, or also order/pay online?", tier: 2 },
        { id: "q5", text: "Can you share 2–3 bakery websites whose style you like?", tier: 3 },
      ],
      meta: {
        mockMode: true,
        model: "fast-preview",
        routerReason: "17 words, 2 clauses (<=45 words & <=2 clauses)",
        checklists: ["business-website"],
      },
    },
  },
  portfolio: {
    text: "Hello! We need a clean portfolio site for our architecture studio with 5 case studies and a contact form. No login needed. Budget is $3,500 and we want to launch by May 15.",
    data: {
      confirmed: [
        { id: "c1", label: "Architecture studio portfolio", quote: "portfolio site for our architecture studio", polarity: "requested" },
        { id: "c2", label: "5 case studies", quote: "5 case studies", polarity: "requested" },
        { id: "c3", label: "Contact form", quote: "contact form", polarity: "requested" },
        { id: "c4", label: "User login / accounts", quote: "No login needed", polarity: "excluded" },
        { id: "c5", label: "Budget: $3,500", quote: "Budget is $3,500", polarity: "requested" },
        { id: "c6", label: "Target launch: May 15", quote: "launch by May 15", polarity: "requested" },
      ],
      unclear: [
        { id: "u1", label: "Design direction ('clean')", quotes: ["clean"], why: "Subjective visual term; needs reference examples." },
      ],
      missing: [
        { id: "m1", label: "High-res project photography and written case study copy readiness", tier: 1 },
        { id: "m2", label: "Category filtering or CMS for adding future projects", tier: 2 },
        { id: "m3", label: "Domain and hosting ownership", tier: 2 },
      ],
      advice: [
        { id: "a1", text: "Architecture photography can be heavy—plan image compression and lazy loading early." },
      ],
      questions: [
        { id: "q1", text: "Are the photos and written copy for all 5 case studies ready now?", tier: 1 },
        { id: "q2", text: "Do you need a CMS to publish new case studies yourself later?", tier: 2 },
        { id: "q3", text: "Which 2–3 studio portfolios best match the 'clean' look you have in mind?", tier: 3 },
      ],
      meta: {
        mockMode: true,
        model: "strong-preview",
        routerReason: "32 words, 3 clauses (>2 clauses)",
        checklists: ["portfolio"],
      },
    },
  },
  contradiction: {
    text: "We want a simple 3 pages website for our coffee roastery, but also add a blog and shop with Stripe checkout, subscriptions, and customer accounts soon.",
    data: {
      confirmed: [
        { id: "c1", label: "Coffee roastery website", quote: "website for our coffee roastery", polarity: "requested" },
        { id: "c2", label: "Stripe checkout", quote: "Stripe checkout", polarity: "requested" },
        { id: "c3", label: "Subscriptions", quote: "subscriptions", polarity: "requested" },
        { id: "c4", label: "Customer accounts", quote: "customer accounts", polarity: "requested" },
      ],
      unclear: [
        { id: "u1", label: "Scope contradiction (3 pages vs blog + shop)", quotes: ["3 pages", "add a blog and shop"], why: "A blog and full e-commerce store with subscriptions exceed a 3-page scope." },
        { id: "u2", label: "Vague complexity & timeline ('simple', 'soon')", quotes: ["simple", "soon"], why: "Subscriptions and accounts are non-trivial and 'soon' has no date." },
      ],
      missing: [
        { id: "m1", label: "Budget range for e-commerce + subscriptions", tier: 1 },
        { id: "m2", label: "Number of products / coffee roast variants", tier: 1 },
        { id: "m3", label: "Shipping zones, tax rules, and fulfillment workflow", tier: 2 },
      ],
      advice: [
        { id: "a1", text: "Propose a phased launch: 3-page brand site first, then shop + subscriptions in Phase 2." },
      ],
      questions: [
        { id: "q1", text: "Should the blog and online shop be part of the initial 3-page launch or Phase 2?", tier: 1 },
        { id: "q2", text: "What is your budget range and target launch date?", tier: 1 },
        { id: "q3", text: "How many products and subscription frequencies will you offer?", tier: 2 },
      ],
      meta: {
        mockMode: true,
        model: "strong-preview",
        routerReason: "27 words, 2+ clauses ('but' split)",
        checklists: ["e-commerce", "blog"],
      },
    },
  },
};

function findOffsets(text, quote) {
  if (!text || !quote) return null;
  const idx = text.toLowerCase().indexOf(quote.toLowerCase());
  if (idx === -1) return null;
  return { start: idx, end: idx + quote.length };
}

function buildPreviewForCustomText(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const clauses = text.split(/[.!?;]+|\r?\n|\bbut\b/i).map((s) => s.trim()).filter(Boolean);
  const isFast = words.length <= 45 && clauses.length <= 2;

  const vagueMatches = ["modern", "simple", "quickly", "clean", "soon", "nice", "fast"]
    .filter((term) => new RegExp(`\\b${term}\\b`, "i").test(text));

  return {
    confirmed: [
      { id: "c1", label: "Core project request (preview)", quote: clauses[0]?.slice(0, 60) || text.slice(0, 40), polarity: "requested" },
    ],
    unclear: vagueMatches.map((term, i) => ({
      id: `u${i + 1}`,
      label: `Vague term ('${term}')`,
      quotes: [term],
      why: "Needs concrete criteria or examples before quoting.",
    })),
    missing: [
      { id: "m1", label: "Budget range", tier: 1 },
      { id: "m2", label: "Target launch date", tier: 1 },
      { id: "m3", label: "Content & asset readiness", tier: 1 },
    ],
    advice: [
      { id: "a1", text: "Frontend preview mode is active. Connect the backend AI endpoint in the next step for full extraction." },
    ],
    questions: [
      { id: "q1", text: "What is your target launch date and budget range?", tier: 1 },
      { id: "q2", text: "Do you have copy, branding, and media ready?", tier: 1 },
    ],
    meta: {
      mockMode: true,
      model: isFast ? "fast-preview" : "strong-preview",
      routerReason: `${words.length} words, ${clauses.length} clauses`,
      checklists: ["business-website"],
    },
  };
}

// DOM References
const heroCanvas = document.getElementById("hero-canvas");
const requestInput = document.getElementById("request-input");
const charCounter = document.getElementById("char-counter");
const analyzeForm = document.getElementById("analyze-form");
const analyzeBtn = document.getElementById("analyze-btn");
const clearBtn = document.getElementById("clear-btn");
const headerClearBtn = document.getElementById("header-clear-btn");
const heroBakeryBtn = document.getElementById("hero-bakery-btn");
const mockBadge = document.getElementById("mock-badge");
const errorBanner = document.getElementById("error-banner");
const debugLine = document.getElementById("debug-line");
const skeletonState = document.getElementById("skeleton-state");
const emptyState = document.getElementById("empty-state");
const resultsGrid = document.getElementById("results-grid");

const highlightedRequestEl = document.getElementById("highlighted-request");
const confirmedListEl = document.getElementById("confirmed-list");
const unclearListEl = document.getElementById("unclear-list");
const missingListEl = document.getElementById("missing-list");
const adviceListEl = document.getElementById("advice-list");
const confirmedCountEl = document.getElementById("confirmed-count");
const unclearCountEl = document.getElementById("unclear-count");
const missingCountEl = document.getElementById("missing-count");

const deliverablesListEl = document.getElementById("deliverables-list");
const tbcListEl = document.getElementById("tbc-list");
const questionsListEl = document.getElementById("questions-list");
const copyBriefBtn = document.getElementById("copy-brief-btn");
const copyQuestionsBtn = document.getElementById("copy-questions-btn");
const addDeliverableBtn = document.getElementById("add-deliverable-btn");
const addTbcBtn = document.getElementById("add-tbc-btn");
const addQuestionBtn = document.getElementById("add-question-btn");

// State
let state = {
  text: "",
  analysis: null,
  deliverables: [],
  toBeConfirmed: [],
  questions: [],
  activeId: null,
};

let heroScene = null;

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (typeof raw.text === "string") state.text = raw.text;
    if (raw.analysis) state.analysis = raw.analysis;
    if (Array.isArray(raw.deliverables)) state.deliverables = raw.deliverables;
    if (Array.isArray(raw.toBeConfirmed)) state.toBeConfirmed = raw.toBeConfirmed;
    if (Array.isArray(raw.questions)) state.questions = raw.questions;
  } catch {
    // ignore malformed storage
  }
}

function updateCounter() {
  const len = requestInput.value.length;
  charCounter.textContent = `${len.toLocaleString()} / ${MAX_CHARS.toLocaleString()} characters`;
  const over = len > MAX_CHARS;
  charCounter.classList.toggle("over-limit", over);
  analyzeBtn.disabled = over;
  headerClearBtn.classList.toggle("hidden", !len && !state.analysis);
}

function showError(msg) {
  if (!msg) {
    errorBanner.classList.add("hidden");
    errorBanner.textContent = "";
  } else {
    errorBanner.classList.remove("hidden");
    errorBanner.textContent = msg;
  }
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderHighlightedRequest() {
  const { text, analysis, activeId } = state;
  if (!analysis) return;

  const spans = [];
  for (const c of analysis.confirmed || []) {
    const off = findOffsets(text, c.quote);
    if (off) spans.push({ ...off, kind: "confirmed", id: c.id });
  }
  for (const u of analysis.unclear || []) {
    for (const q of u.quotes || []) {
      const off = findOffsets(text, q);
      if (off) spans.push({ ...off, kind: "unclear", id: u.id });
    }
  }

  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const nonOverlapping = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start >= cursor && s.end > s.start) {
      nonOverlapping.push(s);
      cursor = s.end;
    }
  }

  let html = "";
  let pos = 0;
  for (const s of nonOverlapping) {
    if (s.start > pos) html += escapeHtml(text.slice(pos, s.start));
    const cls = s.kind === "confirmed" ? "hl hl-confirmed" : "hl hl-unclear";
    const activeCls = activeId === s.id ? " hl-active" : "";
    html += `<mark class="${cls}${activeCls}" data-id="${s.id}">${escapeHtml(
      text.slice(s.start, s.end)
    )}</mark>`;
    pos = s.end;
  }
  if (pos < text.length) html += escapeHtml(text.slice(pos));

  highlightedRequestEl.innerHTML = html;

  const activeMark = highlightedRequestEl.querySelector(".hl-active");
  if (activeMark) {
    activeMark.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function renderExtractedScope() {
  const { analysis, activeId } = state;
  if (!analysis) return;

  const confirmed = analysis.confirmed || [];
  const unclear = analysis.unclear || [];
  const missing = [...(analysis.missing || [])].sort((a, b) => a.tier - b.tier);
  const advice = analysis.advice || [];

  confirmedCountEl.textContent = confirmed.length;
  unclearCountEl.textContent = unclear.length;
  missingCountEl.textContent = missing.length;

  confirmedListEl.innerHTML = confirmed
    .map(
      (item) => `
      <li>
        <button type="button" class="scope-item ${activeId === item.id ? "is-active" : ""}" data-select-id="${item.id}">
          <div class="scope-item-row">
            <span class="scope-label">${escapeHtml(item.label)}</span>
            ${item.polarity === "excluded" ? '<span class="badge-dark">Out of scope</span>' : ""}
          </div>
          <p class="scope-quote">&ldquo;${escapeHtml(item.quote)}&rdquo;</p>
        </button>
      </li>`
    )
    .join("");

  unclearListEl.innerHTML = unclear
    .map(
      (item) => `
      <li>
        <button type="button" class="scope-item ${activeId === item.id ? "is-active" : ""}" data-select-id="${item.id}">
          <div class="scope-label">${escapeHtml(item.label)}</div>
          <p class="scope-why">${escapeHtml(item.why)}</p>
          ${(item.quotes || [])
          .map((q) => `<p class="scope-quote">&ldquo;${escapeHtml(q)}&rdquo;</p>`)
          .join("")}
        </button>
      </li>`
    )
    .join("");

  missingListEl.innerHTML = missing
    .map(
      (item) => `
      <li class="scope-item" style="cursor: default">
        <div class="scope-item-row">
          <span style="font-size: 13.5px">${escapeHtml(item.label)}</span>
          <span class="badge-tier">T${item.tier}</span>
        </div>
      </li>`
    )
    .join("");

  adviceListEl.innerHTML = advice
    .map((item) => `<li class="advice-item">${escapeHtml(item.text)}</li>`)
    .join("");
}

function renderEditableBrief() {
  deliverablesListEl.innerHTML = state.deliverables
    .map(
      (item) => `
      <li class="edit-row">
        <input class="edit-input" type="text" value="${escapeHtml(item.text)}" data-list="deliverables" data-id="${item.id}" placeholder="Deliverable..." />
        <button type="button" class="remove-btn" data-remove="deliverables" data-id="${item.id}" aria-label="Remove">×</button>
      </li>`
    )
    .join("");

  tbcListEl.innerHTML = state.toBeConfirmed
    .map(
      (item) => `
      <li class="edit-row">
        <input class="edit-input" type="text" value="${escapeHtml(item.text)}" data-list="toBeConfirmed" data-id="${item.id}" placeholder="To be confirmed..." />
        <button type="button" class="remove-btn" data-remove="toBeConfirmed" data-id="${item.id}" aria-label="Remove">×</button>
      </li>`
    )
    .join("");

  const sortedQuestions = [...state.questions].sort((a, b) => a.tier - b.tier);
  questionsListEl.innerHTML = sortedQuestions
    .map(
      (q) => `
      <li class="edit-row">
        <span class="badge-tier" style="margin-top: 8px">T${q.tier}</span>
        <textarea class="edit-textarea" rows="2" data-list="questions" data-id="${q.id}" placeholder="Question...">${escapeHtml(q.text)}</textarea>
        <button type="button" class="remove-btn" data-remove="questions" data-id="${q.id}" aria-label="Remove">×</button>
      </li>`
    )
    .join("");
}

function renderAll() {
  requestInput.value = state.text;
  updateCounter();

  if (!state.analysis) {
    mockBadge.classList.add("hidden");
    debugLine.classList.add("hidden");
    resultsGrid.classList.add("hidden");
    emptyState.classList.remove("hidden");
    return;
  }

  emptyState.classList.add("hidden");
  resultsGrid.classList.remove("hidden");
  resultsGrid.classList.add("animate-in");

  mockBadge.classList.toggle("hidden", !state.analysis.meta?.mockMode);
  debugLine.classList.remove("hidden");
  debugLine.textContent = `Model: ${state.analysis.meta.model} · Router: ${state.analysis.meta.routerReason} · Checklists: ${state.analysis.meta.checklists.join(", ")}`;

  renderHighlightedRequest();
  renderExtractedScope();
  renderEditableBrief();
}

function runAnalysis(text) {
  showError("");
  const trimmed = text.trim();
  if (!trimmed) {
    showError("Paste a client request or choose a sample first.");
    return;
  }
  if (text.length > MAX_CHARS) {
    showError(`Request exceeds the ${MAX_CHARS.toLocaleString()}-character limit.`);
    return;
  }

  // Show skeleton structure while analyzing
  emptyState.classList.add("hidden");
  resultsGrid.classList.add("hidden");
  skeletonState.classList.remove("hidden");
  analyzeBtn.disabled = true;
  heroScene?.pulse();

  setTimeout(() => {
    const matchedSample = Object.values(SAMPLES).find(
      (s) => s.text.trim() === trimmed
    );
    const data = matchedSample
      ? structuredClone(matchedSample.data)
      : buildPreviewForCustomText(text);

    state.text = text;
    state.analysis = data;
    state.activeId = null;
    state.deliverables = (data.confirmed || [])
      .filter((c) => c.polarity === "requested")
      .map((c) => ({ id: c.id, text: c.label }));
    state.toBeConfirmed = [
      ...(data.missing || []).map((m) => ({
        id: m.id,
        text: `[Missing · T${m.tier}] ${m.label}`,
      })),
      ...(data.unclear || []).map((u) => ({
        id: u.id,
        text: `[Unclear] ${u.label} — ${u.why}`,
      })),
    ];
    state.questions = [...(data.questions || [])].sort(
      (a, b) => a.tier - b.tier
    );

    skeletonState.classList.add("hidden");
    analyzeBtn.disabled = false;
    saveState();
    renderAll();
  }, 750);
}

// Event Listeners
requestInput.addEventListener("input", () => {
  state.text = requestInput.value;
  updateCounter();
  saveState();
});

analyzeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runAnalysis(requestInput.value);
});

document.querySelectorAll("[data-sample]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.getAttribute("data-sample");
    if (SAMPLES[key]) {
      state.text = SAMPLES[key].text;
      requestInput.value = state.text;
      showError("");
      updateCounter();
      saveState();
    }
  });
});

heroBakeryBtn.addEventListener("click", () => {
  state.text = SAMPLES.bakery.text;
  requestInput.value = state.text;
  updateCounter();
  document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth" });
  runAnalysis(state.text);
});

function clearDraft() {
  state = {
    text: "",
    analysis: null,
    deliverables: [],
    toBeConfirmed: [],
    questions: [],
    activeId: null,
  };
  localStorage.removeItem(STORAGE_KEY);
  showError("");
  renderAll();
}

clearBtn.addEventListener("click", clearDraft);
headerClearBtn.addEventListener("click", clearDraft);

// Highlight selection sync between middle & left columns
document.addEventListener("click", (e) => {
  const selectBtn = e.target.closest("[data-select-id], mark[data-id]");
  if (selectBtn) {
    state.activeId =
      selectBtn.getAttribute("data-select-id") ||
      selectBtn.getAttribute("data-id");
    renderHighlightedRequest();
    renderExtractedScope();
    return;
  }

  const removeBtn = e.target.closest("[data-remove]");
  if (removeBtn) {
    const listName = removeBtn.getAttribute("data-remove");
    const id = removeBtn.getAttribute("data-id");
    state[listName] = state[listName].filter((item) => item.id !== id);
    saveState();
    renderEditableBrief();
  }
});

document.addEventListener("input", (e) => {
  const field = e.target.closest("[data-list]");
  if (!field) return;
  const listName = field.getAttribute("data-list");
  const id = field.getAttribute("data-id");
  state[listName] = state[listName].map((item) =>
    item.id === id ? { ...item, text: field.value } : item
  );
  saveState();
});

addDeliverableBtn.addEventListener("click", () => {
  state.deliverables.push({ id: `del-${Date.now()}`, text: "" });
  saveState();
  renderEditableBrief();
});

addTbcBtn.addEventListener("click", () => {
  state.toBeConfirmed.push({ id: `tbc-${Date.now()}`, text: "" });
  saveState();
  renderEditableBrief();
});

addQuestionBtn.addEventListener("click", () => {
  state.questions.push({ id: `q-${Date.now()}`, text: "", tier: 2 });
  saveState();
  renderEditableBrief();
});

copyBriefBtn.addEventListener("click", async () => {
  const lines = [
    "DELIVERABLES (Confirmed)",
    ...(state.deliverables.length
      ? state.deliverables.map((d) => `- ${d.text}`)
      : ["- None confirmed yet"]),
    "",
    "TO BE CONFIRMED",
    ...(state.toBeConfirmed.length
      ? state.toBeConfirmed.map((t) => `- ${t.text}`)
      : ["- None"]),
  ];
  await navigator.clipboard.writeText(lines.join("\n"));
  copyBriefBtn.textContent = "Copied Brief";
  setTimeout(() => (copyBriefBtn.textContent = "Copy Brief"), 1600);
});

copyQuestionsBtn.addEventListener("click", async () => {
  const sorted = [...state.questions].sort((a, b) => a.tier - b.tier);
  const lines = [
    "QUESTIONS FOR CLIENT",
    ...(sorted.length
      ? sorted.map((q, i) => `${i + 1}. [Tier ${q.tier}] ${q.text}`)
      : ["No open questions."]),
  ];
  await navigator.clipboard.writeText(lines.join("\n"));
  copyQuestionsBtn.textContent = "Copied Questions";
  setTimeout(() => (copyQuestionsBtn.textContent = "Copy Questions"), 1600);
});

// Boot
loadState();
renderAll();
initHeroScene(heroCanvas).then((sceneApi) => {
  heroScene = sceneApi;
});
