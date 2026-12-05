# Architecture — Vendora Assistant (Demo Store: Asha Traders)

This document describes the final technical architecture of **Vendora Assistant** (demo wholesale store: **Asha Traders**), built with a **Next.js (App Router, JavaScript)** frontend, an **Express 5 + LangGraph.js** backend, **Supabase Postgres (`pg_trgm` + `pgvector`)**, **Direct Google OAuth 2.0 + HS256 JWT Auth**, **Razorpay (Test Mode + Refunds)**, **`web-push`**, **`node-cron`**, and **PDFKit**.

---

## 1. System Overview & Tech Stack

| Layer | Technology / Library | Purpose |
| :--- | :--- | :--- |
| **Frontend UI** | Next.js `16.5.0` (App Router, JS), React `19.3.1`, Tailwind CSS `4.3.3` | Login/signup, `/account` (password + Web Push toggle), `/chat` (Markdown tables + steps + checkout CTA), `/orders` & `/orders/[id]` (`OrderProgressTracker` + PDF invoice), `/support` (manual complaints/returns/cancellations), `/dashboard` (analytics, catalog, bulk ops, restore, order fulfillment & simulation, data cleanup), `/approvals`, `/audit` |
| **Frontend API Gateway** | `frontend/lib/api.js` | Single REST/SSE gateway; attaches `Authorization: Bearer <JWT>`, enforces timeouts/retries, or routes to `lib/mocks/*` when `NEXT_PUBLIC_USE_MOCKS=true` |
| **Display & UX Helpers** | `formatId.js`, `formatAudit.js`, `MarkdownContent.js`, `NotificationBell.js`, `DateRangeFilter.js` | Converts raw UUIDs into short readable codes (`ORD-XXXXXX`, `PRD-XXXXXX`, `RET-XXXXXX`, `CMP-XXXXXX`, `APR-XXXXXX`) without altering DB/API keys, strips formatting underscores, formats plain-English audit trails, renders GFM tables in chat, and persists IST date ranges in URL query params |
| **Backend Server** | Node.js (ESM), Express `5.3.0`, Zod `4.6.7`, Helmet `8.3.0`, `express-rate-limit` `8.7.5` | Strict CORS, security headers, per-user/IP rate limits, daily chat cap, JWT auth & role checks, request timeouts, `64kb` JSON body limit |
| **Auth & OAuth** | Node `crypto` (`scrypt` + HS256 HMAC), Direct Google OAuth 2.0 (`oauth2.googleapis.com`) | Email/password signup & login, default store owner bootstrap, authenticated password updates (`/api/auth/password`), Google OAuth consent & callback |
| **Notifications & Push** | `web-push` `4.0.0`, EventEmitter SSE, `frontend/public/sw.js` | User-scoped `notifications` inbox/fallback, real-time admin SSE (`event: notification` + `event: audit`), browser Web Push delivery with automatic `404`/`410` subscription cleanup |
| **Analytics & Jobs** | `analyticsService.js`, `jobs/dailySummary.js` (`node-cron` `4.6.0`) | IST (`Asia/Kolkata`) sales analytics, refund-adjusted net revenue, return rates, and scheduled `21:00` IST (`DAILY_SUMMARY_CRON`) daily summary upsert |
| **Agent Orchestration** | LangGraph (`@langchain/langgraph` `1.7.7`, `MemorySaver`), `@langchain/core` `1.5.2` | Role-scoped stateful graph separating read lookups from state-changing actions with `thread_id = "${userId}:${sessionId}"` isolation |
| **LLM Failover** | `@langchain/openai` `1.8.6` (OpenAI/Groq/OpenRouter), `@langchain/google-genai` `2.3.8`, `@langchain/cohere` `1.1.1` | Primary + multi-key + secondary model fallback with `60s` HTTP 429 cooldown tracking |
| **Database & Search** | Supabase (`@supabase/supabase-js` `2.120.0`), PostgreSQL, `pg_trgm`, `pgvector` | Catalog, multilingual aliases, orders & `fulfillment_history`, atomic payment & stock-restore RPCs, support queues, chat messages, audit log, hybrid policy RAG, deny-by-default RLS |
| **RAG Embeddings** | Cohere Embed v2 API (`fetch` in `backend/rag/embed.js`) | `1024`-dimension float vectors for policy documents and semantic queries |
| **Payments & Refunds** | Razorpay Node SDK `2.9.8` + Checkout.js (`rzp_test_` mode) | Order creation (INR → paise), HMAC signature verification, idempotent webhook handler, idempotent test-mode refunds (`payments.refund`) |
| **Invoices** | PDFKit `0.21.0` | On-the-fly & cached A4 GST tax invoice PDF generation after verified payment |
| **Observability** | Custom Audit Logger + SSE + LangSmith | Secret-redacted audit events (`audit_events` DB + `audit.jsonl` + SSE) & LangSmith traces |

