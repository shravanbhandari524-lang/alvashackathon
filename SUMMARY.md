# Project Summary — Operations Copilot for Indian Micro & Small Businesses

## 1. Executive Summary

Small Indian wholesale and retail businesses frequently run daily operations—enquiries, messy product queries, order taking, quotations, payment follow-ups, complaints, and stock updates—across notebooks, spreadsheets, and chat apps.

**Asha Traders Operations Copilot** is an AI agentic assistant for an Indian grocery and stationery wholesaler (**Asha Traders**). It pairs:
- A **customer-facing multilingual chatbot** (`English`, `Hinglish`, `Hindi`, `Kannada/Kanglish` aliases) for product search, pricing/stock checks, guided order placement, **Razorpay (test mode)** payment, downloadable **PDF tax invoices**, complaints, and policy-backed cancellations/returns.
- An **owner/admin dashboard & admin chatbot** for inventory updates, low-stock alerts, price updates, soft-deletes, complaint replies, approval/rejection of escalated requests, real-time **SSE audit logs**, efficiency metrics, and **IST daily business summaries**.

Every action is schema-validated (**Zod**), role-isolated, logged to a secret-redacted **audit trail**, and traced in **LangSmith**, keeping the owner in control of consequential state changes.

---

## 2. Complete Capability Inventory

### 2.1 Customer Capabilities
1. **Multilingual & Messy Product Discovery**
   - Supports English, Hinglish (`hi-latn`), Hindi (`hi`), Kannada (`kn`), and Kanglish (`kn-latn`) queries (e.g., *chawal*, *akkhi*, *sakkarai*, *togaribele*, *atta*, *ball pen box*).
   - Uses Unicode code-point trigram matching (`backend/tools/match.js`) across a seeded **22-product wholesale catalog** and **product aliases** (`seedAliase.js`), returning exact matches, top-3 disambiguation candidates when ambiguous (`status: "ambiguous"`), or out-of-stock alternatives (`status: "no_match"` / `inStock: false`).
   - Prices and stock are **always** read from live Postgres queries (`products.tool.js`), never generated from LLM memory or RAG.

2. **Order Creation & Locked Pricing**
   - The agent summarizes items, quantities, locked unit prices (`unit_price`), 5% GST (`gstAmount`), and grand total (`totalAmount`), asking for confirmation before creating the order.
   - `orderService.js` merges duplicate items, validates active/non-deleted products and live stock, locks `unitPrice` onto the `orders.items` JSONB payload so future catalog price edits never affect past orders, and returns a `paymentRequest` card in chat.

3. **Razorpay Test-Mode Payment & Atomic Fulfillment**
   - `POST /api/payments/create` rechecks live stock and converts INR to paise strictly at the Razorpay boundary (`Math.round(totalAmount * 100)`).
   - Frontend (`frontend/lib/useCheckout.js`) opens Razorpay Checkout.js (or `MockCheckoutDialog` when `NEXT_PUBLIC_USE_MOCKS=true`) and verifies via `POST /api/payments/verify`, with `pollOrderPaidStatus()` polling `GET /api/orders/:id` as a webhook backup.
   - `POST /api/payments/verify` and `POST /api/payments/webhook` verify Razorpay HMAC signatures and call Postgres RPC `complete_order_payment(...)` inside a **single database transaction** (`FOR UPDATE` row locks on `orders` and `products`):
     - Idempotent if already paid (`already_paid: true` — no double stock deduction, no duplicate invoice).
     - Decrements `products.current_stock`, inserts `transactions` rows linked by `order_id`, marks the order `paid`, and assigns an IST invoice number (`INV-YYYYMMDD-XXXXXX`).

4. **PDF Tax Invoice Download**
   - `backend/invoices/invoiceService.js` renders and caches an A4 PDF invoice via `PDFKit` containing seller details (`Asha Traders`), invoice number, IST date, order ID, Razorpay payment ID, customer details, itemized locked prices, subtotal, GST, and grand total.
   - Accessible only to the order's owner (`user_id`) or an `admin` via `GET /api/invoices/:orderId`.

