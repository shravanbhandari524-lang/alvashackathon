# Architecture — Operations Copilot for Indian Micro & Small Businesses

This document describes the technical architecture of the **Asha Traders Operations Copilot**, built with a **Next.js (App Router, JavaScript)** frontend, an **Express + LangGraph.js** backend, **Supabase Postgres (`pg_trgm` + `pgvector`)**, **Razorpay (Test Mode)**, and **PDFKit**.

---

## 1. System Overview & Tech Stack

| Layer | Technology / Library | Purpose |
| :--- | :--- | :--- |
| **Frontend UI** | Next.js `16.5.0` (App Router, JS), React `19.3.1`, Tailwind CSS `4.3.3` | Customer chat, order/checkout UI, admin dashboard, approvals queue, live audit viewer |
| **Frontend API Gateway** | `frontend/lib/api.js` | Single REST/SSE gateway; sends `Authorization: Bearer <JWT>`, enforces timeouts/retries, or routes to `lib/mocks/` when `NEXT_PUBLIC_USE_MOCKS=true` |
| **Backend Server** | Node.js (ESM), Express `5.3.0`, Zod `4.6.7` | Role enforcement middleware, request timeouts, REST + SSE routes, error normalization |
| **Agent Orchestration** | LangGraph (`@langchain/langgraph` `1.7.7`), `@langchain/core` `1.5.2` | 6-node role-scoped stateful graph separating read lookups from state-changing actions |
| **LLM Failover** | `@langchain/openai` `1.8.6` (OpenAI/Groq/OpenRouter), `@langchain/google-genai` `2.3.8`, `@langchain/cohere` `1.1.1` | Primary + multi-key/multi-model fallback with 60s HTTP 429 cooldown tracking |
| **Database & Search** | Supabase (`@supabase/supabase-js` `2.120.0`), PostgreSQL, `pg_trgm`, `pgvector` | Catalog, aliases, orders, atomic payment RPC, operational queues, audit log, hybrid policy RAG |
| **RAG Embeddings** | Cohere Embed v2 API (`fetch` in `backend/rag/embed.js`) | `1024`-dimension float vectors for policy documents and semantic policy queries |
| **Payments** | Razorpay Node SDK `2.9.8` + Checkout.js (`rzp_test_` mode) | Order creation (rupees → paise), HMAC signature verification, idempotent webhook handler |
| **Invoices** | PDFKit `0.21.0` | On-the-fly & cached A4 GST tax invoice generation after verified payment |
| **Observability** | Custom Audit Logger + SSE + LangSmith | Secret-redacted audit events (`audit_events` DB + `audit.jsonl` + SSE) & LangSmith traces |

---

## 2. High-Level Component Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (Next.js App Router)"]
    UI["Pages: /login, /signup, /chat, /orders, /dashboard, /approvals, /audit"]
    RC["AuthContext (Direct App JWT + /api/auth/me)"]
    API["frontend/lib/api.js"]
    MOCK["lib/mocks/* (NEXT_PUBLIC_USE_MOCKS=true)"]
    RZPJS["Razorpay Checkout.js (Test Mode)"]
    UI --> RC --> API
    API -.->|Mock Mode| MOCK
    UI --> RZPJS
  end

  subgraph Express["Backend (Express 5 — backend/app.js)"]
    MW["CORS + JSON RawBody + Request Timeout + Role Auth"]
    ROUTES["REST & SSE Routes (/api/*)"]
    CHAT["chatService.js + LangGraph Agent"]
    ORD["orderService.js + razorpayService.js + invoiceService.js"]
    ADMIN["adminService.js + opsStore.js"]
    MATCH["match.js (Unicode Trigram + Alias Index)"]
    RAG["rag/retrieve.js + rag/embed.js"]
    AUDIT["audit/logger.js (Redact + DB + JSONL + EventEmitter SSE)"]
    MW --> ROUTES
    ROUTES --> CHAT
    ROUTES --> ORD
    ROUTES --> ADMIN
    CHAT --> MATCH
    CHAT --> RAG
    CHAT --> ORD
    CHAT --> ADMIN
    CHAT & ORD & ADMIN --> AUDIT
  end

  subgraph External["Database & External Services"]
    SB[("Supabase Postgres\nusers, products, product_alias,\norders, transactions, complaints,\nreturns, approvals, audit_events,\nchat_sessions, policy_chunks")]
    LLM["LLM Providers\n(Groq / OpenAI / Gemini / OpenRouter / Cohere)"]
    COH["Cohere v2 Embed API (1024-dim)"]
    RZP["Razorpay Test API & Webhooks"]
    LS["LangSmith Tracing"]
  end

  API -->|HTTPS REST + SSE| MW
  ORD -->|SQL & complete_order_payment RPC| SB
  ADMIN & MATCH & AUDIT -->|Supabase SDK| SB
  RAG -->|hybrid_search RPC| SB
  RAG --> COH
  CHAT -->|Primary + Fallback Keys/Models| LLM
  CHAT -.->|LANGSMITH_TRACING| LS
  ORD --> RZP
  RZP -->|Webhook POST| MW
