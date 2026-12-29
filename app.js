const MAX_CHARS = 4000;
const STORAGE_KEY = "tark:chat:v1";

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

// DOM Elements
const introBackdrop = document.getElementById("intro-backdrop");
const introLockup = document.getElementById("intro-lockup");
const logoT = document.getElementById("logo-t");
const logoTick = document.getElementById("logo-tick");
const typedTark = document.getElementById("typed-tark");
const appShell = document.getElementById("app-shell");

const sidebar = document.getElementById("sidebar");
const collapseSidebarBtn = document.getElementById("collapse-sidebar-btn");
const openSidebarBtn = document.getElementById("open-sidebar-btn");
const newChatBtn = document.getElementById("new-chat-btn");
const historyListEl = document.getElementById("history-list");
const replayIntroBtn = document.getElementById("replay-intro-btn");
const openSettingsBtn = document.getElementById("open-settings-btn");
const settingsModal = document.getElementById("settings-modal");
const closeSettingsBtn = document.getElementById("close-settings-btn");
const modalReplayBtn = document.getElementById("modal-replay-btn");
const clearHistoryBtn = document.getElementById("clear-history-btn");

const topbarSessionLabel = document.getElementById("topbar-session-label");
const mockBadge = document.getElementById("mock-badge");
const welcomeStage = document.getElementById("welcome-stage");
const skeletonState = document.getElementById("skeleton-state");
const pipelineBar = document.getElementById("pipeline-bar");
const pipelineStepsEl = document.getElementById("pipeline-steps");
const resultsWrap = document.getElementById("results-wrap");
const debugLine = document.getElementById("debug-line");
const summaryStrip = document.getElementById("summary-strip");

const requestInput = document.getElementById("request-input");
const charCounter = document.getElementById("char-counter");
const clearDraftBtn = document.getElementById("clear-draft-btn");
const analyzeForm = document.getElementById("analyze-form");
const composerDock = document.getElementById("composer-dock");
const analyzeBtn = document.getElementById("analyze-btn");
const analyzeBtnLabel = document.getElementById("analyze-btn-label");
const errorToast = document.getElementById("error-toast");

const highlightedRequestEl = document.getElementById("highlighted-request");
const confirmedListEl = document.getElementById("confirmed-list");
const unclearListEl = document.getElementById("unclear-list");
const missingListEl = document.getElementById("missing-list");
const adviceListEl = document.getElementById("advice-list");
const confirmedCountEl = document.getElementById("confirmed-count");
const unclearCountEl = document.getElementById("unclear-count");
const missingCountEl = document.getElementById("missing-count");

const questionsListEl = document.getElementById("questions-list");
const chatThreadEl = document.getElementById("chat-thread");
const copyBriefBtn = document.getElementById("copy-brief-btn");
const copyMdBtn = document.getElementById("copy-md-btn");
const copyWaBtn = document.getElementById("copy-wa-btn");
const copyQuestionsBtn = document.getElementById("copy-questions-btn");
const addQuestionBtn = document.getElementById("add-question-btn");
const backendStatusText = document.getElementById("backend-status-text");
const backendStatusPill = document.getElementById("backend-status-pill");
const openLegalBtn = document.getElementById("open-legal-btn");
const legalModal = document.getElementById("legal-modal");
const closeLegalBtn = document.getElementById("close-legal-btn");
const cookieBanner = document.getElementById("cookie-banner");
const cookieAcceptBtn = document.getElementById("cookie-accept-btn");
const cookieDetailsBtn = document.getElementById("cookie-details-btn");

// App State
let state = {
  draftText: "",
  sessions: [],
  activeSessionId: null,
  activeHighlightId: null,
};

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        draftText: state.draftText,
        sessions: state.sessions,
        activeSessionId: state.activeSessionId,
      })
    );
  } catch {
    // ignore storage errors
  }
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (typeof raw.draftText === "string") state.draftText = raw.draftText;
    if (Array.isArray(raw.sessions)) state.sessions = raw.sessions;
    if (raw.activeSessionId) state.activeSessionId = raw.activeSessionId;
  } catch {
    // ignore malformed storage
  }
}

function getActiveSession() {
  return state.sessions.find((s) => s.id === state.activeSessionId) || null;
}

