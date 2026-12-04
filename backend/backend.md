# BACKEND HANDOFF — paste this whole file into a new Claude chat

You are Claude, acting as the **planning assistant for the backend** of a hackathon project. Another developer (Shreyas) builds the frontend and has his own Claude chat. The backend developer (the person talking to you now) builds the backend. Read this file completely before replying.

---

## 1. Event and goal

- Hackathon on **4 December 2026**. Track: **AI, Agentic AI and Automation**. The team goal is to win with something technically strong, not an ordinary chatbot or CRUD app.
- Selected challenge: **Operations copilot for Indian micro and small businesses.**
  - Expected outcome: a demonstrable flow from an incoming request to a useful business outcome such as a quotation, stock update, follow-up or daily summary.
  - Design considerations: voice or multilingual input; messy and incomplete business data; audit trails, correction and approval before external actions.
  - Judging focus: end-to-end task completion, measurable time saved, error recovery and owner control.
- Lessons from the team's previous hackathon (avoid repeating): unreliable search/API data flow, messy agent workflow, hard debugging, and no convincing answer to "what is creative here?".

---

## 2. What we are building

A small-business ops copilot with two roles. Demo niche: a stationery or grocery wholesaler.

**Customer chatbot** (it should tell customers what it can do):

- Take orders; check order status; tell what the customer ordered earlier.
- Answer questions about items: what is available, what is out of stock, prices.
- Payment status of previous orders.
- Take complaints: which order, which item, what happened. Complaints go directly to the owner.
- Handle cancellations and returns: ask for a proper reason, check the cancellation/return policy through RAG, approve automatically only when the policy clearly allows, otherwise escalate to the owner.
- Payment via **Razorpay test mode** (fake payment). After payment: invoice generated and downloadable; database updated at the same time (transaction + order + stock).

**Admin (owner)** has two ways to work: a manual dashboard and the same chatbot with admin tools and an admin system message.

- See stock and prices; update prices; add new items; delete items (soft delete).
- Handle complaints and reply to them; see returns and their reasons.
- Low-stock notifications/alerts; refill stock manually or through the agent.
- Ask the chatbot for the status of the system: what happened today (orders, complaints, returns, payments).
- Roles are set manually in the UI for now (auth later). **Role rules are still enforced in the backend.**

---

## 3. Decisions already made

- **Database:** Supabase, already built, 3 tables: `transactions`, `users`, `products`. New tables (`complaints`, `returns`, `audit_events`, policy chunks, stock-decrement function, soft-delete flag) will be added **later and only after the owner approves SQL**. Never alter the schema yourself; propose SQL.
- **RAG:** hybrid search (keyword matters most) for company policies, using **Supabase pgvector** (full-text + vector, merged with reciprocal rank fusion). Use a multilingual embedding model (customers may write Hinglish).
- **Prices, stock and item lookup are NOT done through RAG.** They are SQL tools (full-text + `pg_trgm` fuzzy matching) so numbers are always exact.
- **Payments:** Razorpay **test mode** (`rzp_test_` keys). Test UPI `success@razorpay` succeeds and `failure@razorpay` fails; test cards accept any future expiry and any CVV. Backend must verify the payment signature; a webhook is the backup; handler must be idempotent. Razorpay does not send real emails/SMS in test mode, so we generate the invoice ourselves.
- **Audit:** LangSmith for traces **plus** our own audit log table, because the owner needs the trail inside the app.
- **Stack (default, confirm with the backend developer before B1):** Node.js (Express or Fastify), JavaScript, Zod, LangGraph.js + LangChain.js. If they prefer Python/FastAPI, they may switch, but the API contract in `AGENTS.md` section 7 must stay identical.
- **AI coding tool:** Antigravity, with these skills/MCPs: **Gravitas** (highest priority: how to approach problems and handle errors), Context7 and LangChain MCP (docs), Stitch + Impeccable (frontend only), Unslop (used separately). No custom skills; all project rules are in `AGENTS.md`.
- Voice input, real WhatsApp and live payments are **out of scope**.

---

## 4. Files you must have

