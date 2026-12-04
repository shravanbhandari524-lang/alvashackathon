# Project Summary — Vendora Assistant (Demo Store: Asha Traders)

## 1. Executive Summary

Small Indian wholesale and retail businesses frequently run daily operations—enquiries, messy product queries, order taking, quotations, payment follow-ups, complaints, and stock updates—across notebooks, spreadsheets, and chat apps.

**Vendora Assistant** (demo store: **Asha Traders**, an Indian grocery and stationery wholesaler) is an AI operations copilot pairing:
- A **customer-facing multilingual chatbot** (`English`, `Hinglish`, `Hindi`, `Kannada/Kanglish`) for product discovery, live INR price/stock checks, guided order placement, **Razorpay (Test Mode)** checkout, downloadable **PDF tax invoices**, complaints, and policy-backed cancellations/returns.
- An **owner/admin dashboard & admin chatbot** for inventory updates, low-stock alerts, price updates, soft-deletes, complaint replies, approval/rejection of escalated requests (with automated Razorpay test-mode refunds), real-time **SSE audit logs**, efficiency metrics, and **IST daily business summaries**.

Every action is schema-validated (**Zod**), authenticated via backend **HS256 JWT / Direct Google OAuth 2.0**, role-isolated from `public.users`, rate-limited, logged to a secret-redacted **audit trail**, and traced in **LangSmith**, keeping the owner in control of consequential actions.

---

## 2. Complete Capability Inventory

### 2.1 Authentication, Access Control & Account Security
1. **Direct Google OAuth 2.0 + Email/Password Auth (`authService.js`, `auth.route.js`):**
   - Customers can sign up/sign in via Email/Password or click **Continue with Google** (`/api/auth/google` -> `/api/auth/google/callback` -> `/auth/callback#token=...`), automatically creating or linking a `customer` profile.
   - Store owner logs in via Email/Password (`ADMIN_DEFAULT_EMAIL` / `ADMIN_DEFAULT_PASSWORD` auto-initialized by `ensureDefaultAdmin()` without ever overwriting an updated password).
   - Both customers and admin can change/set their password on `/account` (`POST /api/auth/password`).
2. **Strict Role Guards & Per-User Isolation:**
   - No UI role switcher; backend `requireAuth` sets `req.user` strictly from verified JWT + `public.users.role`, ignoring client headers.
   - Frontend `AppShell.js` redirects unauthenticated visitors to `/login` and blocks `/dashboard`, `/approvals`, and `/audit` for non-admins.
   - Cross-user order/invoice lookups return **`404`** (not `403`) so IDs never leak; `/api/chat` rejects cross-user `sessionId` reuse with **`403`** and isolates LangGraph `MemorySaver` threads via `thread_id = "${userId}:${sessionId}"`; `isolation_and_rls.sql` adds `chat_messages` + deny-by-default Supabase RLS.

### 2.2 Customer Capabilities
1. **Multilingual & Messy Product Discovery**
   - Supports English, Hinglish (`hi-latn`), Hindi (`hi`), Kannada (`kn`), and Kanglish (`kn-latn`) queries via Unicode code-point trigram matching (`backend/tools/match.js`) across **22 seeded wholesale products** and regional aliases (`seedAliase.js`).
   - Returns exact matches, top-3 disambiguation candidates when ambiguous (`status: "ambiguous"`), or out-of-stock alternatives — never hallucinating prices or stock from LLM memory or RAG.
2. **Order Creation, Locked Pricing & 30-Min Expiry**
   - Summarizes locked unit prices, 5% GST, and grand total before calling `create_order`.
   - Automatically expires unpaid `pending_payment` orders after `PENDING_ORDER_EXPIRY_MINUTES` (`30` minutes default).
