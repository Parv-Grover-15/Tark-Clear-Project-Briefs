# TARK — Clear Project Briefs

**Team:** StartSyntax (Parv Grover)  
**Round 2 Build:** Turns vague client emails, DMs, or WhatsApp messages into evidence-backed, editable project briefs—separating confirmed scope, unclear wording, missing decisions, AI scoping advice, and prioritized client questions, with a follow-up AI Q&A chat.

## Architecture & Tech Stack
- **Frontend:** Vanilla HTML5, CSS3, and ES Modules (`index.html`, `styles.css`, `app.js`) with `localStorage` session persistence and interactive quote-to-text highlighting.
- **Backend:** Zero-dependency Node.js HTTP server (`server/index.js`) with:
  - **Deterministic Router (`server/router.js`):** Selects `fast` vs `strong` model tier based on word count, clause count, and domain complexity.
  - **Custom RAG Engine (`server/rag.js`):** 8 domain scoping playbooks (`business-website`, `e-commerce`, `portfolio`, `saas-app`, `booking`, `blog`, `mobile-app`, `redesign-migration`) retrieved by keyword/checklist scoring and injected into both AI prompts and fallback heuristics.
  - **Dual-Provider AI + Failover (`server/analyzer.js` & `server/chat.js`):** Uses Gemini (`GEMINI_API_KEY`) as primary free-tier provider, automatically failing over to Groq (`GROQ_API_KEY`) if Gemini quota/rate-limits are hit, and falling back to the RAG-backed heuristic analyzer when no keys are configured.
  - **Quote Verifier (`server/verifier.js`):** Verifies every cited `quote` against the original client message and drops unverified/paraphrased citations.

## Changes from Round 1 Proposal
- Replaced React + Tailwind + Express with **zero-dependency Vanilla JS + native Node.js `http`**, eliminating build-step overhead and external package bloat while keeping the exact 3-stage pipeline (Router → RAG + AI → Quote Verifier) and interactive quote highlighting.
- Evolved the static 3-column mockup into a **WhatsApp/Instagram-style chat flow** (client message on right, structured 2-column brief on left) plus **follow-up AI Q&A (`POST /api/chat`)** on the same brief.

## Running Locally & Tests
```bash
# Optional: copy .env.example to .env and add GEMINI_API_KEY / GROQ_API_KEY
npm start
# Open http://localhost:3000

# Run Quote Verifier & Adversarial Prompt Tests
npm test
```
