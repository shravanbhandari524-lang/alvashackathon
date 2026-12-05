# AGENTS.md — Operations Copilot for Indian Micro and Small Businesses

> **READ THIS FILE FULLY BEFORE EVERY TASK, EVERY TIME.** Re-read it at the start of each new prompt, even if you read it earlier in the session. If a prompt conflicts with this file, follow the priority order in section 0 and say so in the Completion Summary.

---

## 0. Priority order when instructions conflict

1. **Gravitas skill** — how to approach the problem and how to handle errors. Highest priority.
2. **This AGENTS.md** — architecture, folder structure, logging, data flow, fallbacks, API contract.
3. **Stitch MCP** — generates the UI.
4. **Impeccable** — reviews and polishes the Stitch output. **Visual changes only** (spacing, typography, colour, polish). It must not change component structure, props, API calls or behaviour.

Not part of the order: **Unslop** is used separately by the team. **Context7** and **LangChain MCP** are documentation tools: always check them for current API usage before writing code that uses a library (LangChain/LangGraph questions go to LangChain MCP, everything else to Context7).

---

## 1. Project in one paragraph

An AI operations copilot for a small Indian business (demo niche: a stationery / grocery wholesaler). Customers use a **chatbot** to place orders, check order and payment status, ask about items, prices and stock, raise complaints, and request cancellations or returns. Payment is through **Razorpay (test mode)**, after which an **invoice** is generated and downloadable. The **admin (owner)** has a manual dashboard and the same chatbot with admin tools: stock, prices, add/delete items, complaints, returns, approvals, low-stock alerts and a daily summary. Every action is auditable, important actions need owner approval, and the owner stays in control.

Hackathon track: AI, Agentic AI and Automation. Judged on: end-to-end task completion, measurable time saved, error recovery, owner control.

---

## 2. Stack (default — confirm in the first backend prompt)

- **Frontend:** Next.js (App Router), JavaScript (not TypeScript), Tailwind CSS.
- **Backend:** Node.js (Express or Fastify), JavaScript, Zod for validation, LangGraph.js + LangChain.js.
- **Database:** Supabase (Postgres). Existing tables: `transactions`, `users`, `products`. Do not change the schema (see section 6).
- **RAG:** Supabase pgvector for company policy documents; hybrid search = Postgres full-text (keyword) + vector similarity, merged with reciprocal rank fusion.
- **Product / price / stock lookup:** plain SQL tools (full-text + `pg_trgm` fuzzy match). **Never use RAG for prices or stock.**
- **Payments:** Razorpay, test mode only (`rzp_test_` keys).
- **Observability:** LangSmith traces + our own audit log.
- **Invoices:** generated PDF served from the backend.

If the backend developer changes the backend stack (for example to Python/FastAPI), the **API contract in section 7 does not change**.

---

## 3. Repository layout

```
/
├─ AGENTS.md
├─ frontend/        # Next.js app
│  ├─ app/
│  ├─ components/
│  └─ lib/api.js    # the ONLY place that calls the backend
└─ backend/
   ├─ src/
   │  ├─ config/        # env loading + validation
   │  ├─ db/            # Supabase client + query helpers
   │  ├─ tools/         # agent tools (one file per tool group)
   │  ├─ agents/        # LangGraph graphs, system messages per role
   │  ├─ rag/           # ingestion + hybrid retrieval
   │  ├─ payments/      # Razorpay order, verify, webhook
   │  ├─ invoices/      # PDF generation
   │  ├─ audit/         # audit event helper + LangSmith setup
   │  ├─ middleware/    # role check, error handler
   │  ├─ routes/        # REST routes (see section 7)
   │  └─ scripts/       # seed data, policy ingestion, e2e demo tests
   └─ .env.example
```

---

## 4. Rules for every task