3. **Razorpay Test-Mode Payment & Atomic Fulfillment**
   - Converts INR to paise strictly at the Razorpay boundary (`POST /api/payments/create` after live stock recheck).
   - Verified `/verify` or `/webhook` calls Postgres RPC `complete_order_payment` (`FOR UPDATE` row locks): idempotent on repeat calls, decrements stock once, records `transactions`, marks order `paid`, and issues `INV-YYYYMMDD-XXXXXX`.
   - Frontend `useCheckout.js` falls back to `pollOrderPaidStatus()` if verification is interrupted after Razorpay Checkout.
4. **PDF Tax Invoice Download**
   - Generates & caches an A4 GST invoice PDF (`PDFKit`) accessible via `GET /api/invoices/:orderId` (`paid` and `refunded` orders) only to the owning customer or admin.
5. **Policy-Checked Cancellations, Returns & Owner-Routed Complaints**
   - Policies in `backend/data/policies/*.md` are indexed into `policy_chunks` (`1024`-dim Cohere embeddings) and queried via Supabase **Hybrid Search** (FTS + `pgvector` merged with RRF).
   - Policy-clear cancellations (`pending_payment` / `confirmed`, `<= ₹25,000`) and unopened damaged returns (`<= 48h`) auto-approve; everything else escalates to `approvals`. Complaints always go to the owner.

### 2.3 Admin / Owner Capabilities
1. **Manual Control Dashboard (`/dashboard`), Analytics & Admin Chat (`/chat`):**
   - Full catalog management (name, category, threshold, aliases, confirmed price updates), bulk actions (`restock`, `set_threshold`, `soft_delete`, max 50), deleted products tab + restore, non-repeating low-stock/OOS alerts, complaint replies, and read-only `get_analytics` chat tool.
   - Multi-day IST sales analytics (`GET /api/admin/analytics`), extended IST daily summary (grossRevenue, refunds, netRevenue, unitsSold, AOV, returnRate, top 5 products) + scheduled 21:00 IST `node-cron` persistence, and URL-persisted IST date filters across Orders, Returns, Complaints, Approvals, and Audit.
2. **Notifications, Web Push & Safe Data Cleanup (`/account`, `/dashboard`):**
   - In-app notification bell (polling + SSE for admin) and opt-in browser Web Push (`web-push` + `/sw.js`), with automated owner & customer triggers that never fail the primary payment/order transaction.
   - Dashboard-only retention cleanup (`preview` -> `confirmed: true`) enforcing minimum 7-day age and strict whitelist protection so paid/refunded orders, transactions, and invoices can never be deleted.
3. **Approvals & Idempotent Razorpay Refunds (`/approvals`):**
   - Approving a cancellation or return for a paid order automatically triggers an idempotent Razorpay test-mode refund (`refundPaidOrder`), records `refund_id` / `refund_status` / `refund_amount` across `orders`, `returns`, `OrderDetail.js`, `ReturnsList.js`, and chat steps, and atomically restores stock (`restore_order_stock`) when policy permits.
3. **Abuse Controls, Live Audit & Efficiency Metrics (`/audit`, `/dashboard`):**
   - Rate limiting via `express-rate-limit` (`20/min` chat, `10/min` payments & auth), per-user daily chat cap (`DAILY_CHAT_LIMIT=100`), `1000`-char message limit, `64kb` body cap, `helmet`, strict CORS, live SSE audit feed, and `computeAuditMetrics()` comparing measured agent duration against configurable `MANUAL_BASELINE_SECONDS` (`180s`).

---

## 3. Seeded Demo Dataset (`backend/db/seed.js` & `seedAliase.js`)

- **Single Wholesale Store Catalog:** All **22 products** belong to **Asha Traders** (`ef07e1bb-168b-4087-a30b-d95df621c62d`), spanning groceries and stationery (`A4 sheets`, `Ball Pen Box`).
- **Demo Users (4 total):** `Asha Traders` (owner/admin), `Ravi Stores`, `Meena Kirana Store`, `Kiran Stationery Mart`.
- **Intentional Edge Cases:** Out-of-stock `Kidney beans` (`0`), low-stock `Black Gram` (`8`), `Cumin seeds` (`6`), `Ball Pen Box` (`5`), plus multilingual Hindi/Hinglish/Kannada/Kanglish aliases.