5. **Policy-Checked Cancellations, Returns & Owner-Routed Complaints**
   - Policies in `backend/data/policies/` (`cancellation.md`, `delivery.md`, `payment_invoicing.md`, `returns_refunds.md`) are chunked and embedded via Cohere (`1024`-dim) into `public.policy_chunks` and queried via Supabase **Hybrid Search** (Postgres FTS + `pgvector` cosine similarity merged using Reciprocal Rank Fusion).
   - **Cancellations (`request_cancellation`):** Auto-approved only when status is `pending_payment` or `confirmed` and `totalAmount <= 25000`; otherwise escalated to the `approvals` table (`pendingApproval`).
   - **Returns (`request_return`):** Auto-approved only when the item is non-perishable/non-loose, unopened, within 48 hours of delivery, and has a valid damage/wrong-item reason; otherwise escalated to the owner.
   - **Complaints (`create_complaint`):** Verifies the item belongs to the customer's order and sends every complaint directly to the store owner's complaint queue.

---

### 2.2 Admin / Owner Capabilities
1. **Manual Control Dashboard (`/dashboard`) + Admin Chat (`/chat`)**
   - Both interfaces share the same backend capabilities and Supabase JWT + DB role protection (`req.user.role === "admin"`):
   - **Catalog Management:** View/add products, edit prices/thresholds, soft-delete products (`is_deleted = true`), and restock inventory.
   - **Explicit Confirmation Guard:** Admin write tools and endpoints (`updateProductPrice`, `softDeleteProduct`, `restockProduct`) enforce `confirmed === true` in backend code (`CONFIRMATION_REQUIRED`).
   - **Low-Stock Alerts:** Flags active products where `current_stock <= low_stock_threshold` (seeded with low-stock examples such as Black Gram, Cumin seeds, Ball Pen Box, and out-of-stock Kidney beans).
   - **Complaints Inbox & Escalation Queue (`/approvals`):** Reply to open customer complaints (`status: "replied"`) and approve/reject pending cancellation/return escalations (`decideApproval`), automatically syncing `returns.status` and cancelling linked orders when a cancellation is approved.
   - **IST Daily Summary:** Reports `orders`, `paidOrdersCount`, `pendingPayments`, INR `revenue`, `complaints`, `returns`, `pendingApprovalsCount`, and `lowStockItems` for any `YYYY-MM-DD` IST date.
   - **Live Audit & Efficiency Metrics (`/audit`, `/dashboard`):** Real-time Server-Sent Events (`GET /api/admin/events/stream`) plus `computeAuditMetrics()` showing `tasksHandled`, measured `averageAgentTimeSeconds` vs `MANUAL_BASELINE_SECONDS` (default `180s`), `estimatedTimeSavedSeconds`, and `timeSavedPercent`.

---

## 3. Seeded Demo Dataset (`backend/db/seed.js` & `seedAliase.js`)

- **Single Wholesale Store Catalog:** All **22 products** belong to **Asha Traders** (`ef07e1bb-168b-4087-a30b-d95df621c62d`), spanning groceries (Rice, Sugar, Oil, Wheat, Salt, Bengal/Green/Red/Black Gram, spices, flours, Jaggery, Honey, Kidney beans) and stationery (`A4 sheets`, `Ball Pen Box`).
- **Demo Users (4 total):** `Asha Traders`, `Ravi Stores`, `Meena Kirana Store`, `Kiran Stationery Mart`.
- **Intentional Edge Cases Seeded:**
  - Out-of-stock item: `Kidney beans` (`stock: 0`, `threshold: 10`).
  - Low-stock alerts: `Black Gram` (`8 <= 10`), `Cumin seeds` (`6 <= 10`), `Ball Pen Box` (`5 <= 10`).
  - Multilingual aliases: English, Hindi, Hinglish, Kannada, and Kanglish variants in `product_alias`.

---

## 4. End-to-End Demo Scenarios Verified by `backend/scripts/e2e-demo.js`

