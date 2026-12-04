# Operations Copilot — Frontend

Next.js (App Router, JavaScript) + Tailwind CSS frontend for the Indian SMB AI Operations Copilot.

## Structure

- `app/` — App Router routes (`/`, `/chat`, `/orders`, `/dashboard`, `/approvals`, `/audit`)
- `components/` — App shell, role switcher, and shared `Loading`, `Empty`, and `ErrorState` components
- `lib/api.js` — Single gateway for all backend REST and SSE calls (`x-role` and `x-user-id` headers, timeout, limited retry, normalised `{ code, message }` errors)
- `lib/mocks/` — Mock data and handlers used when `NEXT_PUBLIC_USE_MOCKS=true`
- `lib/role-context.js` — React context holding active role (`customer` / `admin`) and `x-user-id`

## How to Run

1. Install dependencies:

```bash
cd frontend
npm install
```

2. Configure environment variables by copying `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Set the variables in `.env.local`:
- For **mock mode** (no backend required):
  - `NEXT_PUBLIC_USE_MOCKS=true`
  - `NEXT_PUBLIC_API_BASE_URL=http://localhost:3001`
- For **live backend mode**:
  - `NEXT_PUBLIC_USE_MOCKS=false`
  - `NEXT_PUBLIC_API_BASE_URL=http://localhost:3001`

3. Start the development server:

```bash
npm run dev
```

Or run in mock mode inline without `.env.local`:

```bash
NEXT_PUBLIC_USE_MOCKS=true npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. Use the Role Switcher in the top bar to toggle between `Customer` (`/chat`, `/orders`) and `Admin` (`/dashboard`, `/chat`, `/approvals`, `/audit`).

## Verification

- `npm run lint` — ESLint checks
- `npm run build` — Production Next.js build check