**Process**
- Read this file first. Read the whole prompt. Do **only** what the prompt asks. No extra features.
- Before using a library API, check Context7 / LangChain MCP for the current usage. Library APIs change often.
- Never assume. If a file, table, column, env var or key is missing or unclear, **stop and say so in the Completion Summary** instead of inventing it.
- Leave the repo in a runnable state at the end of every task.
- Keep code simple, readable and small-file. The team must be able to explain every part to judges.

**Secrets**
- Never hardcode secrets. Use `.env`; keep `.env.example` with variable **names only**. Never commit `.env`. Never print secrets in logs or summaries.

**Error handling (Gravitas governs; these are the minimum)**
- Every external call (LLM, Supabase, Razorpay, embeddings) has a timeout, a limited retry, a typed error, a log entry and a user-friendly fallback message.
- No silent failures. No fake data shown as real. If something failed, say so to the user and log it.
- Validate all inputs and all LLM outputs with Zod. LLM calls return typed structures, never free text that is parsed later.

**Facts and money**
- The model may state prices, stock, order status and payment status **only from tool results**, never from its own knowledge.
- Follow the database's existing money representation. Convert to paise only at the Razorpay boundary.
- Lock the unit price on the order when it is created. Later price changes must not alter existing orders.
- Stock is decremented atomically in the database (single transaction / RPC), never read-modify-write in application code.
- Payment handling is idempotent: the same payment or webhook processed twice must not change stock or create a second invoice.
- Only the backend, after verifying the Razorpay signature, may mark an order as paid. The model can never do this.

**Security**
- Role enforcement happens in the backend (middleware + per-role tool lists), not only in system messages.
- Customer tools are always scoped to the requesting `userId`. A customer can never read another customer's data.
- Admin tools exist only in the admin agent. Destructive admin actions (delete item, price change, restock) require an explicit confirmation step and an audit event. Deleting a product is a **soft delete**.
- The customer agent has no tool that can change prices, grant discounts or edit stock. Prompt injection cannot call a tool that does not exist.

**Audit**
- Every tool call, decision, approval and error is written through the audit helper with: timestamp, actor, role, action, input summary, output summary, status. The same flow is traced in LangSmith.

**Agent behaviour**
- Ambiguous item or quantity → ask a clarifying question. Never guess.
- Before creating an order: summarise items, quantities, locked prices, total, and get an explicit confirmation.
- Cancellations and returns: ask for the reason, check the policy through RAG, approve automatically only when the policy clearly allows it, otherwise escalate to the owner. Complaints always go to the owner.
- Support English and Hinglish/Indian-language messages; reply in the customer's language. Internal records are stored in English.

**Agent graph and tool conventions**
- One graph node per responsibility (intake, lookup, confirmation, action, reply). Typed shared state (Zod). No hidden side effects: only action nodes write to the database or call Razorpay.
- Every tool follows one wrapper pattern: Zod-validated input, timeout, limited retry, Zod-validated output, audit event (tool, input summary, output summary, source, timestamp). Tools return structured errors, not exceptions that crash the graph.
- Tools that change data are separate from tools that read data, and state-changing tools require the confirmation or approval step defined above.
- Keep prompts and system messages in their own files (`agents/prompts/`), not inline in code.

**Demo safety and testing**
- The demo must never crash on a flaky dependency. If the LLM, Razorpay or Supabase fails, show a clear message and keep the rest of the app working. A configured fallback model is used when the primary model fails.
- Keep a runnable end-to-end script (`backend/src/scripts/e2e-demo.js`) for the demo scenarios in section 8, and run it after any significant backend change.

**MCP availability**
- Context7 and LangChain MCP are configured in the MCP config inside the `.agents` folder. At the start of a task that uses LangChain, LangGraph or any other library, confirm the relevant MCP responds. If it does not respond, say so in the Completion Summary and do not write library API usage from memory without flagging it as unverified.

