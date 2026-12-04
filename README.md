# Vendora Assistant (Demo Store: Asha Traders)

An AI operations copilot for Indian micro and small businesses (wholesale grocery & stationery demo store: **Asha Traders**). Built with **Next.js (App Router, JavaScript)**, **Tailwind CSS**, **Express + LangGraph.js**, **Supabase Postgres (`pg_trgm` + `pgvector`)**, **Razorpay (Test Mode)**, **Web Push (`web-push`)**, **`node-cron`**, and **PDFKit**.

> Detailed docs:
> - [`ARCHITECTURE.md`](./ARCHITECTURE.md) — System design, LangGraph diagram, notifications, analytics, schema & API contract
> - [`SUMMARY.md`](./SUMMARY.md) — Feature inventory, demo walkthroughs, and hackathon evaluation summary
> - [`AGENTS.md`](./AGENTS.md) — Engineering rules, security constraints, and Section 7 API contract

---

## Key Features

- **Multilingual Customer Copilot (`/chat`):** Supports English, Hinglish, Hindi, and Kannada/Kanglish product aliases with fuzzy trigram matching, live SQL price/stock checks, clarifying questions, order confirmation, Razorpay test payment, and downloadable PDF tax invoices.
- **Policy-Backed Support:** Hybrid RAG (`pgvector` + Postgres FTS + RRF) over company policies handles cancellation/return eligibility, auto-approving only policy-clear cases and escalating everything else to the owner.
- **Notifications & Web Push (`AppShell`, `/account`, `public/sw.js`):** In-app notification bell (polling + live SSE for admin) and optional browser Web Push alerts (`VAPID_*`) for low stock, out of stock, paid orders, complaints, approvals, refunds, and IST daily summaries.
- **Sales Analytics, Daily Summaries & IST Date Filters (`/dashboard`):** Gross vs. net revenue (after refunds), units sold, average order value, return rates, daily revenue trend, top/most-returned products, `node-cron` automated IST daily summary generation, and shared URL-persisted IST date range filters across Orders, Returns, Complaints, Approvals, and Audit.
- **Catalog Bulk Ops, Restore & Data Cleanup (`/dashboard`):** Edit product name/category/threshold/aliases/price, bulk restock/threshold/soft-delete (up to 50 items), restore soft-deleted items, and preview-before-confirm retention cleanup (strictly protecting paid/refunded orders and invoices).
- **Resilient by Design:** Multi-key / fallback-model LLM failover, Zod-validated tools with timeouts & retries, atomic & idempotent Postgres payment completion (`complete_order_payment`), and a frontend Mock Mode (`NEXT_PUBLIC_USE_MOCKS=true`).

---

## Repository Structure

```text
/
├─ README.md            # Project setup and quickstart (this file)
├─ ARCHITECTURE.md      # Technical architecture, diagrams, DB & API details
├─ SUMMARY.md           # Capabilities, demo scenarios & readiness matrix
├─ AGENTS.md            # Shared rules & API contract
├─ frontend/            # Next.js 16 + React 19 + Tailwind CSS 4 UI
└─ backend/             # Express 5 + LangGraph.js + Supabase + Razorpay API
```

---

## Prerequisites

- **Node.js** (v20+ recommended) & `npm`
- **Supabase** project (PostgreSQL with `pg_trgm` and `vector` extensions)
- **LLM API key** (Groq, OpenAI, Gemini, OpenRouter, or Cohere)
- **Cohere API key** (for `1024`-dim policy RAG embeddings)
- **Razorpay Test Mode keys** (`rzp_test_*`)

---

## Environment Variables

Copy the example files and fill in your credentials locally (never commit `.env` or `.env.local`):

- **Backend (`backend/.env` from `backend/.env.example`):**
  - Server: `PORT`, `CORS_ORIGINS`, `REQUEST_TIMEOUT_MS`, `DB_TIMEOUT_MS`
  - Supabase: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`
  - LLM & Embeddings: `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `FALLBACK_LLM_PROVIDER`, `FALLBACK_LLM_API_KEY`, `FALLBACK_LLM_MODEL`, `FALLBACK1_API_KEY`, `FALLBACK2_API_KEY`, `FALLBACK3_API_KEY`, `RATE_LIMIT_FALLBACK_MODEL`, `EMBEDDING_API_KEY`, `EMBEDDING_MODEL`
  - Observability & Metrics: `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`, `LANGSMITH_TRACING`, `AUDIT_LOG_FILE`, `MANUAL_BASELINE_SECONDS`
  - Razorpay: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
  - Web Push & Daily Summary Cron (V1): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `DAILY_SUMMARY_CRON` (default `0 21 * * *`)
