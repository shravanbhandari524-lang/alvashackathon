# Project Summary — Vendora Assistant (Demo Store: Asha Traders)

## 1. Executive Summary

Small Indian wholesale and retail businesses frequently run daily operations—enquiries, messy multilingual product queries, order taking, quotations, payment follow-ups, delivery updates, complaints, and stock updates—across notebooks, spreadsheets, and chat apps.

**Vendora Assistant** (demo store: **Asha Traders**, an Indian grocery and stationery wholesaler) is an AI operations copilot built on a **chat-first + manual-fallback** model:
- A **customer-facing multilingual chatbot** (`/chat`) supporting `English`, `Hinglish`, `Hindi`, and `Kannada/Kanglish` for product discovery, live INR price/stock checks, guided order placement, **Razorpay (Test Mode)** checkout, downloadable **PDF tax invoices**, complaints, and policy-backed cancellations/returns—alongside manual self-service pages (`/orders`, `/orders/[id]`, `/support`).
- An **owner/admin dashboard & admin chatbot** for inventory & alias management, bulk actions, low-stock alerts, order fulfillment progression (`Order Placed → Paid → Processing → Dispatched → Delivered`, with one-click delivery simulation), complaint replies, escalation approvals (with automated Razorpay test-mode refunds), real-time **SSE audit logs**, efficiency metrics, retention cleanup, browser Web Push alerts, and **IST daily & multi-day sales analytics**.

Every action is schema-validated (**Zod**), authenticated via backend **HS256 JWT / Direct Google OAuth 2.0**, role-isolated from `public.users`, rate-limited, logged to a secret-redacted **audit trail**, and traced in **LangSmith**, keeping the owner firmly in control of consequential actions.

---

## 2. Complete Capability Inventory

### 2.1 Authentication, Access Control & Account Security
1. **Direct Google OAuth 2.0 + Email/Password Auth (`authService.js`, `auth.route.js`):**
   - Customers can sign up/sign in via Email/Password or click **Continue with Google** (`/api/auth/google` → `/api/auth/google/callback` → `/auth/callback#token=...`), automatically creating or linking a `customer` profile.
   - Store owner logs in via Email/Password (`ADMIN_DEFAULT_EMAIL` / `ADMIN_DEFAULT_PASSWORD` initialized by `ensureDefaultAdmin()` without overwriting an updated password).
   - Both customers and admin can change/set their password on `/account` (`POST /api/auth/password`).