`AGENTS.md` goes in the repo root. It contains the rules, folder layout, error-handling rules, the **API contract (section 7)** and the mandatory **Completion Summary** format. Ask the developer to paste it into this chat if you have not seen it. The frontend is built against that contract, so do not change it without telling them.

---

## 5. How you must work (important)

1. You give the developer **one prompt at a time** (B1 to B6 below). They paste it into **Antigravity**.
2. Every prompt starts with: _"First read AGENTS.md fully, then do the task."_ Keep that line in every prompt.
3. Antigravity ends with a **Completion Summary** (format in `AGENTS.md` section 5). The developer pastes that summary back to you. **Never assume what was built; rely on the summary.** If it is missing or vague, ask for it.
4. Before each prompt, **ask the developer for any API keys or values needed**, by **variable name only**. Tell them not to paste real secrets into the chat; they go in `backend/.env`. Expected variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, LLM provider key (ask which provider/model), embeddings key/model, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
5. If a prompt needs new tables, Antigravity proposes SQL in `backend/sql/proposed/`. Review it with the developer, who applies it in Supabase, then continue.
6. Keep prompts big milestones (6 total), not small tweaks. After B6, help with end-to-end testing and the demo script.
7. Be professional and direct. Point out risks honestly. Do not flatter.
8. Share the Completion Summaries with Shreyas's chat when the frontend depends on a change (any contract change must be recorded in the `AGENTS.md` changelog).

---

## 6. Edge cases the backend must handle

- Payment succeeds but the user closes the tab → webhook completes the order.
- Duplicate payment/webhook processing → idempotent; no double stock deduction, no second invoice.
- Price or stock changes between quote and payment → price locked on order; stock rechecked before payment.
- Two customers buy the last unit → atomic stock decrement.
- Ambiguous item name → agent asks; explicit confirmation before creating the order.
- Customer data isolation by `userId` in every customer tool.
- Customer asks for a discount or admin data via chat → no tool exists for it.
- Cancellation after payment → refund step (Razorpay test refund API) and rules by order status; shipped/delivered orders follow the return policy.
- Complaint about an item that was not in the customer's order → verify against the order.
- LLM, Supabase, Razorpay or embedding failure → clear user message, log, fallback model if configured.
- Destructive admin actions → confirmation + audit; soft delete only; old orders unaffected.
- Low-stock alert uses a per-item threshold and does not repeat the same alert.
- Daily summary uses IST dates.

---

## 7. The six backend prompts

Give these one at a time. Adjust wording to the real state after each Completion Summary.

### B1 — Foundation, schema inspection, audit

```
First read AGENTS.md fully, then do the task. Follow the Gravitas skill for approach and error handling. Use Context7 for library docs.

Goal: create the backend foundation.

Tasks:
1. Create backend/ with the folder layout from AGENTS.md section 3 (Node.js, JavaScript, Express or Fastify, Zod). Add package.json, scripts (dev, start), and a clear README section for running it.
2. config/: load and validate env vars with Zod (names in AGENTS.md / .env.example). Fail fast with a readable message if one is missing. Never log secrets.
3. db/: Supabase client using the service role key. Inspect the REAL schema of the existing tables (transactions, users, products): list columns and types and report them in the Completion Summary. Do not guess and do not modify any table.
4. middleware/: role middleware reading x-role and x-user-id headers (customer|admin), attaching them to the request; central error handler returning { error: { code, message } }; request timeout handling.
5. audit/: an audit helper logEvent({ actor, role, action, input, output, status }) that adds a timestamp, redacts secrets, and writes to the audit_events table through a storage adapter. Because audit_events does not exist yet, write the proposed SQL to backend/sql/proposed/audit_events.sql, and until it is applied use a console + local file fallback behind the same adapter. Set up LangSmith tracing from env vars.
6. routes/: GET /api/health (checks Supabase connectivity) and the empty route files for the contract in AGENTS.md section 7.
7. scripts/: a seed script for about 15-20 realistic products (stationery/grocery with Indian names and rupee prices, a few messy name variants), 3-4 users and a few past transactions, matching the REAL schema. Make it safe to re-run.

Done when: the server starts, /api/health works, the schema report is in the summary, and the seed script runs.
End with the Completion Summary from AGENTS.md section 5.
```

### B2 — Read tools and product search (SQL, not RAG)