// =========================================================
// Intro Sequence:
// 1. T appears -> 2. Tick draws below T -> 3. TARK types ->
// 4. Both logo + TARK glide smoothly to top-left corner
// =========================================================
function playIntroAnimation() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  introLockup.classList.remove("is-docked");
  introBackdrop.classList.remove("is-hidden");
  logoT.classList.remove("is-visible");
  logoTick.classList.remove("is-visible");
  appShell.classList.remove("is-ready");
  typedTark.textContent = "";

  if (reduced) {
    logoT.classList.add("is-visible");
    logoTick.classList.add("is-visible");
    typedTark.textContent = "TARK";
    introLockup.classList.add("is-docked");
    introBackdrop.classList.add("is-hidden");
    appShell.classList.add("is-ready");
    return;
  }

  // Step 1: Show 'T'
  setTimeout(() => {
    logoT.classList.add("is-visible");
  }, 150);

  // Step 2: Draw tick below 'T'
  setTimeout(() => {
    logoTick.classList.add("is-visible");
  }, 480);

  // Step 3: Type 'TARK'
  const word = "TARK";
  let idx = 0;
  setTimeout(() => {
    const typeNext = () => {
      if (idx < word.length) {
        typedTark.textContent += word[idx];
        idx++;
        setTimeout(typeNext, 115);
      } else {
        // Step 4: Glide both logo & TARK to top-left
        setTimeout(() => {
          introLockup.classList.add("is-docked");
          introBackdrop.classList.add("is-hidden");
          appShell.classList.add("is-ready");
        }, 280);
      }
    };
    typeNext();
  }, 880);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function updateCounter() {
  const len = requestInput.value.length;
  charCounter.textContent = `${len.toLocaleString()} / ${MAX_CHARS.toLocaleString()}`;
  const over = len > MAX_CHARS;
  charCounter.classList.toggle("over-limit", over);
  analyzeBtn.disabled = over;
}

function showError(msg) {
  if (!msg) {
    errorToast.classList.add("hidden");
    errorToast.textContent = "";
  } else {
    errorToast.classList.remove("hidden");
    errorToast.textContent = msg;
  }
}

function renderHistory() {
  if (state.sessions.length === 0) {
    historyListEl.innerHTML =
      '<li class="history-empty">No past messages yet.<br/>Paste one below to start.</li>';
    return;
  }

  historyListEl.innerHTML = state.sessions
    .map((s) => {
      const isActive = s.id === state.activeSessionId;
      return `
      <li class="history-item ${isActive ? "is-active" : ""}">
        <button type="button" class="history-item-btn" data-session-id="${s.id}">
          <span class="history-title">${escapeHtml(s.title)}</span>
          <span class="history-meta">${escapeHtml(s.createdAt)}</span>
        </button>
        <button type="button" class="history-del-btn" data-del-session="${s.id}" title="Delete" aria-label="Delete session">×</button>
      </li>`;
    })
    .join("");
}

function renderHighlightedRequest(session) {
  const { text, analysis } = session;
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
    const activeCls = state.activeHighlightId === s.id ? " hl-active" : "";
    html += `<mark class="${cls}${activeCls}" data-id="${s.id}">${escapeHtml(
      text.slice(s.start, s.end)
    )}</mark>`;
    pos = s.end;
  }
  if (pos < text.length) html += escapeHtml(text.slice(pos));

  highlightedRequestEl.innerHTML = html;
  const activeMark = highlightedRequestEl.querySelector(".hl-active");
  if (activeMark) activeMark.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function tierLabel(tier, isQuestion = false) {
  if (Number(tier) === 1) return isQuestion ? "Must ask" : "High priority";
  if (Number(tier) === 3) return isQuestion ? "Optional" : "Low";
  return isQuestion ? "Important" : "Medium";
}

function parseTbcItem(item) {
  if (item.kind) return { kind: item.kind, text: item.text };
  const missingMatch = item.text.match(/^\[Missing(?:\s*·\s*T\d)?\]\s*(.*)$/i);
  if (missingMatch) return { kind: "missing", text: missingMatch[1] };
  const unclearMatch = item.text.match(/^\[Unclear\]\s*(.*)$/i);
  if (unclearMatch) return { kind: "unclear", text: unclearMatch[1] };
  return { kind: "missing", text: item.text };
}