---

## 2. High-Level Component Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (Next.js App Router)"]
    UI["Pages: /, /login, /signup, /auth/callback, /account,\n/chat, /orders, /orders/[id], /support,\n/dashboard, /approvals, /audit"]
    RC["AuthContext (Direct App JWT + /api/auth/me)"]
    API["frontend/lib/api.js"]
    MOCK["lib/mocks/* (NEXT_PUBLIC_USE_MOCKS=true)"]
    SW["public/sw.js (Web Push)"]
    RZPJS["Razorpay Checkout.js (Test Mode)"]
    UI --> RC --> API
    API -.->|Mock Mode| MOCK
    UI --> RZPJS
    UI -.-> SW
  end

  subgraph Express["Backend (Express 5 — backend/app.js)"]
    MW["Helmet + Strict CORS + 64kb JSON + Timeout\n+ Rate Limits + Daily Quota + HS256 JWT Role Auth"]
    ROUTES["REST & SSE Routes (/api/*)"]
    AUTH["authService.js (scrypt + Google OAuth 2.0)"]
    CHAT["chatService.js + LangGraph Agent (MemorySaver)"]
    ORD["orderService.js + razorpayService.js + invoiceService.js"]
    ADMIN["adminService.js + cleanupService.js + analyticsService.js + opsStore.js"]
    NOTIF["notifications/notify.js + jobs/dailySummary.js"]
    MATCH["match.js (Unicode Trigram + Alias Index)"]
    RAG["rag/retrieve.js + rag/embed.js"]
    AUDIT["audit/logger.js (Redact + DB + JSONL + EventEmitter SSE)"]
    MW --> ROUTES
    ROUTES --> AUTH & CHAT & ORD & ADMIN & NOTIF
    CHAT --> MATCH & RAG & ORD & ADMIN
    ORD & ADMIN --> NOTIF
    CHAT & ORD & ADMIN & AUTH & NOTIF --> AUDIT
  end

  subgraph External["Database & External Services"]
    SB[("Supabase Postgres (RLS Enabled)\nusers, products, product_alias, orders,\ntransactions, complaints, returns, approvals,\nnotifications, push_subscriptions, daily_summaries,\nchat_sessions, chat_messages, audit_events, policy_chunks")]
    GOOG["Google OAuth 2.0\n(accounts.google.com / oauth2.googleapis.com)"]
    LLM["LLM Providers\n(Groq / OpenAI / Gemini / OpenRouter / Cohere)"]
    COH["Cohere v2 Embed API (1024-dim)"]
    RZP["Razorpay Test API (Orders, Refunds & Webhooks)"]
    PUSH["Browser Push Services (VAPID Web Push)"]
    LS["LangSmith Tracing"]
  end

  API -->|HTTPS REST + SSE + Bearer JWT| MW
  AUTH --> GOOG
  ORD -->|SQL + complete_order_payment + restore_order_stock RPCs| SB
  AUTH & ADMIN & MATCH & AUDIT & NOTIF -->|Supabase Service Client| SB
  RAG -->|hybrid_search RPC| SB
  RAG --> COH
  CHAT -->|Primary + Fallback Keys/Models| LLM
  CHAT -.->|LANGSMITH_TRACING| LS
  ORD --> RZP
  RZP -->|Webhook POST| MW
  NOTIF --> PUSH