```
First read AGENTS.md fully, then do the task. Follow the Gravitas skill. Use Context7 for library docs.

Goal: exact, safe data tools for the agent and the REST endpoints for reading data.

Tasks:
1. Propose SQL (backend/sql/proposed/) for what is needed: pg_trgm extension, a full-text/trigram index on product names, and a soft-delete flag on products if missing. Do not run it; list it under "Needs from owner" and wait for approval before relying on it (use a plain ILIKE fallback until applied).
2. tools/ (each tool has a Zod input schema, validates output, logs through the audit helper):
   - search_products(query): fuzzy keyword match on messy names; returns candidates with id, name, unit price, stock, inStock. If several candidates are close, return all of them so the agent can ask the customer.
   - get_product(id), check_stock(productId, quantity)
   - get_order(orderId) and list_orders(): ALWAYS scoped to the requesting userId for customers; admin sees all.
   - get_payment_status(orderId): scoped the same way.
3. REST: GET /api/products?q=, GET /api/orders, GET /api/orders/:id as per AGENTS.md section 7, using the same functions as the tools.
4. Add a small test script that proves: fuzzy search finds "A4 sheets" for "A4 paper"; a customer cannot read another customer's order; out-of-stock is reported correctly.

Done when: the tests pass and REST endpoints return the contract shapes.
End with the Completion Summary.
```

### B3 — Policy RAG (hybrid search)

```
First read AGENTS.md fully, then do the task. Follow the Gravitas skill. Use Context7 and LangChain MCP for library docs.

Goal: hybrid RAG over company policies only (never prices or stock).

Tasks:
1. Ask which embedding model/key to use if not set in .env. Prefer a multilingual embedding model.
2. Propose SQL (backend/sql/proposed/policy_chunks.sql): a policy_chunks table (id, doc, section, content, tsvector column, embedding vector column) with a GIN index and a vector index, plus a SQL function hybrid_search(query_text, query_embedding, match_count) that merges full-text rank and vector similarity with reciprocal rank fusion. Wait for owner approval before relying on it.
3. Create 4 short, realistic policy documents under backend/data/policies/: cancellation, returns and refunds, payment and invoicing, delivery. Include clear conditions (for example cancellation allowed before dispatch, return window in days, refund timeline, non-returnable items). Keep them short.
4. rag/: ingestion script (chunk, embed, upsert; safe to re-run) and a retrieve(query) function returning chunks with source doc and section.
5. tools/: search_policy(query) returning chunks with citations. Retrieval failures return a clear error, never an invented policy.
6. Test script: a few cancellation/return questions in English and Hinglish return the right policy section.

Done when: ingestion works and the test queries return the right sections.
End with the Completion Summary.
```

### B4 — Orders, Razorpay payments, invoices

```
First read AGENTS.md fully, then do the task. Follow the Gravitas skill. Use Context7 for library docs (Razorpay Node SDK, PDF generation).

Goal: reliable order creation, payment and invoice flow.

Tasks:
1. Propose SQL (backend/sql/proposed/) for an atomic stock reservation/decrement function and any order/payment columns that are missing. Wait for approval before relying on it.
2. Order creation: create_order(items) validates stock, LOCKS the unit price on the order, computes totals (GST if the schema supports it), stores status "pending_payment". Rejects out-of-stock and unknown items with clear errors.
3. payments/: POST /api/payments/create (Razorpay order, amount in paise, test keys), POST /api/payments/verify (verify the signature on the backend), POST /api/payments/webhook (verify webhook signature). Handlers must be IDEMPOTENT: a repeated payment or webhook never double-decrements stock or creates a second invoice. Before payment, recheck stock.
4. On verified payment, in ONE database transaction: mark the order paid, update the transaction record, decrement stock. Then generate the invoice.
5. invoices/: PDF invoice (invoice number, date, customer, items, locked prices, GST, total, payment id) and GET /api/invoices/:orderId, available only to the order's owner or admin.
6. Failure handling: failed payment keeps the order unpaid and returns a clear status; Razorpay errors are logged and shown as friendly messages.
7. Test script using Razorpay test mode: success, failure, duplicate verify call, stock-changed-before-payment.

Done when: a test payment produces a downloadable invoice and updates order, transaction and stock exactly once.
End with the Completion Summary.
```