**Frontend-specific**
- Generate UI with Stitch first, commit, then run an Impeccable visual pass (visual only).
- All backend calls go through `frontend/lib/api.js`. No business logic in components.
- Every screen has loading, empty and error states.
- A `NEXT_PUBLIC_USE_MOCKS=true` mode returns realistic mock data matching the section 7 contract, so the UI works before the backend is ready.
- Role is switched manually in the UI for now (customer / admin) and sent as headers. The manual dashboard is for testing and will be removed from the customer side; it stays on the admin side.

---

## 5. Completion Summary (mandatory at the end of EVERY task)

End every task with this block, short and factual. It will be pasted back to the planning assistant, so do not exaggerate or assume.

```
## Completion Summary
Task: <prompt name, e.g. B3 or F2>
Built: <what now exists, 3-6 bullets>
How: <approach and key design choices, 2-4 bullets>
Used: <libraries, MCPs, skills, tools actually used>
Files: <main files created or changed>
Env vars needed: <names only>
How to run / test: <exact commands or steps>
Not done / assumptions / problems: <be honest; include anything unverified>
Needs from owner: <keys, SQL to approve, decisions>
```

---

## 6. Database rules

- Existing tables: `transactions`, `users`, `products`. **First action of the first backend task: inspect the real schema and report it in the Completion Summary.** Do not guess columns.
- Do **not** alter or create tables yourself. If a task needs a new table or column (expected: `complaints`, `returns`, `audit_events`, policy chunks table, stock-decrement function, soft-delete flag), write the proposed SQL in a file `backend/sql/proposed/<name>.sql`, list it under "Needs from owner" and wait for approval. The owner applies it in Supabase.
- Keep seed data small and realistic (about 15-20 products, 3-4 users, a few transactions). Do not fill the database with fake data.

---

## 7. API contract (shared by frontend and backend)

All protected requests carry `Authorization: Bearer <JWT>` (Supabase Auth JWT; role and `userId` are resolved server-side from the verified token + database, never from client headers). Errors: HTTP status + `{ "error": { "code": "...", "message": "..." } }`. **Do not change this contract without recording it in the changelog below and telling both developers.**

**Auth (both roles)**
- `POST /api/auth/signup` body `{ ownerName, businessName?, email, password }` → `{ token, user }` (customer only)
- `POST /api/auth/login` body `{ email, password }` → `{ token, user }`
- `POST /api/auth/password` body `{ currentPassword?, newPassword }` → `{ ok, hasPassword, message }`
- `GET /api/auth/google` / `GET /api/auth/google/callback` / `GET /api/auth/google/status` → Direct Google OAuth 2.0 flow
- `GET /api/auth/me` → `{ id, email, name, businessName, role, hasPassword, googleLinked }` (`customer | admin`)

**Chat (both roles)**
- `POST /api/chat` body `{ sessionId, message }` → `{ sessionId, reply, steps: [{ type, name, summary, at }], pendingApproval: null | { id, kind, details }, paymentRequest: null | { orderId, amount, currency }, attachments: [{ type, label, url }] }`
- `GET /api/chat/sessions?limit=` → own role-separated chat sessions (`[{ sessionId, role, title, lastMessage, messageCount, updatedAt }]`)
- `GET /api/chat/sessions/:sessionId` → own role-separated session messages (`{ sessionId, role, messages }`; `403` cross-user/cross-role, `404` missing)

