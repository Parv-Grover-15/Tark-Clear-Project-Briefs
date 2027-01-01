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

## Committed Improvements for Round 3
1. **Interactive Scope-to-Estimate & Phasing Engine:** Turning checked `Confirmed Scope` items and `RAG` playbook complexity weights into live effort bands (MVP vs Phase 2), timeline ranges, and a client-ready proposal/reply draft—not just a static checklist.
2. **Multi-Turn Brief Refinement Loop:** Allowing the user to paste a client's reply to the generated questions and automatically re-verify & reconcile the brief—moving answered `Missing Details` / `Needs Clarity` items into `Confirmed Scope` with updated quote citations and diffed history.
3. **Shareable Read-Only Brief Links & Structured Exports:** Generating clean, versioned read-only brief links (with token/hash state or lightweight persistence) and formatted PDF/Markdown deliverables so agencies and clients can sign off on scope before work begins.

## Running Locally & Tests
```bash
# Optional: copy .env.example to .env and add GEMINI_API_KEY / GROQ_API_KEY
npm start
# Open http://localhost:3000

# Run Quote Verifier & Adversarial Prompt Tests
npm test
```
