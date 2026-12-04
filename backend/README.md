# Backend — Operations Copilot

Express + Supabase + LangGraph.js + Razorpay backend for the Operations Copilot (B1–B6 complete).

## Setup

1. Copy `.env.example` to `.env` and fill in your values (never commit `.env`).
2. Install dependencies:
   ```bash
   cd backend
   npm install
   ```
3. Apply the SQL files in `sql/proposed/` in Supabase SQL Editor (in order):
   - `sql/proposed/audit_events.sql`
   - `sql/proposed/b2_products_search_and_soft_delete.sql`
   - `sql/proposed/policy_chunks.sql`
   - `sql/proposed/b4_orders_and_atomic_stock.sql`
   - `sql/proposed/b5_complaints_returns_approvals.sql`
4. Ingest policy documents for hybrid RAG:
   ```bash
   npm run rag:ingest
   ```
5. Start the server:
   ```bash
   npm run dev    # development (nodemon)
   npm start      # production
   ```

## REST Endpoints (per `AGENTS.md` section 7)

- **Health:** `GET /api/health`
- **Chat:** `POST /api/chat` (`x-role: customer | admin`, `x-user-id` for customers)
- **Customer:**
  - `GET /api/products?q=`
  - `GET /api/orders`, `GET /api/orders/:id`
  - `POST /api/payments/create`, `POST /api/payments/verify`, `POST /api/payments/webhook`
  - `GET /api/invoices/:orderId`
- **Admin (`x-role: admin`):**
  - `GET/POST /api/admin/products`, `PATCH/DELETE /api/admin/products/:id`
  - `POST /api/admin/restock`, `GET /api/admin/alerts`
  - `GET /api/admin/complaints`, `POST /api/admin/complaints/:id/reply`
  - `GET /api/admin/returns`
  - `GET /api/admin/approvals`, `POST /api/admin/approvals/:id/decision`
  - `GET /api/admin/summary?date=YYYY-MM-DD` (IST)
  - `GET /api/admin/metrics`
  - `GET /api/admin/audit?limit=`, `GET /api/admin/events/stream` (SSE)

## Verification Scripts

```bash
npm run test:b2
npm run test:b3
npm run test:b4
npm run test:b5
npm run e2e
```