**Customer**
- `GET /api/products?q=` → `[{ id, name, unitPrice, stock, inStock }]`
- `GET /api/orders?from=&to=` → own orders (optional IST date range). `POST /api/orders` body `{ items: [{ productId, quantity }], confirmed: true }` → creates confirmed manual order. `GET /api/orders/:id` → one order with items, payment status & `fulfillmentHistory`
- `GET /api/complaints`, `POST /api/complaints` body `{ orderId, itemName, issue }` → own complaints & manual filing
- `GET /api/returns`, `POST /api/returns` body `{ orderId, itemName, reason, quantity?, isOpened?, hoursSinceDelivery? }` → own returns & manual policy-checked request
- `POST /api/cancellations` body `{ orderId, reason }` → manual policy-checked cancellation
- `POST /api/payments/create` body `{ orderId }` → `{ razorpayOrderId, amount, currency, keyId }`
- `POST /api/payments/verify` body `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }` → `{ status: "paid", orderId, invoiceUrl }`
- `POST /api/payments/webhook` (Razorpay only)
- `GET /api/invoices/:orderId` → PDF download
- `GET /api/notifications?unread=&limit=` → user-scoped notifications & unread count
- `GET /api/notifications/stream` → user-scoped live SSE notification stream (`event: notification`)
- `POST /api/notifications/:id/read` / `DELETE /api/notifications/:id`, `POST /api/notifications/read-all` / `DELETE /api/notifications` → mark read & delete own individual notification or delete all own notifications
- `GET /api/push/public-key`, `POST /api/push/subscribe`, `DELETE /api/push/subscribe` → browser Web Push VAPID registration

**Admin**
- `GET /api/admin/orders?from=&to=&status=`, `POST /api/admin/orders/:id/status` body `{ status: "processing" | "dispatched" | "delivered", note? }`, `POST /api/admin/orders/:id/simulate-delivery`, `POST /api/admin/orders/:id/simulate-payment`, `DELETE /api/admin/orders/:id` body `{ confirmed: true }` (permanently deletes cancelled/unpaid orders; soft-archives `paid` orders) → view all orders, simulate/advance payment & delivery, delete/archive paid or cancelled orders
- `GET /api/admin/products` (`?deleted=true` or `?includeDeleted=true`), `POST /api/admin/products`, `PATCH /api/admin/products/:id` (edit name, category, unit, threshold, aliases, price with `confirmed:true`), `DELETE /api/admin/products/:id` (soft delete), `POST /api/admin/products/:id/restore`, `POST /api/admin/products/bulk` (`restock` | `set_threshold` | `soft_delete`, max 50, `confirmed:true`)
- `POST /api/admin/restock` body `{ productId, quantity }`
- `GET /api/admin/alerts` (low stock)
- `GET /api/admin/complaints?from=&to=&status=`, `POST /api/admin/complaints/:id/reply` body `{ message }`, `DELETE /api/admin/complaints/:id` (soft-archive)
- `GET /api/admin/returns?from=&to=&status=`, `DELETE /api/admin/returns/:id` (soft-archive)
- `GET /api/admin/approvals?from=&to=&status=`, `POST /api/admin/approvals/:id/decision` body `{ decision: "approve" | "reject", note }`
- `GET /api/admin/summary?date=` → extended IST daily summary (orders, grossRevenue, refunds, netRevenue, unitsSold, averageOrderValue, returnRate, topProducts, complaints, returns, pendingPayments, lowStock)
- `POST /api/admin/summary/generate` body `{ date? }`, `GET /api/admin/summary/history?from=&to=` → generate & inspect persisted IST daily summaries
- `GET /api/admin/analytics?from=&to=&groupBy=day` → IST sales analytics, net revenue, return rates, top/most-returned products & daily series
- `POST /api/admin/cleanup/preview` body `{ target, olderThanDays }`, `POST /api/admin/cleanup/run` body `{ target, olderThanDays, confirmed: true }` → whitelisted retention cleanup (minimum 7 days, never deletes paid/refunded orders)
- `GET /api/admin/metrics` → tasks handled, average agent time vs manual baseline
- `GET /api/admin/policies`, `POST /api/admin/policies` (`multipart/form-data`, field `"file"`, `.pdf`/`.txt`/`.md` max 5 MB) → list and upload/ingest custom policy documents into `policy_chunks`
- `GET /api/admin/audit?limit=&from=&to=` → recent audit events (with optional IST range)
- `GET /api/admin/events/stream` → Server-Sent Events of live audit & admin notification events