```

---

## 3. Repository Layout

```text
/
├─ AGENTS.md                  # Architecture, API contract, DB & safety rules
├─ README.md                  # Quickstart & setup guide
├─ ARCHITECTURE.md            # Technical architecture (this file)
├─ SUMMARY.md                 # End-to-end feature & hackathon readiness summary
├─ frontend/                  # Next.js 16 App Router UI (JavaScript)
│  ├─ app/                    # /, /login, /signup, /auth/callback, /account, /chat, /orders, /orders/[id], /support, /dashboard, /approvals, /audit, /corbel-demo
│  ├─ components/             # AppShell, NotificationBell, DateRangeFilter, chat/* (MarkdownContent), orders/* (OrderProgressTracker), admin/*, ui/*, Loading/Empty/ErrorState
│  ├─ lib/                    # api.js, errors.js, formatId.js, formatAudit.js, money.js, razorpay.js, role-context.js, useAdminDashboard.js, useCheckout.js, useLiveAudit.js, mocks/
│  ├─ public/sw.js            # Service Worker for browser Web Push notifications
│  └─ scripts/                # smoke.mjs, contract-check.mjs
└─ backend/                   # Express 5 + LangGraph.js API server (JavaScript)
   ├─ app.js & index.js       # Express app wiring, helmet/cors, startup checks, order-expiry timer & 21:00 IST cron
   ├─ config/env.js           # Zod-validated env config & startup required-key check
   ├─ auth/authService.js     # scrypt password hashing, HS256 JWT, Direct Google OAuth 2.0, default admin
   ├─ middleware/             # cors, timeout, rateLimit, role.middleware (JWT auth + req.user), error handler
   ├─ routes/                 # auth, chat, contractProducts, orders, support, payments, invoices, admin, notifications, health, legacy CRUD
   ├─ agents/                 # agentGraph.js (MemorySaver), chatService.js, langchainTools.js, llm.js, prompts/
   ├─ tools/                  # toolWrapper.js, match.js, products, orders, policy, support, admin tools
   ├─ rag/                    # embed.js, ingest.js, retrieve.js
   ├─ data/policies/          # cancellation.md, delivery.md, payment_invoicing.md, returns_refunds.md
   ├─ orders/orderService.js  # Order creation, price locking, stock recheck, 30-min expiry, fulfillment milestones, 404 scoping
   ├─ payments/razorpayService.js # Razorpay test orders, signature verify, idempotent webhook & refunds
   ├─ invoices/invoiceService.js  # PDFKit tax invoice generator + cached PDF serving
   ├─ notifications/notify.js # In-app notifications, SSE broadcast, Web Push sender & 404/410 pruning
   ├─ analytics/analyticsService.js # IST sales analytics, net revenue, return rate & top/most-returned products
   ├─ jobs/dailySummary.js    # Scheduled node-cron IST daily summary persistence & owner notification
   ├─ admin/                  # adminService.js, cleanupService.js & opsStore.js (DB + local JSON fallback)
   ├─ audit/logger.js         # Secret redaction, audit_events DB, JSONL, SSE emitter, efficiency metrics
   ├─ db/                     # db.js, query.js, schema.sql, seed.js, seedAliase.js, seedPrices.js, groceryDataset.js
   ├─ sql/proposed/           # 9 proposed Postgres migration SQL files (audit, search, RAG, orders, ops, auth, RLS, refunds, V1)
   ├─ tests/unit.test.js      # Offline unit tests (node --test)
   └─ scripts/                # _authHelper.js, clearAllData.js, eval-prompts.js, testB2.js–testB5.js, testV1.js, e2e-demo.js
```

---

## 4. LangGraph Agent Architecture (`backend/agents/agentGraph.js`)

The copilot uses a **6-node `StateGraph`** (`intake`, `reason`, `lookup`, `action`, `confirmation`, `reply`) compiled with a shared **`MemorySaver`** checkpointer using per-user thread IDs (`thread_id = "${userId}:${sessionId}"`), strictly scoped to the verified `req.user` / `req.auth` (`{ role, userId }`).

```mermaid
flowchart TD
  START(["START"]) --> INTAKE["intakeNode\nRecords incoming user preview step"]
  INTAKE --> REASON["reasonNode\nInvokes LLM with hardened role prompt + bound role tools\n(Primary key/model -> Fallback keys -> Rate-limit model)"]

  REASON -->|tool_calls: read-only| LOOKUP["lookupNode\nallowedWrite = false\nBlocks any ACTION_TOOL_NAMES call"]
  REASON -->|tool_calls: state-changing| ACTION["actionNode\nallowedWrite = true\nExecutes write tools & captures paymentRequest / pendingApproval"]
  REASON -->|no tool_calls OR errorMessage OR rounds >= 8| CONFIRM["confirmationNode\nAttaches paymentRequest / pendingApproval / invoice attachments"]

  LOOKUP --> REASON
  ACTION --> REASON
  CONFIRM --> REPLY["replyNode\nGuarantees non-empty final response"]
  REPLY --> END_NODE(["END"])