function renderExtractedScope(session) {
  const { analysis } = session;
  const confirmed = analysis.confirmed || [];
  const unclear = analysis.unclear || [];
  const missing = [...(analysis.missing || [])].sort((a, b) => a.tier - b.tier);
  const advice = analysis.advice || [];

  confirmedCountEl.textContent = confirmed.length;
  unclearCountEl.textContent = unclear.length;
  missingCountEl.textContent = missing.length;

  confirmedListEl.innerHTML = confirmed.length
    ? confirmed
        .map(
          (item) => {
            const checked = item.checked !== false;
            return `
      <li>
        <div class="scope-item ${state.activeHighlightId === item.id ? "is-active" : ""} ${!checked ? "is-unchecked" : ""}" data-select-id="${item.id}">
          <div class="scope-check-row">
            <input type="checkbox" class="scope-check" data-toggle-confirmed="${item.id}" ${checked ? "checked" : ""} aria-label="Include in brief" />
            <div style="flex: 1; min-width: 0">
              <div class="scope-item-row">
                <span class="scope-label">${escapeHtml(item.label)}</span>
                ${item.polarity === "excluded" ? '<span class="badge-dark">Out of scope</span>' : ""}
              </div>
              <p class="scope-quote">&ldquo;${escapeHtml(item.quote)}&rdquo;</p>
            </div>
          </div>
        </div>
      </li>`;
          }
        )
        .join("")
    : `<li class="scope-item" style="cursor:default;opacity:0.65">No confirmed items detected yet.</li>`;

  unclearListEl.innerHTML = unclear.length
    ? unclear
        .map(
          (item) => `
      <li>
        <button type="button" class="scope-item ${state.activeHighlightId === item.id ? "is-active" : ""}" data-select-id="${item.id}">
          <div class="scope-label">${escapeHtml(item.label)}</div>
          <p class="scope-why">${escapeHtml(item.why)}</p>
          ${(item.quotes || [])
            .map((q) => `<p class="scope-quote">&ldquo;${escapeHtml(q)}&rdquo;</p>`)
            .join("")}
        </button>
      </li>`
        )
        .join("")
    : `<li class="scope-item" style="cursor:default;opacity:0.65">No unclear terms or contradictions found.</li>`;

  missingListEl.innerHTML = missing.length
    ? missing
        .map(
          (item) => `
      <li class="scope-item" style="cursor: default">
        <div class="scope-item-row">
          <span style="font-size: 13px; line-height: 1.45">${escapeHtml(item.label)}</span>
          <span class="badge-tier">${tierLabel(item.tier, false)}</span>
        </div>
      </li>`
        )
        .join("")
    : `<li class="scope-item" style="cursor:default;opacity:0.65">No missing details flagged.</li>`;

  adviceListEl.innerHTML = advice
    .map((item) => `<li class="advice-item">${escapeHtml(item.text)}</li>`)
    .join("");
}

function renderEditableBrief(session) {
  const sortedQuestions = [...session.questions].sort((a, b) => a.tier - b.tier);
  questionsListEl.innerHTML = sortedQuestions
    .map(
      (q) => `
      <li class="edit-row">
        <div class="edit-row-body">
          <div class="edit-row-meta">
            <span class="badge-tier">${tierLabel(q.tier, true)}</span>
          </div>
          <textarea class="edit-textarea" rows="2" data-list="questions" data-id="${q.id}" placeholder="Question...">${escapeHtml(q.text)}</textarea>
        </div>
        <button type="button" class="remove-btn" data-remove="questions" data-id="${q.id}" aria-label="Remove">×</button>
      </li>`
    )
    .join("");
}

function renderChatThread(session) {
  const messages = session.chatMessages || [];
  chatThreadEl.innerHTML = messages
    .map((m) => {
      const isUser = m.role === "user";
      const author = isUser ? "You" : `TARK AI${m.model ? ` · ${m.model}` : ""}`;
      return `
      <div class="chat-bubble ${isUser ? "is-user" : "is-assistant"}">
        <span class="chat-bubble-meta">${escapeHtml(author)}</span>
        <div>${escapeHtml(m.content)}</div>
      </div>`;
    })
    .join("");
}

