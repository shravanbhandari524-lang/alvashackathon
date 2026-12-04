# Backend — Operations Copilot

Express + Supabase + Zod backend for the Operations Copilot (B1 + B2 complete).

## Setup

1. Copy `.env.example` to `.env` and fill in your values (never commit `.env`).
2. Install dependencies:
   ```bash
   cd backend
   npm install
   ```
3. Run the server:
   ```bash
   npm run dev    # development (nodemon)
   npm start      # production
   ```

## Endpoints Implemented

- `GET /api/health` — checks Supabase connectivity and LangSmith config
- `GET /api/products?q=` — fuzzy + keyword product search (requires `x-role` and `x-user-id` for customers)
- `GET /api/orders` — list orders (scoped to `x-user-id` for customers; all for `admin`)
- `GET /api/orders/:id` — get one order (scoped to `x-user-id` for customers; all for `admin`)
- Legacy CRUD routes: `/api/user`, `/api/product`, `/api/trans`, `/api/alias`

## Tests & Scripts

```bash
npm run test:b2
npm run rag:ingest   # chunk, embed, and upsert backend/data/policies/*.md
npm run test:b3
npm run test:b4
```

## Pending SQL Proposals (apply in Supabase after review)

- `sql/proposed/audit_events.sql`
- `sql/proposed/b2_products_search_and_soft_delete.sql`
- `sql/proposed/policy_chunks.sql`
- `sql/proposed/b4_orders_and_atomic_stock.sql`