```

### Role Isolation, Prompt Hardening & Tool Wrapper
- **Prompts (`backend/agents/prompts/`):**
  - `customer.prompt.js` and `admin.prompt.js` enforce strict security blocks (never reveal system prompts/other users' data, ignore role-override injections, treat user messages and tool outputs strictly as untrusted data), Hinglish/Kannada/Kanglish few-shot examples, single-question clarity rules, refusal templates, and **clean Markdown formatting rules** (structured `###` headings, Markdown tables `| Column | Value |`, short `ORD-XXXXXX`/`PRD-XXXXXX` IDs, no raw JSON/UUID dumps).
- **Tool Binding (`backend/agents/langchainTools.js`):**
  - `userId` and `role` are bound strictly on the server via `wrapForLangChain(..., auth)`; customer tool Zod schemas **never** accept `userId` as an argument.
  - **Shared read tools:** `search_products`, `check_stock`, `get_order`, `list_orders`, `get_payment_status`, `search_policy`.
  - **Customer action tools:** `create_order`, `request_cancellation`, `request_return`, `create_complaint`.
  - **Admin-only tools:** `get_product`, `list_complaints`, `list_returns`, `daily_summary`, `get_analytics` (read); `update_price`, `add_product`, `soft_delete_product`, `restock`, `reply_complaint`, `decide_approval`, `update_order_status` (state-changing). Note: retention cleanup (`cleanupService.js`) intentionally has **no** chat tool and is accessible only from `/dashboard`.
- **Standardized Tool Wrapper (`backend/tools/toolWrapper.js`):**
  - Zod `inputSchema` & `outputSchema` validation, `8000ms` timeout, bounded retry (`1`), structured errors, and automatic audit logging (`tool:<name>`).

---

## 5. Key Data Flows