1. **Happy Path (Hinglish Order → Razorpay → PDF Invoice → Stock & Transaction Update):**
   - Customer asks in Hinglish -> agent confirms price/stock -> order created -> Razorpay payment verified -> stock decremented exactly once -> `INV-*` invoice PDF downloaded (`%PDF-1.x`) -> duplicate verification remains idempotent.
2. **Error Recovery (Out-of-Stock / Ambiguous Item):**
   - Out-of-stock order returns structured `INSUFFICIENT_STOCK` / alternative guidance; ambiguous query returns `ambiguous` with top 3 candidates rather than guessing.
3. **Complaint & Policy-Checked Return → Owner Action:**
   - Customer files complaint and return/cancellation -> policy retrieved with citation -> escalated to `approvals` -> owner replies to complaint and approves/rejects in dashboard.
4. **Admin Operations:**
   - Low-stock item appears in `/api/admin/alerts` -> admin restocks with confirmation -> alert clears -> IST daily summary reflects metrics -> audit log captures every step.
5. **Security & Isolation Checks:**
   - Customer role blocked (`403`) on `/api/admin/*` and blocked from reading another customer's orders/invoices.

---

## 5. Hackathon Evaluation Matrix

| Criteria | Status | Details & Honest Caveats |
| :--- | :--- | :--- |
| **End-to-end task completion** | **Met** | Full loop from Hinglish/English chat to locked order, Razorpay test payment, atomic DB update, and PDF invoice download; plus complaints, policy-checked returns/approvals, restocking, and IST daily summary. *Caveat:* Quote is presented conversationally in chat rather than as a separate pre-order Quotation PDF. |
| **Voice or multilingual input** | **Met via Multilingual Text (No Voice)** | Satisfies the *"or"* condition: English, Hinglish, Hindi, Kannada/Kanglish text and alias matching work end-to-end. Voice/microphone STT is not implemented (`backend.md` marks voice out of scope). |
| **Messy & incomplete business data** | **Met for queries; no file/OCR upload** | Trigram fuzzy matching + multilingual aliases + clarifying questions handle messy text and incomplete requests; legacy `transactions` rows map cleanly. Does not parse uploaded CSV/Excel sheets or paper bill photos. |
| **Audit trails, correction & approval** | **Met (minor schema caveat)** | Secret-redacted audit DB + JSONL + live SSE + LangSmith traces; `confirmed: true` enforced in code for admin price/restock/delete; non-eligible returns/cancellations escalate to `approvals`. *Caveat:* `create_order` pre-confirmation is prompt-enforced rather than a `confirmed` boolean parameter in `orders.tool.js`. |
| **Measurable time saved** | **Met** | `computeAuditMetrics()` calculates real `duration_ms` across agent/tool/order/payment events and compares against configurable `MANUAL_BASELINE_SECONDS` (`180s` default assumption). |
| **Error recovery & owner control** | **Met** | Multi-key + rate-limit-model LLM failover (`llm.js`), Zod-validated `createTool` timeouts/retries (`toolWrapper.js`), `ops_fallback.json` if optional tables are missing, idempotent Razorpay verify + webhook polling (`useCheckout.js`), backend role isolation, soft deletes, and owner approval queue. |

---

## 6. Intentional Scope Boundaries

- **Authentication & Role Model:** Authenticated via backend HS256 JWT (Email/Password login/signup for customer & admin with configurable default admin password, plus Direct Google OAuth 2.0 for customers, and `/account` password updates for both roles), sending `Authorization: Bearer <JWT>`, with `role` (`customer | admin`) enforced server-side from `public.users`. Role switcher has been removed from the UI, and `/dashboard`, `/approvals`, `/audit` enforce admin-only route guards.
- **Test Payments Only:** Configured strictly for Razorpay test mode (`rzp_test_` keys; UPI `success@razorpay` / `failure@razorpay` or test cards).
- **No External Messaging Channels:** WhatsApp/SMS/email integrations are intentionally out of scope (`backend.md`); complaint replies and approval outcomes are served in-app.