```

---

## 3. Repository Layout

```text
/
├─ AGENTS.md                  # Architecture, API contract, DB & safety rules
├─ README.md                  # Quickstart & setup guide
├─ ARCHITECTURE.md            # Technical architecture (this file)
├─ SUMMARY.md                 # End-to-end feature & hackathon readiness summary
├─ frontend/                  # Next.js App Router UI (JavaScript)
│  ├─ app/                    # /, /chat, /orders, /orders/[id], /dashboard, /approvals, /audit
│  ├─ components/             # AppShell (route guards), chat/*, orders/*, admin/*, Loading/Empty/ErrorState
│  ├─ lib/                    # api.js, supabase.js, errors.js, money.js, razorpay.js, role-context.js, hooks, mocks/
│  └─ scripts/                # smoke.mjs, contract-check.mjs
└─ backend/                   # Express + LangGraph.js API server (JavaScript)
   ├─ app.js & index.js       # Express app wiring & server entry
   ├─ config/env.js           # Zod-validated environment configuration
   ├─ middleware/             # cors, timeout, Supabase JWT auth (req.user = { id, role }), typed AppError handler
   ├─ routes/                 # chat, contractProducts, orders, payments, invoices, admin, health, CRUD
   ├─ agents/                 # agentGraph.js, chatService.js, langchainTools.js, llm.js, prompts/
   ├─ tools/                  # toolWrapper.js, match.js, products, orders, policy, support, admin tools
   ├─ rag/                    # embed.js, ingest.js, retrieve.js
   ├─ data/policies/          # cancellation.md, delivery.md, payment_invoicing.md, returns_refunds.md
   ├─ orders/orderService.js  # Order creation, price locking, stock recheck, legacy mapping
   ├─ payments/razorpayService.js # Razorpay test order, signature verify, idempotent webhook
   ├─ invoices/invoiceService.js  # PDFKit tax invoice generator + cached PDF serving
   ├─ admin/                  # adminService.js & opsStore.js (DB + local JSON fallback)
   ├─ audit/logger.js         # Secret redaction, audit_events DB, JSONL, SSE emitter, metrics
   ├─ db/                     # db.js, query.js, schema.sql, seed.js, seedAliase.js, groceryDataset.js
   ├─ sql/proposed/           # 5 owner-approved Postgres migration SQL files
   ├─ tests/unit.test.js      # Offline unit tests (node --test)
   └─ scripts/                # testB2.js–testB5.js, e2e-demo.js
```

---

## 4. LangGraph Agent Architecture (`backend/agents/agentGraph.js`)

The copilot uses a **6-node `StateGraph`** parameterized strictly by the caller's verified `req.auth` (`{ role, userId }`). Prompts are stored separately in `backend/agents/prompts/customer.prompt.js` and `backend/agents/prompts/admin.prompt.js`.

```mermaid
flowchart TD
  START(["START"]) --> INTAKE["intakeNode\nRecords incoming user preview step"]
  INTAKE --> REASON["reasonNode\nInvokes LLM with role prompt + bound role tools\n(Primary key/model -> Fallback keys -> Rate-limit model)"]

  REASON -->|tool_calls: read-only| LOOKUP["lookupNode\nallowedWrite = false\nBlocks any ACTION_TOOL_NAMES call"]
  REASON -->|tool_calls: state-changing| ACTION["actionNode\nallowedWrite = true\nExecutes write tools & captures paymentRequest / pendingApproval"]
  REASON -->|no tool_calls OR errorMessage OR rounds >= 8| CONFIRM["confirmationNode\nAttaches paymentRequest / pendingApproval metadata steps"]

  LOOKUP --> REASON
  ACTION --> REASON
  CONFIRM --> REPLY["replyNode\nGuarantees non-empty final response"]
  REPLY --> END_NODE(["END"])