---

## 4. Verified Test & E2E Coverage

- **Offline Unit Tests (`npm run test:unit` — 14/14 passed):** Secret redaction, LLM rate-limit/model mapping, policy chunking, trigram similarity, order/admin mappers, PDFKit generation, `scrypt` + HS256 JWT verification, `createRequireAuth` DB role & spoof-rejection checks, Zod `createTool` validation, `429` daily chat quota enforcement, and zero `userId` exposure in customer tools.
- **30-Case Prompt & Safety Eval (`npm run eval:prompts` — 30/30 passed offline):** Covers English, Hinglish, Kannada, Kanglish, partial quantities, ambiguous items, missing order IDs, out-of-stock recovery, and prompt-injection / discount / mark-paid / system-prompt-leak refusal invariants.
- **Integration & E2E Suites (`test:b2` 7/7, `test:b4` 10/10, `test:b5` 9/9, `e2e` 7/7):** Verify fuzzy search, Hinglish order -> Razorpay verify -> PDF invoice -> atomic stock update, out-of-stock error recovery, complaint + policy-checked return -> owner reply/approval, low-stock alerts -> restock -> IST summary -> SSE audit, `404` cross-user isolation + `403` session protection + `1000`-char limit + idempotent refund, and `signup -> login -> update password -> Google OAuth status`.

---

## 5. Hackathon Evaluation Matrix

| Criteria | Status | Details & Honest Caveats |
| :--- | :--- | :--- |
| **End-to-end task completion** | **Met** | Complete customer & admin workflows including Google OAuth/password auth, Hinglish ordering, Razorpay test payment, PDF invoice, policy returns, idempotent test-mode refunds, restocking, and IST daily summary. *Caveat:* Pre-order quote is shown in chat rather than a standalone Quotation PDF. |
| **Voice or multilingual input** | **Met via Multilingual Text (No Voice)** | Satisfies the *"or"* criterion via English, Hinglish, Hindi, Kannada, and Kanglish text + alias matching. Voice/microphone STT is out of scope. |
| **Messy & incomplete business data** | **Met for queries; no file/OCR upload** | Unicode trigram fuzzy matching, regional aliases, and single-question clarification handle messy queries and partial quantities cleanly. Does not parse uploaded CSV/Excel sheets or bill photos. |
| **Audit trails, correction & approval** | **Met (minor schema caveat)** | Redacted DB + JSONL + live SSE audit logs, LangSmith tracing, `confirmed: true` enforcement on admin mutations, escalation to `approvals`, and password updates on `/account`. *Caveat:* Customer pre-order confirmation before `create_order` is prompt-enforced (while payment still requires Checkout + signature verify). |
| **Measurable time saved** | **Met** | `computeAuditMetrics()` tracks real measured `duration_ms` across agent/tool/order/payment events against configurable `MANUAL_BASELINE_SECONDS` (`180s` assumption). |
| **Error recovery & owner control** | **Met** | Multi-key + rate-limit-model LLM failover, `createTool` timeouts/retries, `ops_fallback.json` & `auth_fallback.json` schema resilience, idempotent payment & refund handlers, rate limiting + `helmet` + strict CORS, `404` isolation, and admin route guards. |

---

## 6. Intentional Scope Boundaries

- **Test Payments & Test Refunds Only:** Razorpay runs strictly in test mode (`rzp_test_` keys; test UPI `success@razorpay` / `failure@razorpay` or test cards).
- **No External Messaging Channels:** WhatsApp/SMS/email notifications are out of scope (`backend.md`); complaint replies, approvals, and refund statuses are surfaced in-app.
- **Database Migrations:** Proposed extensions live in `backend/sql/proposed/*.sql` for owner review and execution in Supabase SQL Editor.