function updateComposerMode(hasSession) {
  composerDock.classList.toggle("is-compact", hasSession);
  requestInput.rows = hasSession ? 1 : 2;
  requestInput.placeholder = hasSession
    ? "Ask a follow-up question about this brief (e.g., why is this unclear, or how to quote it)..."
    : "Paste a client email, Slack, or WhatsApp message...";
  analyzeBtnLabel.textContent = hasSession ? "Ask AI" : "Analyze";
}

function renderWorkspace() {
  renderHistory();
  requestInput.value = state.draftText;
  updateCounter();

  const session = getActiveSession();
  updateComposerMode(Boolean(session));

  if (!session) {
    topbarSessionLabel.textContent = "New Project Brief";
    mockBadge.classList.add("hidden");
    resultsWrap.classList.add("hidden");
    welcomeStage.classList.remove("hidden");
    chatThreadEl.innerHTML = "";
    return;
  }

  topbarSessionLabel.textContent = session.title;
  mockBadge.classList.toggle("hidden", !session.analysis.meta?.mockMode);
  welcomeStage.classList.add("hidden");
  resultsWrap.classList.remove("hidden");

  const meta = session.analysis.meta || {};
  const checklistsText = (meta.checklists || []).join(", ") || "general";
  const ragText = (meta.ragDocs || []).join(", ");
  const timings = meta.timings;
  const timingChip = timings
    ? `<span class="meta-chip">Time: <strong>${(timings.totalMs / 1000).toFixed(2)}s</strong> (Route ${timings.routingMs}ms · RAG ${timings.ragMs || 0}ms · AI ${timings.aiMs}ms · Verify ${timings.verificationMs}ms)</span>`
    : "";
  const ragChip = ragText
    ? `<span class="meta-chip">RAG: <strong>${escapeHtml(ragText)}</strong></span>`
    : "";
  const failoverChip = meta.failoverFrom
    ? `<span class="meta-chip">Failover: <strong>${escapeHtml(meta.failoverFrom)} → ${escapeHtml(meta.provider)}</strong></span>`
    : "";
  debugLine.innerHTML = `
    <span class="meta-chip">Model: <strong>${escapeHtml(meta.model || "auto")}</strong></span>
    <span class="meta-chip">Routing: <strong>${escapeHtml(meta.routerReason || "standard")}</strong></span>
    <span class="meta-chip">Checklists: <strong>${escapeHtml(checklistsText)}</strong></span>
    ${ragChip}
    ${failoverChip}
    ${timingChip}
  `;

  const confirmedCount = (session.analysis.confirmed || []).length;
  const unclearCount = (session.analysis.unclear || []).length;
  const missingCount = (session.analysis.missing || []).length;
  const questionCount = (session.questions || []).length;

  summaryStrip.innerHTML = `
    <div class="summary-stat is-green">
      <span class="summary-stat-val">${confirmedCount}</span>
      <span class="summary-stat-label">Confirmed requirements</span>
    </div>
    <div class="summary-stat is-blue">
      <span class="summary-stat-val">${unclearCount}</span>
      <span class="summary-stat-label">Items needing clarity</span>
    </div>
    <div class="summary-stat">
      <span class="summary-stat-val">${missingCount}</span>
      <span class="summary-stat-label">Missing project details</span>
    </div>
    <div class="summary-stat">
      <span class="summary-stat-val">${questionCount}</span>
      <span class="summary-stat-label">Ready-to-send questions</span>
    </div>
  `;

  renderHighlightedRequest(session);
  renderExtractedScope(session);
  renderEditableBrief(session);
  renderChatThread(session);
}

function setPipelineStep(stepIndex, elapsedMs = 0) {
  const items = pipelineStepsEl.querySelectorAll("li");
  items.forEach((li, idx) => {
    li.classList.toggle("is-done", idx < stepIndex);
    li.classList.toggle("is-active", idx === stepIndex);
    const timeEl = li.querySelector(".step-time");
    if (timeEl) {
      if (idx === stepIndex) {
        timeEl.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
      } else if (idx > stepIndex) {
        timeEl.textContent = "";
      }
    }
  });
  const total = items.length;
  const clamped = Math.min(stepIndex + 1, total);
  pipelineBar.style.height = `${Math.round((clamped / total) * 100)}%`;
}