- **Frontend (`frontend/.env.local` from `frontend/.env.example`):**
  - `NEXT_PUBLIC_API_BASE_URL` (e.g., `http://localhost:8080`)
  - `NEXT_PUBLIC_USE_MOCKS` (`false` for live backend, `true` for offline mock mode)

---

## Setup & Running Locally

### 1. Database Setup (Supabase SQL Editor)

Ensure base tables (`backend/db/schema.sql`) and `product_alias` exist, then apply the migration files in `backend/sql/proposed/` in order:

1. `backend/sql/proposed/audit_events.sql`
2. `backend/sql/proposed/b2_products_search_and_soft_delete.sql`
3. `backend/sql/proposed/policy_chunks.sql`
4. `backend/sql/proposed/b4_orders_and_atomic_stock.sql`
5. `backend/sql/proposed/b5_complaints_returns_approvals.sql`
6. `backend/sql/proposed/auth_users_and_roles.sql` (adds `role`, `email`, `auth_user_id` to `public.users` + owner admin promotion SQL)
7. `backend/sql/proposed/isolation_and_rls.sql` & `backend/sql/proposed/refunds_and_order_expiry.sql`
8. `backend/sql/proposed/notifications_and_analytics.sql` (`notifications`, `push_subscriptions`, `daily_summaries`, `archived_at`, `products.category`, `returns.quantity`)

### 2. Backend Setup (`http://localhost:8080`)

```bash
cd backend
npm install
cp .env.example .env   # then populate values

# Seed demo store (Asha Traders: 22 products, 4 users) & multilingual aliases
npm run seed
npm run seedAliase

# Embed & ingest company policy markdown docs for Hybrid RAG
npm run rag:ingest

# Start backend
npm start              # or `npm run dev` with nodemon
```

Verify health:

```bash
curl http://localhost:8080/api/health
```

### 3. Frontend Setup (`http://localhost:3000`)

```bash
cd frontend
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_API_BASE_URL=http://localhost:8080 and NEXT_PUBLIC_USE_MOCKS=false
npm run dev
```

*(To preview UI flows without a running backend, run `NEXT_PUBLIC_USE_MOCKS=true npm run dev`.)*

---

## Testing Razorpay Test Mode Checkout

In Razorpay Test Mode (`rzp_test_` keys), **do not scan the UPI QR code with a real UPI app** (GPay/PhonePe). Inside the Razorpay Checkout popup:
- **UPI:** Switch to **Pay using UPI ID / Mobile Number** and enter `success@razorpay` (to succeed) or `failure@razorpay` (to test failure).
- **Card / Netbanking:** Enter a Razorpay test card (any future expiry and any CVV) or select a test bank and click **Success** on Razorpay's simulated authorization screen.

---

## Verification & Test Commands

### Backend (`cd backend`)
```bash
npm run test:unit    # Offline unit tests (node --test tests/unit.test.js)
npm run test:b2      # Product & alias fuzzy search tests
npm run test:b3      # Agent graph & hybrid RAG tests
npm run test:b4      # Order creation, Razorpay signature, atomic stock & PDF invoice tests
npm run test:b5      # Admin dashboard, approvals, complaints, IST summary & metrics tests
npm run test:v1      # V1 notifications, analytics, IST summary idempotency, bulk/restore & cleanup tests
npm run e2e          # End-to-end demo scenarios (happy path, OOS, complaint/return, admin, isolation, V1)
```

### Frontend (`cd frontend`)
```bash
npm run lint                   # ESLint check
npm run build                  # Production Next.js build
node scripts/smoke.mjs         # Live smoke test against running backend
node scripts/contract-check.mjs # Checks Section 7 REST endpoints for both roles
```

---

## Demo Scenarios

1. **Hinglish Order → Payment → Invoice:** Switch role to `Customer` -> ask *"2 kg chawal aur 1 box pen chahiye"* -> confirm quote -> pay with `success@razorpay` -> download PDF invoice -> verify stock decreased.
2. **Error Recovery:** Ask for an out-of-stock item (*"Kidney beans"*) or ambiguous query -> agent clarifies/offers alternatives cleanly.
3. **Complaint & Return:** Report a damaged item in an order -> agent checks policy (`search_policy`), files complaint / escalates return -> switch role to `Admin` in `/approvals` and `/dashboard` to approve or reply.
4. **Owner Ops:** Check low-stock alerts (`Black Gram`, `Cumin seeds`, `Ball Pen Box`), restock with confirmation, view IST daily summary, efficiency metrics, and live audit events (`/audit`).