```

### Role Isolation & Tool Split (`backend/agents/langchainTools.js`)
- **Shared Read Tools (`READ_TOOL_NAMES`):**
  - `search_products`, `get_product`, `check_stock`, `get_order` (scoped to `userId` for customers), `list_orders` (scoped for customers), `get_payment_status` (scoped for customers), `search_policy`
- **Customer Action Tools (`ACTION_TOOL_NAMES`):**
  - `create_order`, `request_cancellation`, `request_return`, `create_complaint`
- **Admin-Only Tools:**
  - Read: `list_complaints`, `list_returns`, `daily_summary`
  - Action: `update_price`, `add_product`, `soft_delete_product`, `restock`, `reply_complaint`, `decide_approval`
- **Defense-in-Depth:** Even if prompt injection causes the LLM to emit a tool name outside the role's bound list or invoke a write tool inside `lookupNode`, `runToolBatch` rejects it with `TOOL_NOT_ALLOWED` or `WRITE_BLOCKED_IN_LOOKUP`, and `admin.tool.js` / `role.middleware.js` re-verify role/UUID checks in code.

### Standardized Tool Wrapper (`backend/tools/toolWrapper.js`)
Every tool built with `createTool()` enforces:
1. Context validation (`role`, `userId`).
2. **Zod `inputSchema`** validation (returns structured `VALIDATION_ERROR`, never crashes the graph).
3. `Promise.race` execution timeout (default `8000ms` -> `TOOL_TIMEOUT`) and bounded retry (`retries = 1`) on transient dependency/timeout errors.
4. **Zod `outputSchema`** validation before returning data to the LLM.
5. Automatic **Audit Event** recording (`actor`, `role`, `action: "tool:<name>"`, redacted input/output, `status`, `durationMs`).

---

## 5. Key Data Flows

### 5.1 Multilingual & Messy Catalog Lookup (`backend/tools/match.js`, `products.tool.js`)
- **No RAG for prices or stock:** All catalog, pricing, and stock queries execute directly against Postgres (`products` + `product_alias`).
- **Multilingual Alias Matching:** `seedAliase.js` populates `product_alias` with English, Hindi (`hi`), Hinglish (`hi-latn`), Kannada (`kn`), and Kanglish (`kn-latn`) terms plus spelling variants.
- **Unicode Code-Point Trigrams:** `match.js` builds an in-memory cached index (`CACHE_MS = 10 min`) using `Array.from(...)` so Devanagari and Kannada characters are never corrupted mid-character.
- **Disambiguation Thresholds:**
  - `MATCHED_MIN = 0.65` with lead margin `MARGIN_MIN = 0.15` over the second candidate → `matched`
  - `AMBIGUOUS_MIN = 0.35` → `ambiguous` (returns top 3 candidates so the agent asks a clarifying question instead of guessing)
  - `< 0.35` → `no_match`

### 5.2 Order Creation, Razorpay Payment, Atomic Stock & PDF Invoice

```mermaid
sequenceDiagram
  actor Customer
  participant Chat as POST /api/chat
  participant OrderSvc as orderService.js
  participant PaySvc as razorpayService.js
  participant DB as Supabase Postgres
  participant RZP as Razorpay Test Mode
  participant InvSvc as invoiceService.js

  Customer->>Chat: "2kg chawal aur 1 box pen chahiye"
  Chat->>OrderSvc: lookup + summarize prices/GST/total -> ask confirmation
  Customer->>Chat: "Haan confirm karo"
  Chat->>OrderSvc: createOrder() (locks unit_price, 5% GST, status=pending_payment)
  OrderSvc->>DB: INSERT INTO orders
  Chat-->>Customer: reply + paymentRequest { orderId, amount, currency }

  Customer->>PaySvc: POST /api/payments/create { orderId }
  PaySvc->>OrderSvc: recheckOrderStock()
  PaySvc->>RZP: orders.create({ amount: round(total * 100) paise })
  PaySvc-->>Customer: { razorpayOrderId, amount, currency, keyId }

  Customer->>RZP: Completes Test Mode UPI/Card checkout
  Customer->>PaySvc: POST /api/payments/verify (or Razorpay POST /webhook)
  PaySvc->>PaySvc: Verify HMAC signature (razorpay-utils)
  PaySvc->>DB: RPC complete_order_payment(order_id, payment_id)
  Note over DB: Locks order & product rows FOR UPDATE.<br/>Idempotent if payment_status='paid'.<br/>Decrements stock, inserts transactions, marks paid, sets INV-YYYYMMDD-XXXXXX.
  PaySvc->>InvSvc: getInvoicePdf() -> renderInvoicePdfBuffer()
  PaySvc-->>Customer: { status: "paid", orderId, invoiceUrl }
  Customer->>InvSvc: GET /api/invoices/:orderId (role + owner scoped)
  InvSvc-->>Customer: application/pdf download