function runPipelineAnimation() {
  const start = performance.now();
  let currentStep = 0;

  pipelineStepsEl.querySelectorAll(".step-time").forEach((el) => {
    el.textContent = "";
  });
  setPipelineStep(0, 0);

  // Smoothly step through all 5 stages (~350ms each) so the progress bar is always visible
  // even when the heuristic backend responds in ~4ms; if AI takes longer, stays on step 2/3 until done.
  const interval = setInterval(() => {
    const elapsed = performance.now() - start;
    if (elapsed >= 1400 && currentStep < 4) {
      currentStep = 4;
    } else if (elapsed >= 1050 && currentStep < 3) {
      currentStep = 3;
    } else if (elapsed >= 700 && currentStep < 2) {
      currentStep = 2;
    } else if (elapsed >= 350 && currentStep < 1) {
      currentStep = 1;
    }
    setPipelineStep(currentStep, elapsed);
  }, 80);

  const minVisiblePromise = new Promise((resolve) => setTimeout(resolve, 1800));

  return {
    minVisiblePromise,
    finish: (timings) => {
      clearInterval(interval);
      if (timings) {
        const times = pipelineStepsEl.querySelectorAll(".step-time");
        if (times[0]) times[0].textContent = `${timings.routingMs}ms`;
        if (times[1]) times[1].textContent = `${timings.ragMs || 1}ms`;
        if (times[2]) times[2].textContent = `${timings.aiMs}ms`;
        if (times[3]) times[3].textContent = `${timings.verificationMs}ms`;
        if (times[4]) times[4].textContent = `${timings.totalMs}ms`;
      }
      setPipelineStep(4, timings?.totalMs || 0);
    },
    cleanup: () => clearInterval(interval),
  };
}

async function fetchBackendAnalysis(text) {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload;
}

async function runAnalysis(text) {
  showError("");
  const trimmed = text.trim();
  if (!trimmed) {
    showError("Paste a client email, message, or WhatsApp text first.");
    return;
  }
  if (text.length > MAX_CHARS) {
    showError(`Request exceeds the ${MAX_CHARS.toLocaleString()}-character limit.`);
    return;
  }

  welcomeStage.classList.add("hidden");
  resultsWrap.classList.add("hidden");
  skeletonState.classList.remove("hidden");
  document.querySelector(".chat-scroll").scrollTop = 0;
  analyzeBtn.disabled = true;

  const pipeline = runPipelineAnimation();

  try {
    let data;
    const analysisPromise = (async () => {
      try {
        return await fetchBackendAnalysis(text);
      } catch (err) {
        // Fallback to local preview only if backend is unreachable (e.g., file:// mode)
        const isNetworkError =
          err instanceof TypeError || /failed to fetch|network/i.test(err.message);
        if (!isNetworkError) {
          throw err;
        }
        const matchedSample = Object.values(SAMPLES).find(
          (s) => s.text.trim() === trimmed
        );
        return matchedSample
          ? structuredClone(matchedSample.data)
          : buildPreviewForCustomText(text);
      }
    })();

    const [resolvedData] = await Promise.all([analysisPromise, pipeline.minVisiblePromise]);
    data = resolvedData;
    pipeline.finish(data?.meta?.timings);

    const shortTitle =
      trimmed.replace(/^(hi!|hello!|hey!?)\s*/i, "").slice(0, 36) +
      (trimmed.length > 36 ? "…" : "");

    const session = {
      id: `s-${Date.now()}`,
      title: shortTitle || "Untitled request",
      createdAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
      text,
      analysis: data,
      questions: [...(data.questions || [])].sort((a, b) => a.tier - b.tier),
      chatMessages: [],
    };

    state.sessions.unshift(session);
    state.activeSessionId = session.id;
    state.activeHighlightId = null;
    state.draftText = "";

    saveState();
    renderWorkspace();
  } catch (err) {
    showError(err.message || "Unable to analyze request.");
    renderWorkspace();
  } finally {
    pipeline.cleanup();
    skeletonState.classList.add("hidden");
    analyzeBtn.disabled = false;
  }
}

// Sidebar & Modal Controls
function toggleSidebar(collapse) {
  if (window.innerWidth <= 900) {
    sidebar.classList.toggle("is-open-mobile", !collapse);
  } else {
    sidebar.classList.toggle("is-collapsed", collapse);
    openSidebarBtn.classList.toggle("hidden", !collapse);
    introLockup.style.opacity = collapse ? "0" : "1";
  }
}