2. **Strict Role Guards & Per-User Isolation:**
   - Backend `requireAuth` sets `req.user` & `req.auth` strictly from verified HS256 JWT + `public.users.role`, ignoring spoofed client headers.
   - Frontend [`AppShell.js`](file:///home/linuxlite/Desktop/alvashackathon/frontend/components/AppShell.js) redirects unauthenticated visitors to `/login` and guards `/dashboard`, `/corbel-demo`, `/approvals`, and `/audit` for admins only.
   - Cross-user order/invoice lookups return **`404`** (never `403`) so IDs never leak; `/api/chat` rejects cross-user `sessionId` reuse with **`403`** and isolates LangGraph `MemorySaver` threads via `thread_id = "${userId}:${sessionId}"`; `isolation_and_rls.sql` and `notifications_and_analytics.sql` enable deny-by-default Supabase RLS.

### 2.2 Customer Capabilities (Chat Primary + Manual Flows)
1. **Multilingual & Messy Product Discovery:**
   - Supports English, Hinglish (`hi-latn`), Hindi (`hi`), Kannada (`kn`), and Kanglish (`kn-latn`) queries via Unicode code-point trigram matching (`backend/tools/match.js`) across **50 wholesale products** and **259 multilingual aliases** (`seed.js`, `groceryDataset.js`).
   - Returns exact matches, top-3 disambiguation candidates when ambiguous (`status: "ambiguous"`), or out-of-stock alternatives—never hallucinating prices or stock from LLM memory or RAG.
2. **Order Creation, Locked Pricing, 30-Min Expiry & Delivery Tracking:**
   - Primary via Copilot Chat (summarizes locked unit prices, 5% GST, and grand total before `create_order`) plus manual confirmation checkout (`POST /api/orders` with `confirmed: true`).
   - Automatically expires unpaid `pending_payment` orders after `PENDING_ORDER_EXPIRY_MINUTES` (`30` minutes default).
   - Visual `OrderProgressTracker` on `/orders` and `/orders/[id]` displays live fulfillment milestones (`Order Placed` → `Paid` → `Processing` → `Dispatched` → `Delivered`) and terminal states (`Cancelled`, `Refunded`, `Expired`).
3. **Razorpay Test-Mode Payment, Atomic Stock & PDF Tax Invoice:**
   - Converts INR to paise strictly at the Razorpay boundary (`POST /api/payments/create` after live stock recheck).
   - Verified `/verify` or `/webhook` invokes Postgres RPC `complete_order_payment` (`FOR UPDATE` row locks): idempotent on repeat calls, decrements stock once, records `transactions`, marks order `paid`, and issues `INV-YYYYMMDD-XXXXXX`.
   - Frontend `useCheckout.js` falls back to `pollOrderPaidStatus()` if verification is interrupted after Razorpay Checkout.
   - Generates & caches an A4 GST invoice PDF (`PDFKit`) accessible via `GET /api/invoices/:orderId` (`paid` and `refunded` orders) strictly to the owning customer or admin.
4. **Policy-Checked Support (Chat + `/support` Portal):**
   - Policies in `backend/data/policies/*.md` are chunked and embedded (`1024`-dim Cohere embeddings) into `policy_chunks` and queried via Supabase **Hybrid Search** (`pgvector` + Postgres FTS merged with RRF).
   - Both Copilot Chat and `/support` (`GET/POST /api/complaints`, `GET/POST /api/returns`, `POST /api/cancellations`) run the exact same policy rules: policy-clear cancellations (`pending_payment` / `confirmed`, `<= ₹25,000`) and narrow unopened damaged returns (`<= 48h`) auto-approve; everything else escalates to `approvals`. Complaints always route to the owner.
5. **Clean Chat Tables & Human-Readable IDs:**
   - Agent responses render clean GFM Markdown headings, lists, and tables via `MarkdownContent.js`, while `formatId.js` formats UUIDs into short codes (`ORD-XXXXXX`, `PRD-XXXXXX`, `RET-XXXXXX`, `CMP-XXXXXX`, `APR-XXXXXX`) without changing backend identifiers.

### 2.3 Admin / Owner Capabilities
1. **Manual Control Dashboard (`/dashboard`), Analytics & Admin Chat (`/chat`):**
   - Full catalog management (name, category, threshold, multilingual aliases, confirmed price updates), bulk actions (`restock`, `set_threshold`, `soft_delete`, max 50), Deleted Products tab + one-click `restore`, non-repeating low-stock/OOS alerts, and read-only `get_analytics` admin chat tool.
   - **Order Fulfillment & Delivery Simulation:** Dedicated admin orders panel (`AdminOrdersList.js`) + `update_order_status` chat tool + `POST /api/admin/orders/:id/status` & `/simulate-delivery` to move paid orders cleanly through `processing` → `dispatched` → `delivered` with customer notifications.
   - **IST Analytics & Scheduled Daily Summary:** Multi-day IST sales analytics (`GET /api/admin/analytics`: gross revenue, refunds, net revenue, units sold, AOV, return rate, daily trend series, top/most-returned products), extended IST daily summary (`GET /api/admin/summary`, `POST /api/admin/summary/generate`, `GET /api/admin/summary/history`), scheduled `21:00` IST `node-cron` (`jobs/dailySummary.js`), and URL-persisted `DateRangeFilter` across Dashboard, Orders, Returns, Complaints, Approvals, and Audit.
2. **Notifications, Web Push & Safe Data Cleanup (`/account`, `/dashboard`):**
   - In-app `NotificationBell` (polling + live admin SSE) and opt-in browser Web Push (`web-push` + `frontend/public/sw.js`) with automated owner & customer triggers that catch/log failures and prune `404`/`410` subscriptions without breaking payments or order transitions.
   - Dashboard-only retention cleanup (`preview` → `confirmed: true`) enforcing minimum 7-day age (`olderThanDays >= 7`) and code-level whitelist protection so `paid`/`refunded` orders, transactions, and invoices can never be deleted (`complaints_returns` sets `archived_at`).
3. **Approvals & Idempotent Razorpay Refunds (`/approvals`):**
   - Approving a cancellation or return for a paid order automatically triggers an idempotent Razorpay test-mode refund (`refundPaidOrder`), records `refund_id` / `refund_status` / `refund_amount` across `orders`, `returns`, `OrderDetail.js`, `ReturnsList.js`, and chat steps, and atomically restores stock (`restore_order_stock`) when policy permits.
4. **Abuse Controls, Plain-English Live Audit & Efficiency Metrics (`/audit`, `/dashboard`):**
   - Rate limiting via `express-rate-limit` (`20/min` chat, `10/min` payments & auth), `DAILY_CHAT_LIMIT=100`, `1000`-char message limit, `64kb` body cap, `helmet`, strict CORS, live SSE audit feed formatted in plain English (`formatAudit.js`), and `computeAuditMetrics()` comparing measured agent duration against `MANUAL_BASELINE_SECONDS` (`180s`).

---

## 3. Seeded Multi-Month Demo Dataset (`backend/db/seed.js`) & Reset Tooling

- **Wholesale Catalog (`50` products under Asha Traders `ef07e1bb-168b-4087-a30b-d95df621c62d`):** Spans groceries, staples, spices, beverages, packaging, and stationery (`48` active + `2` soft-deleted items for Deleted Products/Restore demos) paired with **`259` multilingual aliases** (`product_alias` via `groceryDataset.js` + `EXTRA_ALIASES`).
- **Multi-Month Operational History (92+ IST Days):** `46` scheduled orders (`2026-09-04` IST to `2026-12-05` IST) across `delivered`, `dispatched`, `processing`, `paid`, `pending_payment`, `refunded`, `expired`, and `cancelled`, plus `122` `transactions`, `39` `daily_summaries`, `5` `complaints`, `8` `returns`, `2` pending `approvals`, `4` `notifications`, and `3` `audit_events`.
- **Users & Test Edge Cases:** Owner `Asha Traders` (`owner@ashatraders.in`), `5` wholesale B2B customer accounts, preserved registered customer accounts, OOS `Kidney beans` (`0`), low-stock `Black Gram` / `Cumin seeds` / `Ball Pen Box` / `Green Cardamom` / `Permanent Marker Black`, and `A4 sheets` (`A4 paper` fuzzy alias).
- **Clean Data Reset:** `npm run clear:data` (`backend/scripts/clearAllData.js`) clears transactional/operational tables and local fallback logs (or `--all` for full catalog/test-customer reset) while preserving RAG policies and owner access; `npm run seed -- --reset` repopulates the full 3+ month Asha Traders dataset cleanly.

---

## 4. Test & Verification Coverage

- **Offline Unit Tests (`backend/tests/unit.test.js` — `16/16` passed):** Secret redaction, LLM rate-limit/model mapping, policy chunking, trigram similarity, order/admin mappers, PDFKit invoice generation, `scrypt` + HS256 JWT verification, `createRequireAuth` DB role & spoof-rejection checks, Zod `createTool` validation, `429` daily chat quota enforcement, zero `userId` exposure in customer tools, IST analytics (`from===to`, refund reduction, zero-sale `returnRate === 0`), and V1 cleanup whitelist + admin-only `get_analytics` invariants.
- **V1 Integration Suite (`backend/scripts/testV1.js` — `7/7` passed):** Verified analytics date ranges & refunds, customer notification isolation & `/api/admin/*` blocking, idempotent IST daily summary generation, retention cleanup preview/confirmation/paid-order protection, product edits/bulk/restore preserving locked order prices, non-blocking Web Push failure handling during checkout, and manual customer order/complaint/return + admin fulfillment & delivery simulation flows.
- **Catalog, Auth & Isolation Suite (`backend/scripts/testB2.js` — `7/7` passed):** Verified `/api/health`, JWT middleware & anti-spoofing, fuzzy alias search (`A4 paper` → `A4 sheets`), out-of-stock accuracy, customer order/payment isolation, admin order visibility, and audit logging.
- **Additional Regression & Eval Suites in Repo:** `eval:prompts` (30-case multilingual & prompt-injection/safety offline eval), `test:b3`, `test:b4`, `test:b5`, `e2e` (`e2e-demo.js`), plus `frontend` lint and production build.

---

## 5. Hackathon Evaluation Matrix

| Criteria | Status | Details & Honest Caveats |
| :--- | :--- | :--- |
| **End-to-end task completion** | **Met** | Full chat & manual workflows: Google OAuth/password auth, Hinglish/multilingual ordering, Razorpay test payment, PDF invoice, delivery milestone tracking/simulation, policy returns, idempotent test-mode refunds, restocking, and IST daily summaries/analytics. *Caveat:* Pre-order quote is presented in chat/checkout summary rather than a separate Quotation PDF. |
| **Voice or multilingual input** | **Met via Multilingual Text (No Voice)** | Satisfies the *"or"* criterion via English, Hinglish, Hindi, Kannada, and Kanglish text + 259 alias match entries. Live audio/microphone STT is out of scope. |
| **Messy & incomplete business data** | **Met for queries; no file/OCR upload** | Unicode trigram fuzzy matching, regional aliases, and single-question clarification resolve messy queries cleanly. Does not OCR uploaded bill images or CSV/Excel spreadsheets. |
| **Audit trails, correction & approval** | **Met** | Secret-redacted DB + JSONL + live plain-English SSE audit logs, LangSmith tracing, `confirmed: true` enforcement on admin/manual mutations & retention cleanup, escalation to `approvals`, and password management on `/account`. |
| **Measurable time saved** | **Met** | `computeAuditMetrics()` records measured `duration_ms` across agent/tool/order/payment events vs configurable `MANUAL_BASELINE_SECONDS` (`180s`). |
| **Error recovery & owner control** | **Met** | Multi-key + rate-limit-model LLM failover, `createTool` timeouts/retries, `ops_fallback.json` / `notifications_fallback.json` / `order_fulfillment_fallback.json` schema resilience, idempotent payment & refund handlers, non-fatal Web Push error handling, rate limiting + `helmet` + strict CORS, `404` cross-user isolation, and admin route guards. |

---

## 6. Intentional Scope Boundaries

- **Test Payments & Test Refunds Only:** Razorpay runs strictly in test mode (`rzp_test_` keys; test UPI `success@razorpay` / `failure@razorpay` or test cards).
- **In-App & Web Push Notifications Only:** WhatsApp/SMS/external email blasting is out of scope; updates flow through the in-app `NotificationBell`, live SSE, and opt-in browser Web Push (`public/sw.js`).
- **Database Migrations:** All schema extensions remain isolated in `backend/sql/proposed/*.sql` for owner review and execution in Supabase SQL Editor.
