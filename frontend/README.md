# Operations Copilot — Frontend

Next.js (App Router, JavaScript) + Tailwind CSS frontend for the Indian SMB AI Operations Copilot.

## Structure

- `app/` — App Router routes (`/`, `/chat`, `/orders`, `/orders/[id]`, `/dashboard`, `/approvals`, `/audit`)
- `components/` — App shell, mode banner, role/user switcher, chat, orders, admin UI, and shared `Loading`, `Empty`, and `ErrorState` components
- `lib/api.js` — Single gateway for all backend REST and SSE calls (`x-role` and `x-user-id` headers, hard timeout across retries, SSE connection timeout, response normalization, normalised `{ code, message }` errors)
- `lib/mocks/` — Mock data and handlers used when `NEXT_PUBLIC_USE_MOCKS=true`
- `lib/role-context.js` — React context holding active role (`customer` / `admin`) and `x-user-id` (uses real Supabase user UUIDs when mocks are off, mock IDs when mocks are on)

## Running Backend + Frontend Together

### 1. Start the Backend (port `8080`)

Ensure `backend/.env` is configured (see `backend/.env.example`), then run:

```bash
cd backend
npm install
npm start        # or `npm run dev` for nodemon
```

Verify health:

```bash
curl http://localhost:8080/api/health
```

### 2. Configure & Start the Frontend (port `3000`)

```bash
cd frontend
npm install
cp .env.example .env.local
```

Edit `frontend/.env.local`:

- **Live backend mode:**
  ```env
  NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
  NEXT_PUBLIC_USE_MOCKS=false
  ```
- **Mock mode (no backend required):**
  ```env
  NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
  NEXT_PUBLIC_USE_MOCKS=true
  ```

Start the dev server:

```bash
npm run dev
```

Or launch mock mode without editing `.env.local`:

```bash
NEXT_PUBLIC_USE_MOCKS=true npm run dev
```

Open [http://localhost:3000](http://localhost:3000). A banner at the top of every page clearly shows either `Mock mode` or `Live mode (http://localhost:8080)`.

## Verification & Scripts

- `npm run lint` — ESLint checks
- `npm run build` — Production Next.js build check
- `node scripts/contract-check.mjs` — Probes every section 7 endpoint for both roles against the running backend and outputs a field/route mismatch table
- `node scripts/smoke.mjs` — Checks `/api/health`, customer & admin reads, and `POST /api/chat`