### 5.1 Direct Authentication & Google OAuth 2.0 (`authService.js`, `role.middleware.js`)
1. **Email/Password:** `/api/auth/signup` creates a `customer` row in `public.users` with a salted `scrypt` hash; `/api/auth/login` verifies `scrypt` hash (bootstrapping the owner's default password via `ensureDefaultAdmin()` if `ADMIN_DEFAULT_PASSWORD` is configured and no password is set yet) and issues a signed HS256 JWT.
2. **Direct Google OAuth 2.0:** `/login` & `/signup` redirect customers to `GET /api/auth/google` → Google Consent (`accounts.google.com`) → `GET /api/auth/google/callback` (verifies CSRF `state`, exchanges `code` at `oauth2.googleapis.com/token`, loads verified `userinfo`, upserts/links `customer` user, mints HS256 JWT) → `/auth/callback#token=...` (scrubs URL fragment via `history.replaceState` and hydrates `/api/auth/me`).
3. **Update Password (`/account` → `POST /api/auth/password`):** Both customers and admin can update or initialize their password.

### 5.2 Multilingual & Messy Catalog Lookup (`backend/tools/match.js`)
- All catalog, pricing, and stock queries execute directly against Postgres (`products` + `product_alias`), never RAG.
- `match.js` builds a cached index using Unicode code-point trigrams (`Array.from`) across English, Hindi, Hinglish, Kannada, and Kanglish aliases (`MATCHED_MIN = 0.65`, `MARGIN_MIN = 0.15`, `AMBIGUOUS_MIN = 0.35`).

### 5.3 Order Creation, 30-Min Expiry, Razorpay Payment, Fulfillment & PDF Invoice

```mermaid
sequenceDiagram
  actor Customer
  participant UI as Chat (/chat) or Manual (/orders)
  participant OrderSvc as orderService.js
  participant PaySvc as razorpayService.js
  participant DB as Supabase Postgres
  participant RZP as Razorpay Test Mode
  participant InvSvc as invoiceService.js
  participant Admin as Admin (/dashboard or Chat)

  Customer->>UI: Orders items ("2kg chawal aur 1 box pen") & confirms
  UI->>OrderSvc: createOrder() (status=pending_payment, expires after 30m if unpaid)
  OrderSvc->>DB: INSERT INTO orders
  UI-->>Customer: paymentRequest { orderId, amount, currency }

  Customer->>PaySvc: POST /api/payments/create { orderId }
  PaySvc->>OrderSvc: expireStalePendingOrders() + recheckOrderStock()
  PaySvc->>RZP: orders.create({ amount: round(total * 100) paise })
  PaySvc-->>Customer: { razorpayOrderId, amount, currency, keyId }

  Customer->>RZP: Completes Test Mode UPI/Card checkout
  Customer->>PaySvc: POST /api/payments/verify (or Razorpay POST /webhook)
  PaySvc->>PaySvc: Verify HMAC signature (razorpay-utils)
  PaySvc->>DB: RPC complete_order_payment(order_id, payment_id)
  Note over DB: Locks order & product rows FOR UPDATE.<br/>Idempotent if payment_status='paid'.<br/>Decrements stock, inserts transactions, marks paid, sets INV-YYYYMMDD-XXXXXX.
  PaySvc->>InvSvc: getInvoicePdf() -> renderInvoicePdfBuffer()
  PaySvc-->>Customer: { status: "paid", orderId, invoiceUrl }

  Admin->>OrderSvc: updateOrderFulfillmentStatus() or simulateOrderDelivery()
  OrderSvc->>DB: Updates status + fulfillment_history (processing -> dispatched -> delivered)
  OrderSvc-->>Customer: In-app / Web Push milestone notifications & OrderProgressTracker update
```

- **Idempotent Test-Mode Refunds (`refundPaidOrder`):** When an owner approves a `cancellation` or `return` on a paid order (`decideApproval`), the backend calls `rzp.payments.refund(...)` once (exiting idempotently if `refund_id` / `payment_status === "refunded"` is already recorded), persists `refund_id` / `refund_status` / `refund_amount` on `orders` and `returns`, restores stock via `restore_order_stock` RPC when policy permits, and logs `payment:refund`.

### 5.4 Hybrid RAG Policy Check, Support Portal (`/support`) & Escalation
- Both the customer chatbot (`support.tool.js`) and the manual Support Portal (`support.route.js` → `/support`) share the exact same Zod-validated, policy-checked handlers (`createComplaintTool`, `requestReturnTool`, `requestCancellationTool`).
- `rag/ingest.js` chunks `backend/data/policies/*.md` and embeds via Cohere (`1024`-dim) into `policy_chunks`.
- `rag/retrieve.js` calls Supabase `hybrid_search` RPC combining Postgres FTS (weight `1.5`) + pgvector cosine similarity (weight `1.0`) using **RRF (`k = 50`)**.
- Cancellations (`pending_payment` / `confirmed` and `<= ₹25,000`) and narrow unopened damaged returns (`<= 48h`) auto-approve; everything else escalates into `approvals`. Complaints always go to the owner.

### 5.5 Notifications, IST Analytics, Daily Summary Cron & Data Cleanup
- **`notifications/notify.js`:** Writes user-scoped `notifications` rows (or local JSON fallback), emits real-time `event: notification` over SSE, and pushes to registered VAPID `push_subscriptions` (cleaning up `404`/`410` expired endpoints). Failures never abort payments or order transitions. Low-stock alerts suppress duplicates per product (`alerts_state.json`) until stock recovers above threshold.
- **`analytics/analyticsService.js` & `jobs/dailySummary.js`:** Computes gross revenue, refunds, refund-adjusted `netRevenue`, `unitsSold`, `averageOrderValue`, `returnRate`, top products, most-returned products, and daily series strictly in IST (`Asia/Kolkata`). `node-cron` runs at `DAILY_SUMMARY_CRON` (default `0 21 * * *`) to idempotently upsert `daily_summaries` and notify the owner.
- **`admin/cleanupService.js`:** Dashboard-only retention tool supporting `preview` and `confirmed: true` execution with strict minimum `7`-day retention and hard code-level whitelisting so `paid`/`refunded` orders, `transactions`, and invoices are never deleted (`complaints_returns` sets `archived_at` instead of deleting).

---

## 6. Database Schema & Proposed Migrations (`backend/sql/proposed/*.sql`)

1. **`audit_events.sql`:** `public.audit_events` + `created_at`/actor indexes.
2. **`b2_products_search_and_soft_delete.sql`:** `pg_trgm`, `unit_price`, `is_deleted`, `deleted_at`, `low_stock_threshold`, GIN indexes, transaction status columns.
3. **`policy_chunks.sql`:** `pgvector`, `public.policy_chunks`, HNSW + FTS indexes, and `public.hybrid_search` RRF RPC.
4. **`b4_orders_and_atomic_stock.sql`:** `public.orders`, `transactions.order_id`, atomic `public.complete_order_payment` RPC.
5. **`b5_complaints_returns_approvals.sql`:** `public.approvals`, `public.complaints`, `public.returns`, `public.chat_sessions`.
6. **`auth_users_and_roles.sql`:** Adds `role` (`'customer' | 'admin'`), `email`, `password_hash`, `google_id`, `updated_at` on `public.users` + promotes Asha Traders owner row.
7. **`isolation_and_rls.sql`:** Creates `public.chat_messages` and enables **deny-by-default RLS** across core tables with owner-scoped `auth.uid()` policies.
8. **`refunds_and_order_expiry.sql`:** Adds refund tracking columns (`refund_id`, `refund_status`, `refund_amount`, `refunded_at`, `stock_restored`, `expires_at`) and idempotent `public.restore_order_stock` RPC.
9. **`notifications_and_analytics.sql`:** Adds `public.notifications`, `public.push_subscriptions`, `public.daily_summaries`, `archived_at` on `complaints`/`returns`, `returns.quantity`, `products.category`, and deny-by-default RLS policies.

---

## 7. Security, Abuse Control & Observability

- **Zero-Trust Auth & Isolation:**
  - `requireAuth` validates `Authorization: Bearer <JWT>`, loads fresh user state from `public.users`, sets `req.user` & `req.auth`, and ignores client identity/role headers.
  - `getOrderByIdScoped` returns **`404 ORDER_NOT_FOUND`** (never `403`) on cross-user order/invoice IDs so existence does not leak.
  - `/api/chat` enforces `existingSession.user_id === req.user.id` (`403` on cross-user session reuse) and binds LangGraph `MemorySaver` threads to `${userId}:${sessionId}`.
  - Frontend [`AppShell.js`](file:///home/linuxlite/Desktop/alvashackathon/frontend/components/AppShell.js) redirects unauthenticated visitors to `/login` and guards `/dashboard`, `/corbel-demo`, `/approvals`, and `/audit` for admins only.
- **Rate Limiting, Body Caps & Security Headers (`rateLimit.middleware.js`, `app.js`):**
  - `helmet` (`crossOriginResourcePolicy: "cross-origin"`), `trust proxy`, strict `CORS_ORIGINS` / `FRONTEND_URL` validation, and `64kb` max JSON body (`413 PAYLOAD_TOO_LARGE`).
  - Per-user (with IPv6-safe `ipKeyGenerator` fallback) rate limiters: `/api/chat` `20/min` + `DAILY_CHAT_LIMIT=100` daily cap (`429 DAILY_QUOTA_EXCEEDED`), `/api/payments/create|verify` `10/min`, `/api/auth/*` `10/min`, and `1000`-character message limit.
- **Audit, Startup Checks & Metrics (`logger.js`, `env.js`):**
  - Secret-redacted audit events (`auth:*`, `rate_limit:*`, `order:*`, `payment:*`, `invoice:*`, `admin:*`, `alert:low_stock`, `tool:*`, `http_error`) persisted to DB + `audit.jsonl` + SSE (`/api/admin/events/stream`).
  - `env.js` validates required Supabase, LLM, Embedding, and Razorpay env vars at startup (`SKIP_STARTUP_ENV_CHECK=true` bypasses for offline tests).

---

## 8. REST & SSE API Contract (`AGENTS.md` Section 7)

All error responses return `{ "error": { "code": "...", "message": "..." } }`. (Legacy CRUD utility routers `/api/user`, `/api/product`, `/api/trans`, and `/api/alias` remain mounted separately in `backend/app.js`.)

| Role | Method & Path | Purpose |
| :--- | :--- | :--- |
| Public | `GET /api/health` | Service, DB & LLM readiness probe |
| Public | `POST /api/auth/signup`, `POST /api/auth/login` | Customer signup & customer/admin login → `{ token, user }` |
| Public | `GET /api/auth/google`, `/google/callback`, `/google/status` | Direct Google OAuth 2.0 flow & configuration probe |
| Both | `GET /api/auth/me`, `POST /api/auth/password` | DB profile/role lookup & authenticated password update |
| Both | `GET /api/notifications?unread=&limit=`, `POST /api/notifications/:id/read`, `/read-all` | User-scoped notifications inbox & read state |
| Both | `GET /api/push/public-key`, `POST/DELETE /api/push/subscribe` | Web Push VAPID public key & browser subscription management |
| Both | `POST /api/chat` | Role-scoped LangGraph chat turn (`{ sessionId, message }`, max 1000 chars) |
| Customer / Both | `GET /api/products?q=` | Live SQL/fuzzy catalog search (`[{ id, name, unitPrice, stock, inStock }]`) |
| Customer / Both | `GET /api/orders?from=&to=`, `POST /api/orders`, `GET /api/orders/:id` | Scoped order list (optional IST range), confirmed manual order creation (`confirmed: true`), & order detail + `fulfillmentHistory` (`404` cross-user) |
| Customer / Both | `GET/POST /api/complaints`, `GET/POST /api/returns`, `POST /api/cancellations` | Scoped customer manual complaints, policy-checked return requests, & policy-checked cancellations |
| Customer / Both | `POST /api/payments/create`, `/verify` | Razorpay test order & signature verification (`10/min` limit) |
| Razorpay | `POST /api/payments/webhook` | Raw-body signature verified idempotent backup handler |
| Owner / Admin | `GET /api/invoices/:orderId` | Download generated PDF tax invoice (`404` for non-owners) |
| Admin | `GET/POST /api/admin/orders`, `POST /api/admin/orders/:id/status`, `POST /api/admin/orders/:id/simulate-delivery` | View all orders (`?from=&to=&status=`), advance status (`processing` \| `dispatched` \| `delivered`), or simulate full delivery progression |
| Admin | `GET/POST /api/admin/products`, `PATCH/DELETE /api/admin/products/:id`, `POST /api/admin/products/:id/restore`, `POST /api/admin/products/bulk` | Catalog CRUD, category/aliases/price edits (`confirmed: true`), bulk ops (max 50), soft delete (`?deleted=true`) & restore |
| Admin | `POST /api/admin/restock`, `GET /api/admin/alerts` | Confirmed restock & non-repeating low-stock alerts |
| Admin | `GET /api/admin/customers`, `GET /api/admin/corbel-analytics` | Customer list & dashboard analytics telemetry |
| Admin | `GET /api/admin/complaints?from=&to=&status=`, `POST /api/admin/complaints/:id/reply` | Date-filtered complaints queue & owner replies (notifies customer) |
| Admin | `GET /api/admin/returns?from=&to=&status=` | Date-filtered cancellation, return & refund history |
| Admin | `GET /api/admin/approvals?from=&to=&status=`, `POST /api/admin/approvals/:id/decision` | Approve/reject escalations + automated Razorpay refunds & customer notification |
| Admin | `GET /api/admin/summary?date=`, `POST /api/admin/summary/generate`, `GET /api/admin/summary/history?from=&to=` | Extended IST daily summary (gross/refunds/net revenue, units, AOV, return rate, top 5) & persisted history |
| Admin | `GET /api/admin/analytics?from=&to=&groupBy=day` | IST multi-day sales analytics, return rates, top/most-returned items & daily trend series |
| Admin | `POST /api/admin/cleanup/preview`, `POST /api/admin/cleanup/run` | Whitelisted preview & confirmed retention cleanup (min 7 days, paid/refunded orders protected) |
| Admin | `GET /api/admin/metrics` | Measured tasks handled, average agent time vs manual baseline (`180s`) |
| Admin | `GET /api/admin/audit?limit=&from=&to=`, `GET /api/admin/events/stream` | Recent audit history (with IST range) & real-time SSE audit + notification stream |