```

### 5.3 Hybrid RAG Policy Check & Owner Escalation (`rag/` & `tools/support.tool.js`)
1. **Ingestion (`backend/rag/ingest.js`):** Splits `backend/data/policies/*.md` (`cancellation.md`, `delivery.md`, `payment_invoicing.md`, `returns_refunds.md`) by `##` section headers, embeds via Cohere (`embed-multilingual-v3.0` / `EMBEDDING_MODEL`, `1024`-dim), and upserts into `public.policy_chunks`.
2. **Hybrid Retrieval (`backend/rag/retrieve.js`):** Queries Cohere with `input_type: "search_query"`, then calls Supabase RPC `public.hybrid_search`, which fuses Postgres FTS (`ts_rank_cd`, weight `1.5`) and pgvector cosine distance (`<=>`, weight `1.0`) via **Reciprocal Rank Fusion (RRF, `k = 50`)**.
3. **Decision & Escalation (`support.tool.js`):**
   - `request_cancellation`: Auto-approves only when order status is `pending_payment` or `confirmed` and `totalAmount <= 25000`; otherwise inserts into `returns` (`pending_approval`) + `approvals` (`pending`).
   - `request_return`: Auto-approves only when non-perishable/non-loose, unopened, `hoursSinceDelivery <= 48`, and damage/wrong-item keywords match; otherwise creates a pending owner approval.
   - `create_complaint`: Verifies the item belongs to the customer's order and always routes to the owner (`complaints` table).

---

## 6. Database Schema & Migrations

### Base Schema (`backend/db/schema.sql`)
- `users (id, business_name, owner_name, phone)`
- `products (id, user_id, name, unit, current_stock)`
- `transactions (id, user_id, product_id, customer_name, qty, rate, created_at)`
- `product_alias (id, product_id, alias, alias_norm, lang, source)` (used by `seedAliase.js` and `match.js`)

### Proposed / Applied Extensions (`backend/sql/proposed/*.sql`)
1. `audit_events.sql`: `public.audit_events` + timestamp/actor indexes.
2. `b2_products_search_and_soft_delete.sql`: Enables `pg_trgm`; adds `unit_price`, `is_deleted`, `deleted_at`, `low_stock_threshold` to `products`; adds `status`, `payment_status` to `transactions`; adds GIN trigram & FTS indexes.
3. `policy_chunks.sql`: Enables `vector`; creates `public.policy_chunks` (generated `tsvector` + HNSW `vector(1024)` index) + `public.hybrid_search(...)` SQL function.
4. `b4_orders_and_atomic_stock.sql`: Creates `public.orders`; links `transactions.order_id`; defines atomic, row-locking, idempotent PL/pgSQL RPC `public.complete_order_payment(p_order_id, p_razorpay_payment_id)`.
5. `b5_complaints_returns_approvals.sql`: Creates `public.approvals`, `public.complaints`, `public.returns`, `public.chat_sessions`.

**Fallback Resilience (`backend/admin/opsStore.js`):** If `approvals`, `complaints`, `returns`, or `chat_sessions` tables are absent in Supabase (`42P01` / `PGRST205`), `opsStore.js` transparently falls back to `backend/logs/ops_fallback.json` so operational flows never hard-crash during setup.

---

## 7. Security, Resilience & Observability

- **JWT Auth, Direct Google OAuth & Role Enforcement (`backend/middleware/role.middleware.js`, `backend/auth/authService.js`):**
  - Verifies `Authorization: Bearer <JWT>` (HS256 signed by backend), loads the user from `public.users`, and attaches `req.user = { id, role, ... }` (`req.auth` synced) strictly from the database — ignoring any client-sent role or user ID headers.
  - Supports Email/Password login & signup (`scrypt` password hashing), Direct Google OAuth 2.0 (`/api/auth/google` -> `/api/auth/google/callback` for customers), configurable owner default login (`ADMIN_DEFAULT_EMAIL` / `ADMIN_DEFAULT_PASSWORD`), and password updates (`/api/auth/password`) for both customer and admin.
  - `getOrderByIdScoped` and `listOrdersScoped` filter every customer read/payment/invoice/return/complaint by `user_id`.
  - Admin routes (`/api/admin/*`) enforce `requireAuth(["admin"])` and `req.user.role === "admin"`.
  - Logs `auth:login_failed` and `auth:permission_denied` audit events.
  - Admin write operations (`updateProductPrice`, `softDeleteProduct`, `restockProduct`) enforce `confirmed === true` in service logic (`CONFIRMATION_REQUIRED` otherwise).
  - Product deletion is strictly a **soft delete** (`is_deleted = true`, `deleted_at = now()`).
- **External Call Resilience (`backend/db/query.js`, `backend/agents/llm.js`):**
  - `runExternal()` wraps Supabase/Cohere/Razorpay calls with `DB_TIMEOUT_MS` (default `8000ms`), `retries = 1` on transient errors, and typed `AppError` (`DEPENDENCY_TIMEOUT`, `DEPENDENCY_ERROR`).
  - `invokeModelWithFallback()` tries: (1) primary key + primary model, (2) all fallback keys (`FALLBACK_LLM_API_KEY`, `FALLBACK1..3_API_KEY`, `FALLBACK_LLM_API_KEYS`), (3) rate-limit fallback model (`RATE_LIMIT_FALLBACK_MODEL` or `openai/gpt-oss-20b` on Groq), placing HTTP 429 candidates on a 60s cooldown.
- **Frontend Checkout Resilience (`frontend/lib/useCheckout.js`):**
  - Wraps Razorpay `handler` -> `POST /api/payments/verify`; if interrupted (e.g., mobile UPI app switch or network drop), `pollOrderPaidStatus()` polls `GET /api/orders/:id` up to webhook completion and also exposes `MockCheckoutDialog` when `NEXT_PUBLIC_USE_MOCKS=true`.
- **Audit, Live SSE & Metrics (`backend/audit/logger.js`):**
  - Recursively redacts keys matching `secret|key|token|password|auth|signature` and known key prefixes (`rzp_test_`, `rzp_live_`, `sk-`, `ls__`, JWTs).
  - Streams live audit events over `GET /api/admin/events/stream` (`text/event-stream`).
  - Computes real average handling time from logged `duration_ms` vs `MANUAL_BASELINE_SECONDS` (default `180s`).

---

## 8. REST & SSE API Contract (`AGENTS.md` Section 7)

All routes return structured errors: `{ "error": { "code": "...", "message": "..." } }`.

| Role | Method & Path | Purpose |
| :--- | :--- | :--- |
| Public | `GET /api/health` | Service, DB & LLM readiness probe |
| Both | `GET /api/auth/me` | Authenticated user's DB profile and authoritative role (`customer \| admin`) |
| Both | `POST /api/chat` | Role-scoped LangGraph chat turn (`{ sessionId, message }`) |
| Customer / Both | `GET /api/products?q=` | Live SQL/fuzzy catalog search (`[{ id, name, unitPrice, stock, inStock }]`) |
| Customer / Both | `GET /api/orders`, `GET /api/orders/:id` | Scoped order list & detail with items/payment/invoice status |
| Customer / Both | `POST /api/payments/create` | Create Razorpay test order after live stock recheck |
| Customer / Both | `POST /api/payments/verify` | Verify HMAC signature, run atomic RPC, return `invoiceUrl` |
| Razorpay | `POST /api/payments/webhook` | Raw-body signature verified idempotent backup handler |
| Owner / Admin | `GET /api/invoices/:orderId` | Download generated PDF tax invoice |
| Admin | `GET/POST /api/admin/products`, `PATCH/DELETE /api/admin/products/:id` | Full catalog CRUD + soft delete |
| Admin | `POST /api/admin/restock`, `GET /api/admin/alerts` | Confirmed restock & low-stock alerts |
| Admin | `GET /api/admin/complaints`, `POST /api/admin/complaints/:id/reply` | View & reply to customer complaints |
| Admin | `GET /api/admin/returns` | View cancellation & return history |
| Admin | `GET /api/admin/approvals`, `POST /api/admin/approvals/:id/decision` | Approve/reject escalated requests & sync order/return status |
| Admin | `GET /api/admin/summary?date=YYYY-MM-DD` | IST daily summary (orders, revenue, complaints, returns, pending payments, low stock) |
| Admin | `GET /api/admin/metrics` | Measured tasks handled, average agent time vs manual baseline, time saved % |
| Admin | `GET /api/admin/audit?limit=`, `GET /api/admin/events/stream` | Recent audit history & real-time SSE audit feed |