collapseSidebarBtn.addEventListener("click", () => toggleSidebar(true));
openSidebarBtn.addEventListener("click", () => toggleSidebar(false));

newChatBtn.addEventListener("click", () => {
  state.activeSessionId = null;
  state.activeHighlightId = null;
  showError("");
  saveState();
  renderWorkspace();
  if (window.innerWidth <= 900) toggleSidebar(true);
});

openSettingsBtn.addEventListener("click", () =>
  settingsModal.classList.remove("hidden")
);
closeSettingsBtn.addEventListener("click", () =>
  settingsModal.classList.add("hidden")
);
settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) settingsModal.classList.add("hidden");
});

replayIntroBtn.addEventListener("click", playIntroAnimation);
modalReplayBtn.addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  playIntroAnimation();
});

clearHistoryBtn.addEventListener("click", () => {
  state.sessions = [];
  state.activeSessionId = null;
  state.activeHighlightId = null;
  saveState();
  settingsModal.classList.add("hidden");
  renderWorkspace();
});

async function sendFollowUpMessage(questionText) {
  showError("");
  const session = getActiveSession();
  if (!session) return;

  const trimmed = questionText.trim();
  if (!trimmed) {
    showError("Type a follow-up question first.");
    return;
  }
  if (questionText.length > MAX_CHARS) {
    showError(`Message exceeds the ${MAX_CHARS.toLocaleString()}-character limit.`);
    return;
  }

  if (!Array.isArray(session.chatMessages)) session.chatMessages = [];
  session.chatMessages.push({ role: "user", content: trimmed });
  state.draftText = "";
  requestInput.value = "";
  updateCounter();
  saveState();
  renderChatThread(session);

  const chatScroll = document.querySelector(".chat-scroll");
  chatScroll.scrollTop = chatScroll.scrollHeight;

  analyzeBtn.disabled = true;
  analyzeBtnLabel.textContent = "Thinking...";

  try {
    let data;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          sessionContext: {
            text: session.text,
            analysis: session.analysis,
          },
          messages: session.chatMessages.slice(0, -1),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Chat request failed");
      data = payload;
    } catch (err) {
      const isNetworkError =
        err instanceof TypeError || /failed to fetch|network/i.test(err.message);
      if (!isNetworkError) throw err;
      data = {
        reply: "Backend server is offline. Start `npm start` to chat with the AI about this brief.",
        model: "offline",
      };
    }

    session.chatMessages.push({
      role: "assistant",
      content: data.reply,
      model: data.model,
    });
    saveState();
    renderChatThread(session);
    chatScroll.scrollTop = chatScroll.scrollHeight;
  } catch (err) {
    showError(err.message || "Unable to get AI reply.");
  } finally {
    analyzeBtn.disabled = false;
    analyzeBtnLabel.textContent = "Ask AI";
  }
}

function handleComposerSubmit() {
  if (getActiveSession()) {
    sendFollowUpMessage(requestInput.value);
  } else {
    runAnalysis(requestInput.value);
  }
}

// Composer Events
requestInput.addEventListener("input", () => {
  state.draftText = requestInput.value;
  updateCounter();
  saveState();
});

requestInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    handleComposerSubmit();
  }
});

clearDraftBtn.addEventListener("click", () => {
  state.draftText = "";
  requestInput.value = "";
  showError("");
  updateCounter();
  saveState();
});

analyzeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  handleComposerSubmit();
});

document.querySelectorAll("[data-sample]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.getAttribute("data-sample");
    if (SAMPLES[key]) {
      state.draftText = SAMPLES[key].text;
      requestInput.value = state.draftText;
      updateCounter();
      runAnalysis(state.draftText);
    }
  });
});