**Contract changelog**
- 2026-12-05 (Policies Upload & RAG Ingestion): Implemented `GET /api/admin/policies` and `POST /api/admin/policies` (`multipart/form-data` `"file"`, `.pdf`/`.txt`/`.md` max 5 MB) for uploading, chunking, embedding, and upserting custom policies into `policy_chunks`.
- 2026-12-05 (Notifications Delete-on-Read & Order/Support Cleanup Actions): Updated `POST /api/notifications/:id/read` (and `DELETE /api/notifications/:id`) to delete that single notification, and `POST /api/notifications/read-all` (and `DELETE /api/notifications`) to delete all notifications for that user; added `DELETE /api/admin/orders/:id` (deletes `cancelled`, archives `paid` per AGENTS.md financial safety rules), `POST /api/admin/orders/:id/simulate-payment`, `DELETE /api/admin/complaints/:id`, and `DELETE /api/admin/returns/:id`.
- 2026-12-05 (Live Real-Time Push Notifications): Added user-scoped SSE `GET /api/notifications/stream`, expanded `notify`/`notifyAdmin` triggers across order creation, status updates, auto/escalated cancellations & returns, complaints, catalog/price/restock updates, and approvals, plus `"ting"` Web Audio chime and live dashboard refresh.
- 2026-12-05 (Split Role Chat History): Added `GET /api/chat/sessions` and `GET /api/chat/sessions/:sessionId` backed by separate role tables (`admin_chat_history` and `customer_chat_history` + `chat_sessions`/`ops_fallback.json` dual-write fallback) and chat history selectors on `/chat` and `/dashboard` `ChatView`.
- 2026-12-05 (Fulfillment & Manual Customer Flows): Added order fulfillment lifecycle (`GET /api/admin/orders`, `POST /api/admin/orders/:id/status`, `POST /api/admin/orders/:id/simulate-delivery`, `update_order_status` admin tool, `OrderProgressTracker`), customer manual order & support endpoints (`POST /api/orders`, `GET/POST /api/complaints`, `GET/POST /api/returns`, `POST /api/cancellations`) + `/support` UI, and Markdown table rendering in chat.
- 2026-12-04 (V1 — Vendora Assistant): Added notifications & Web Push (`/api/notifications*`, `/api/push/*`), extended IST daily summary + cron (`POST /api/admin/summary/generate`, `GET /api/admin/summary/history`), sales analytics (`GET /api/admin/analytics`), IST `?from=&to=` date filters across orders/returns/complaints/approvals/audit, product edit/aliases/category/bulk/restore (`/api/admin/products/bulk`, `POST /api/admin/products/:id/restore`, `?deleted=true`), and confirmed data cleanup (`/api/admin/cleanup/preview`, `/api/admin/cleanup/run`).
- 2026-12-04 (Direct Auth + Google OAuth): Replaced Supabase Auth with backend HS256 JWT auth (`POST /api/auth/login`, `/signup`, `/password`) and direct Google OAuth 2.0 (`GET /api/auth/google`, `/google/callback`, `/google/status`), plus `/account` update-password UI.
- 2026-12-04 (Step 1 Auth): Replaced temporary `x-role` / `x-user-id` headers with `Authorization: Bearer <JWT>` verified via Supabase Auth + DB `users.role`, and added `GET /api/auth/me`.

---

## 8. Demo scenarios that must always work

1. **Happy path:** customer orders (including one Hinglish message) → agent confirms → Razorpay test payment → invoice downloads → stock and transaction updated.
2. **Error recovery:** out-of-stock or ambiguous item → agent explains or asks, offers an alternative, nothing breaks.
3. **Complaint / return:** customer reports a problem with a specific item → reason collected → policy checked → owner sees it in the dashboard and replies.
4. **Admin:** low-stock alert → restock (by chat or dashboard) → daily summary → audit trail visible.