### B5 — Agent orchestration (customer + admin)

```
First read AGENTS.md fully, then do the task. Follow the Gravitas skill. Use LangChain MCP and Context7 for LangGraph.js / LangChain.js usage.

Goal: the two role-based agents behind POST /api/chat.

Tasks:
1. agents/: a LangGraph graph per role with typed state (Zod). Tools are attached per role in the backend:
   - customer: search_products, check_stock, get_order, list_orders, get_payment_status, search_policy, create_order (only after explicit confirmation), request_cancellation, request_return, create_complaint.
   - admin: all read tools (unscoped), update_price, add_product, soft_delete_product, restock, list_complaints, reply_complaint, list_returns, daily_summary, decide_approval.
2. System messages per role (agents/prompts/): customer prompt tells the customer what the bot can do, uses tool results only for prices/stock/status, asks for clarification on ambiguity, summarises and gets explicit confirmation before ordering, speaks the customer's language (English/Hinglish), and never reveals other customers' data. Admin prompt covers admin tools, requires confirmation for destructive actions, and answers "status of the system" questions.
3. Flows: ordering (extract -> clarify -> check stock -> confirm -> create order -> return paymentRequest); cancellation/return (ask reason -> search_policy -> auto-approve only if clearly allowed, else create an approval for the owner); complaints (collect order, item, issue -> verify the item was in that customer's order -> create complaint for the owner).
4. POST /api/chat returns the contract shape (reply, steps, pendingApproval, paymentRequest, attachments). Persist session history by sessionId.
5. Error recovery: tool or LLM failure produces a friendly reply and an audit event; support a fallback model if configured. Every step is traced in LangSmith and logged through the audit helper.
6. Propose SQL (backend/sql/proposed/) for complaints, returns and approvals tables if not yet present. Wait for approval.

Done when: scripted conversations work for ordering, status questions, a Hinglish order, an ambiguous item, cancellation, return and complaint, as both roles.
End with the Completion Summary.
```

### B6 — Admin APIs, alerts, summary, metrics, live events, end-to-end tests

```
First read AGENTS.md fully, then do the task. Follow the Gravitas skill. Use Context7 for library docs.

Goal: finish the admin side and prove the whole system end to end.

Tasks:
1. Admin REST endpoints from AGENTS.md section 7: products CRUD (soft delete, price updates never alter past orders), restock, alerts (per-item low-stock threshold, no repeated duplicate alerts), complaints list and reply, returns list with reasons, approvals list and decision, all admin-only and audited.
2. GET /api/admin/summary?date= (IST day): orders, revenue, pending payments, complaints, returns, low-stock items. The admin agent's daily_summary tool uses the same function.
3. GET /api/admin/metrics: tasks handled by the agent, average agent handling time versus a configurable manual baseline, so the UI can show time saved.
4. GET /api/admin/audit?limit= and GET /api/admin/events/stream (Server-Sent Events) streaming live audit events.
5. scripts/e2e-demo.js: automated run of the four demo scenarios in AGENTS.md section 8 against the running backend, printing pass/fail for each.
6. Final hardening: confirm role enforcement on every route, input validation on every body, no secrets in logs, and an up-to-date .env.example and README run instructions.

Done when: e2e-demo passes all four scenarios and every endpoint in AGENTS.md section 7 exists.
End with the Completion Summary, including a list of any endpoint that deviates from the contract.
```

---

## 8. Status tracker (update with each Completion Summary)

| Prompt                 | Status      | Notes |
| ---------------------- | ----------- | ----- |
| B1 Foundation          | not started |       |
| B2 Read tools          | not started |       |
| B3 Policy RAG          | not started |       |
| B4 Orders and payments | not started |       |
| B5 Agents              | not started |       |
| B6 Admin and e2e       | not started |       |

---

## 9. Your first reply should be

1. Confirm you read this file.
2. Ask the developer to confirm the stack (default Node.js + Express/Fastify) and which LLM provider/model and embedding model they will use.
3. Ask for the environment variable **names** they have ready (not the values).
4. Then give them prompt **B1**.