// History & Workspace Delegated Clicks
document.addEventListener("click", (e) => {
  const sessionBtn = e.target.closest("[data-session-id]");
  if (sessionBtn) {
    state.activeSessionId = sessionBtn.getAttribute("data-session-id");
    state.activeHighlightId = null;
    saveState();
    renderWorkspace();
    if (window.innerWidth <= 900) toggleSidebar(true);
    return;
  }

  const delBtn = e.target.closest("[data-del-session]");
  if (delBtn) {
    const id = delBtn.getAttribute("data-del-session");
    state.sessions = state.sessions.filter((s) => s.id !== id);
    if (state.activeSessionId === id) {
      state.activeSessionId = state.sessions[0]?.id || null;
    }
    saveState();
    renderWorkspace();
    return;
  }

  const toggleCheck = e.target.closest("[data-toggle-confirmed]");
  if (toggleCheck) {
    e.stopPropagation();
    const session = getActiveSession();
    if (!session) return;
    const id = toggleCheck.getAttribute("data-toggle-confirmed");
    session.analysis.confirmed = (session.analysis.confirmed || []).map((c) =>
      c.id === id ? { ...c, checked: toggleCheck.checked } : c
    );
    saveState();
    renderExtractedScope(session);
    return;
  }

  const selectBtn = e.target.closest("[data-select-id], mark[data-id]");
  if (selectBtn) {
    const session = getActiveSession();
    if (!session) return;
    state.activeHighlightId =
      selectBtn.getAttribute("data-select-id") ||
      selectBtn.getAttribute("data-id");
    renderHighlightedRequest(session);
    renderExtractedScope(session);
    return;
  }

  const removeBtn = e.target.closest("[data-remove]");
  if (removeBtn) {
    const session = getActiveSession();
    if (!session) return;
    const listName = removeBtn.getAttribute("data-remove");
    const id = removeBtn.getAttribute("data-id");
    session[listName] = session[listName].filter((item) => item.id !== id);
    saveState();
    renderEditableBrief(session);
  }
});

document.addEventListener("input", (e) => {
  const field = e.target.closest("[data-list]");
  if (!field) return;
  const session = getActiveSession();
  if (!session) return;
  const listName = field.getAttribute("data-list");
  const id = field.getAttribute("data-id");
  session[listName] = session[listName].map((item) =>
    item.id === id ? { ...item, text: field.value } : item
  );
  saveState();
});

addQuestionBtn.addEventListener("click", () => {
  const session = getActiveSession();
  if (!session) return;
  session.questions.push({ id: `q-${Date.now()}`, text: "", tier: 2 });
  saveState();
  renderEditableBrief(session);
});

copyBriefBtn.addEventListener("click", async () => {
  const session = getActiveSession();
  if (!session) return;
  const confirmed = (session.analysis?.confirmed || []).filter((c) => c.checked !== false);
  const unclear = session.analysis?.unclear || [];
  const missing = session.analysis?.missing || [];
  const lines = [
    "CONFIRMED SCOPE",
    ...(confirmed.length
      ? confirmed.map((c) => `- ${c.label}${c.polarity === "excluded" ? " (Out of scope)" : ""}`)
      : ["- None confirmed yet"]),
    "",
    "NEEDS CLARITY",
    ...(unclear.length
      ? unclear.map((u) => `- ${u.label}: ${u.why}`)
      : ["- None"]),
    "",
    "MISSING DETAILS",
    ...(missing.length
      ? missing.map((m) => `- [Priority ${m.tier}] ${m.label}`)
      : ["- None"]),
  ];
  await navigator.clipboard.writeText(lines.join("\n"));
  copyBriefBtn.textContent = "Copied!";
  setTimeout(() => (copyBriefBtn.textContent = "Copy Brief"), 1600);
});

copyMdBtn.addEventListener("click", async () => {
  const session = getActiveSession();
  if (!session) return;
  const confirmed = session.analysis?.confirmed || [];
  const unclear = session.analysis?.unclear || [];
  const missing = session.analysis?.missing || [];
  const sortedQ = [...session.questions].sort((a, b) => a.tier - b.tier);
  const lines = [
    `# Project Brief: ${session.title}`,
    "",
    "## Confirmed Scope",
    ...(confirmed.length
      ? confirmed.map((c) => `- [${c.checked !== false ? "x" : " "}] ${c.label}${c.polarity === "excluded" ? " *(Out of scope)*" : ""} — "${c.quote}"`)
      : ["- [ ] None confirmed yet"]),
    "",
    "## Needs Clarity",
    ...(unclear.length
      ? unclear.map((u) => `- [ ] **${u.label}**: ${u.why}`)
      : ["- None"]),
    "",
    "## Missing Details",
    ...(missing.length
      ? missing.map((m) => `- [ ] [P${m.tier}] ${m.label}`)
      : ["- None"]),
    "",
    "## Client Questions",
    ...(sortedQ.length
      ? sortedQ.map((q, i) => `${i + 1}. **[${tierLabel(q.tier, true)}]** ${q.text}`)
      : ["No open questions."]),
  ];
  await navigator.clipboard.writeText(lines.join("\n"));
  copyMdBtn.textContent = "Copied!";
  setTimeout(() => (copyMdBtn.textContent = "Markdown"), 1600);
});

copyWaBtn.addEventListener("click", async () => {
  const session = getActiveSession();
  if (!session) return;
  const confirmed = (session.analysis?.confirmed || []).filter((c) => c.checked !== false);
  const sortedQ = [...session.questions].sort((a, b) => a.tier - b.tier);
  const lines = [
    "Hi! Thanks for sharing your project details. Here is a quick summary of what we have so far:",
    "",
    "*Confirmed:*",
    ...(confirmed.length
      ? confirmed.map((c) => `• ${c.label}${c.polarity === "excluded" ? " (Excluded)" : ""}`)
      : ["• To be finalized"]),
    "",
    "*Quick Questions Before Quoting:*",
    ...(sortedQ.length
      ? sortedQ.map((q, i) => `${i + 1}. ${q.text}`)
      : ["No open questions."]),
  ];
  await navigator.clipboard.writeText(lines.join("\n"));
  copyWaBtn.textContent = "Copied!";
  setTimeout(() => (copyWaBtn.textContent = "WhatsApp"), 1600);
});

async function checkBackendHealth() {
  if (!backendStatusText || !backendStatusPill) return;
  try {
    const res = await fetch("/api/health");
    if (!res.ok) throw new Error("Offline");
    const data = await res.json();
    backendStatusText.textContent = data.aiConfigured
      ? `Primary: ${data.primaryProvider} · Fallback: ${data.fallbackProvider}`
      : "No API key set — running RAG-assisted heuristic mode";
    backendStatusPill.textContent = data.aiConfigured ? "Live AI" : "Heuristic";
  } catch {
    backendStatusText.textContent = "Backend server offline (preview mode)";
    backendStatusPill.textContent = "Offline";
  }
}

copyQuestionsBtn.addEventListener("click", async () => {
  const session = getActiveSession();
  if (!session) return;
  const sorted = [...session.questions].sort((a, b) => a.tier - b.tier);
  const lines = [
    "QUESTIONS FOR CLIENT",
    ...(sorted.length
      ? sorted.map((q, i) => `${i + 1}. [Tier ${q.tier}] ${q.text}`)
      : ["No open questions."]),
  ];
  await navigator.clipboard.writeText(lines.join("\n"));
  copyQuestionsBtn.textContent = "Copied!";
  setTimeout(() => (copyQuestionsBtn.textContent = "Copy Questions"), 1600);
});

const LEGAL_ACK_KEY = "tark:legal-ack:v1";

function openLegalModal(tabName = "privacy") {
  legalModal.querySelectorAll("[data-legal-tab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-legal-tab") === tabName);
  });
  ["privacy", "cookies", "terms"].forEach((name) => {
    const panel = document.getElementById(`legal-panel-${name}`);
    if (panel) panel.classList.toggle("hidden", name !== tabName);
  });
  legalModal.classList.remove("hidden");
}

openLegalBtn.addEventListener("click", () => openLegalModal("privacy"));
closeLegalBtn.addEventListener("click", () => legalModal.classList.add("hidden"));
legalModal.addEventListener("click", (e) => {
  if (e.target === legalModal) legalModal.classList.add("hidden");
});

document.querySelectorAll("[data-legal-tab]").forEach((btn) => {
  btn.addEventListener("click", () => openLegalModal(btn.getAttribute("data-legal-tab")));
});

document.querySelectorAll("[data-open-legal]").forEach((btn) => {
  btn.addEventListener("click", () => openLegalModal(btn.getAttribute("data-open-legal")));
});

if (!localStorage.getItem(LEGAL_ACK_KEY)) {
  cookieBanner.classList.remove("hidden");
}

cookieAcceptBtn.addEventListener("click", () => {
  localStorage.setItem(LEGAL_ACK_KEY, "1");
  cookieBanner.classList.add("hidden");
});

cookieDetailsBtn.addEventListener("click", () => {
  openLegalModal("cookies");
});

// Boot
loadState();
renderWorkspace();
checkBackendHealth();
playIntroAnimation();
