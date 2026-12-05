# Backend Auth & Chat Audit (`auth-and-chat-audit.md`)

> Read-only audit conducted on **2026-12-05** against repository root `/home/shreyas_95/Documents/PROJECTS/EVENTS PROJECTS/neww`. No existing files, database schemas, or `.env` secrets were modified.

---

## 1. Git Status, Branch & Recent Commits

- **Fetch result:** `git fetch --all` fetched `20bc9a9..7077560  main -> origin/main`.
- **Current branch:** `main` (`* main 20bc9a9 [origin/main: behind 2]`).
- **Behind `origin/main`?** **Yes — local `HEAD` (`20bc9a9`) is 2 commits behind `origin/main` (`7077560`)** (`git rev-list --left-right --count HEAD...origin/main` → `0  2`).
- **Pre-existing working tree state before writing this audit:**
  - `M backend/admin/adminService.js`
  - `M backend/tests/unit.test.js`
  - `M frontend/components/ui/corbel-sales-dashboard.js`
  - `?? .gitignore`
  - `?? telegram-bot/`
- **Branches:**
  - `main` (`20bc9a9`) — tracking `origin/main` (behind 2)
  - `corbel-dashboard` (`20bc9a9`)
  - `telegram-bot` (`20bc9a9`)
  - `frontend` (`8234220`)
  - `landing` (`09be8a7`)
  - `remotes/origin/main` (`7077560`), `remotes/origin/frontend`

### Last 15 Commits Across All Branches

| Commit | Author | Date | Refs | Message |
|---|---|---|---|---|
| `7077560` | shravanbhandari524-lang | 2026-12-05 05:56:50 +0530 | `origin/main`, `origin/HEAD` | ui fix antigravity ki |
| `2014dec` | shravanbhandari524-lang | 2026-12-05 05:52:19 +0530 | — | ui change |
| `20bc9a9` | SHREYAS | 2026-12-05 05:46:12 +0530 | `HEAD -> main`, `telegram-bot`, `corbel-dashboard` | Fix Landing -> Auth -> Role flow and boost BorderBeam chat visibility |
| `9c1c2e3` | SHREYAS | 2026-12-05 05:28:20 +0530 | — | Add colorful BorderBeam Chat composer to /chat and /dashboard ChatView |
| `e94a6d7` | SHREYAS | 2026-12-05 05:10:09 +0530 | — | Add Sales Performance scoring formula, wire landing page at /, promote Corbel to /dashboard, and restrict dashboard to admin |
| `1d5477c` | SHREYAS | 2026-12-05 04:56:50 +0530 | — | Show exact total Orders count in nav and snap PillTabs highlight on badge update |
| `7ba8793` | SHREYAS | 2026-12-05 04:46:55 +0530 | — | Remove Agent and Auto dropdown buttons from Chat composer |
| `28d5c05` | SHREYAS | 2026-12-05 04:41:52 +0530 | — | Integrate BorderBeam Chat composer with smart auto-scroll and contained Markdown tables |
| `6ff968b` | SHREYAS | 2026-12-05 04:20:57 +0530 | — | Remove Orders status filter bar and sort Orders latest first |
| `9308149` | shravanbhandari524-lang | 2026-12-05 04:44:49 +0530 | — | seed |
| `16df258` | SHREYAS | 2026-12-05 04:09:39 +0530 | — | Merge origin/main into corbel-dashboard and align analytics/order status APIs |
| `5d1cc06` | SHREYAS | 2026-12-05 02:59:15 +0530 | — | Connect Corbel dashboard to real backend APIs, INR analytics, and customer scoping |
| `187ece2` | SHREYAS | 2026-12-05 02:21:09 +0530 | — | Hide Active sales & Sales performance for non-admin accounts and enlarge gauge |
| `f526e8e` | SHREYAS | 2026-12-05 02:07:52 +0530 | — | Add account dropdown, Return Rate metric card, and Dashboard/Chat sidebar modes |
| `7973db3` | SHREYAS | 2026-12-05 01:31:19 +0530 | — | Subtly increase Corbel KPI card height for balanced proportions |

---

## 2. Authentication Architecture (`backend/middleware/role.middleware.js`, `backend/routes/auth.route.js`, `backend/auth/authService.js`, `backend/config/env.js`)

### How JWTs Are Issued

1. **Customer Email/Password Signup — `POST /api/auth/signup`** (`auth.route.js` → `signupWithPassword`):
   - **Body:** `{ ownerName, businessName?, email, password }` (`password` min 6 chars, hashed via `crypto.scryptSync` with 16-byte random salt as `scrypt$<salt>$<hash>`).
   - **Role assigned:** Always `"customer"`.
   - **Response (`201 Created`):** `{ token, user }` where `user` is `{ id, email, name, businessName, role, hasPassword, googleLinked }`.
2. **Customer & Admin Email/Password Login — `POST /api/auth/login`** (`auth.route.js` → `loginWithPassword`):
   - **Body:** `{ email, password }`.
   - If `email` matches `ADMIN_DEFAULT_EMAIL`, calls `ensureDefaultAdmin()` to ensure the seeded owner row (`ef07e1bb-168b-4087-a30b-d95df621c62d`) has `role = 'admin'`, `email`, and an initial `password_hash` from `ADMIN_DEFAULT_PASSWORD` if none is set yet.
   - **Response (`200 OK`):** `{ token, user }`.
3. **Direct Google OAuth 2.0 — `GET /api/auth/google` → `GET /api/auth/google/callback`** (`auth.route.js` → `buildGoogleAuthUrl` / `handleGoogleCallback`):
   - Exchanges Google authorization code, retrieves verified Google profile, finds/creates a `"customer"` user (never auto-creates `"admin"`), signs an access JWT, and redirects (`302`) to `${frontendOrigin}/auth/callback#token=<JWT>&next=<nextPath>`.

### JWT Format, Payload, Expiry & Signing Secret

- **Algorithm:** Custom Node `crypto` HMAC-SHA256 (`{ alg: "HS256", typ: "JWT" }`).
- **Payload (`signAccessToken` in `backend/auth/authService.js`):**
  ```json
  {
    "sub": "<user.id UUID>",
    "role": "customer | admin",
    "email": "<user.email | null>",
    "iat": 1764900000,
    "exp": 1765504800
  }
  ```
- **Expiry:** `7 * 24 * 3600` seconds (**7 days**) for access tokens; `600` seconds (**10 minutes**) for Google OAuth CSRF `state` JWT (`purpose: "google_oauth"`).
- **Signing Secret Env Var Name:** `AUTH_JWT_SECRET` (optional in `env.js`; when unset, falls back to `${SUPABASE_SERVICE_ROLE_KEY || SUPABASE_SECRET_KEY}::ops-copilot-jwt`).

### How Role & Identity Are Resolved (`createRequireAuth`)

- `backend/middleware/role.middleware.js` (`requireAuth(allowedRoles)`):
  1. Reads `Authorization: Bearer <token>`. Missing/malformed header → `401 UNAUTHORIZED` (`Missing Authorization: Bearer <token> header`).
  2. Verifies HS256 signature and `exp` via `verifyJwt(token)`, and validates `claims.sub` is a UUID.
  3. Loads the user row from `public.users` via `findUserById(claims.sub)` (or `backend/logs/auth_fallback.json` metadata if extended columns are missing).
  4. Sets `req.user` and `req.auth = { role: safeUser.role, userId: safeUser.id, id: safeUser.id }` **strictly from database state**, ignoring any `x-role` or `x-user-id` client headers (and ignoring stale role values in the JWT if DB `role` changed).
  5. Enforces `allowedRoles.includes(safeUser.role)`; otherwise returns `403 FORBIDDEN`.

### Dev Bypass, Service Token, or API Key Path?

- **None exists** in `requireAuth`. There is no dev bypass flag, no service token, no API key header, and `x-role` / `x-user-id` headers are explicitly ignored and verified against in `backend/tests/unit.test.js` and `backend/scripts/testB2.js`.
- **Important security note on legacy CRUD routes:** `app.js` still mounts `/api/user`, `/api/product`, `/api/trans`, and `/api/alias` without `requireAuth` (public/unauthenticated).

---

## 3. Mounted Routes Inventory (`backend/app.js` & `backend/routes/*.js`)

All contract routes under `/api/chat` and `/api/admin/*` **are mounted**.

### Public / Signature-Verified / Auth Routes

| Method | Path | Auth Required | Allowed Roles | Notes |
|---|---|---|---|---|
| `GET` | `/api/health` | No | Public | Checks Supabase `users` connectivity & LangSmith config |
| `POST` | `/api/auth/signup` | No (`authRateLimiter`) | Public (`customer` created) | Issues JWT (`201`) |
| `POST` | `/api/auth/login` | No (`authRateLimiter`) | Public | Issues JWT (`customer` or `admin`) |
| `POST` | `/api/auth/password` | Yes (`Bearer JWT`) | `customer`, `admin` | Update/set password |
| `GET` | `/api/auth/google/status` | No | Public | `{ configured: boolean }` |
| `GET` | `/api/auth/google` | No | Public | `302` redirect to Google consent |
| `GET` | `/api/auth/google/callback` | No (signed `state` JWT) | Public | `302` redirect with `#token=...` |
| `GET` | `/api/auth/me` | Yes (`Bearer JWT`) | `customer`, `admin` | Returns DB profile + role |
| `POST` | `/api/payments/webhook` | Razorpay HMAC (`x-razorpay-signature`) | Razorpay webhook | Signature-verified webhook |

### Customer & Shared Contract Routes (`requireAuth(["customer", "admin"])`)

| Method | Path | Auth Required | Allowed Roles |
|---|---|---|---|
| `POST` | `/api/chat` | Yes (`Bearer JWT` + `chatRateLimiter` + `dailyChatQuota`) | `customer`, `admin` |
| `GET` | `/api/products` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `GET` | `/api/orders` | Yes (`Bearer JWT`) | `customer`, `admin` (admin may filter `?userId=`) |
| `POST` | `/api/orders` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `GET` | `/api/orders/:id` | Yes (`Bearer JWT`) | `customer`, `admin` (scoped to owner for customer) |
| `GET` | `/api/complaints` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `POST` | `/api/complaints` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `GET` | `/api/returns` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `POST` | `/api/returns` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `POST` | `/api/cancellations` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `POST` | `/api/payments/create` | Yes (`Bearer JWT` + `paymentRateLimiter`) | `customer`, `admin` |
| `POST` | `/api/payments/verify` | Yes (`Bearer JWT` + `paymentRateLimiter`) | `customer`, `admin` |
| `GET` | `/api/invoices/:orderId` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `GET` | `/api/notifications` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `POST` | `/api/notifications/read-all` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `POST` | `/api/notifications/:id/read` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `GET` | `/api/push/public-key` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `POST` | `/api/push/subscribe` | Yes (`Bearer JWT`) | `customer`, `admin` |
| `DELETE` | `/api/push/subscribe` | Yes (`Bearer JWT`) | `customer`, `admin` |

### Admin Routes (`requireAuth(["admin"])` + explicit `req.user?.role !== "admin"` 403 guard)

| Method | Path | Auth Required | Allowed Roles |
|---|---|---|---|
| `GET` | `/api/admin/products` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/products` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/products/bulk` | Yes (`Bearer JWT`) | `admin` |
| `PATCH` | `/api/admin/products/:id` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/products/:id/restore` | Yes (`Bearer JWT`) | `admin` |
| `DELETE` | `/api/admin/products/:id` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/restock` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/alerts` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/customers` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/corbel-analytics` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/complaints` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/complaints/:id/reply` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/returns` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/approvals` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/approvals/:id/decision` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/summary` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/summary/generate` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/summary/history` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/analytics` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/cleanup/preview` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/cleanup/run` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/orders` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/orders/:id/status` | Yes (`Bearer JWT`) | `admin` |
| `POST` | `/api/admin/orders/:id/simulate-delivery` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/metrics` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/audit` | Yes (`Bearer JWT`) | `admin` |
| `GET` | `/api/admin/events/stream` | Yes (`Bearer JWT`) | `admin` |

### Legacy Unauthenticated CRUD Routes (Present in `backend/app.js`)

| Method | Path | Auth Required | Notes |
|---|---|---|---|
| `POST`, `GET /:id`, `PUT /:id`, `DELETE /:id` | `/api/user` | **No** | Direct Supabase `users` CRUD (`business_name`, `owner_name`, `phone`) |
| `POST`, `GET /:id`, `PUT /:id`, `DELETE /:id` | `/api/product` | **No** | Legacy product CRUD |
| `POST`, `GET /:id`, `PUT /:id`, `DELETE /:id` | `/api/trans` | **No** | Legacy transaction CRUD |
| `GET`, `POST`, `GET /:id`, `PATCH /:id`, `DELETE /:id` | `/api/alias` | **No** | Alias CRUD |

### Contract Deviations Table (`AGENTS.md` Section 7 vs Backend Implementation)

| Area | `AGENTS.md` Section 7 | Current Backend Implementation | Impact |
|---|---|---|---|
| Auth mechanism | Line 159 prose still mentions "Supabase Auth JWT", though changelog `2026-12-04` switched to Direct Auth | Custom backend HS256 JWT (`AUTH_JWT_SECRET`) + direct Google OAuth 2.0 | Frontend `frontend/lib/api.js` already uses the new Direct Auth JWT flow cleanly; Telegram bot's `x-role` / `x-user-id` headers are rejected (`401`). |
| Missing section 7 routes | None | **All** routes listed in `AGENTS.md` section 7 are mounted in `backend/app.js`. | Web frontend API contract coverage is complete. |
| Extra routes beyond section 7 | Not listed in section 7 | `GET /api/health`, `GET /api/admin/customers`, `GET /api/admin/corbel-analytics`, plus unauthenticated legacy `/api/user`, `/api/product`, `/api/trans`, `/api/alias` | Legacy CRUD routes bypass `requireAuth` (security surface if exposed publicly). |
| Query param additions | Section 7 omits `?userId=` on some admin/order routes | `GET /api/orders`, `GET /api/admin/orders`, `GET /api/admin/complaints`, `GET /api/admin/returns` accept optional `?userId=` (admin-only). | Backward-compatible additive params used by the admin dashboard. |
| Telegram channel routes | Not in section 7 | No Telegram link-code issuance, redemption, or Telegram JWT endpoint exists. | Live Telegram bot (`telegram-bot/`) cannot link or chat without `BOT_MOCK=true`. |

---

## 4. Chat Pipeline & LangGraph Agent (`backend/agents/`)

### Wiring to `POST /api/chat`

- **Yes, fully wired:** `POST /api/chat` (`backend/routes/chat.route.js`) runs `requireAuth(["customer", "admin"])`, `chatRateLimiter` (20 req/min), `dailyChatQuota` (100/day IST), validates `{ sessionId?, message }` with Zod, and calls `handleChat({ sessionId, message, auth: req.auth })` in `backend/agents/chatService.js`.
- `handleChat` enforces session ownership (`existingSession.role !== auth.role` or `user_id` mismatch → `403 FORBIDDEN`), builds `buildCustomerGraph` or `buildAdminGraph` (`backend/agents/agentGraph.js`), invokes the 5-node graph (`intake` → `reason` ↔ `lookup` / `action` → `confirmation` → `reply`), persists turns via `opsStore.js`, logs an audit event, and validates the output with `ChatResponseSchema`.

### Tools Registered Per Role (`backend/agents/langchainTools.js`)

- **Shared Read Tools (both `customer` and `admin`):**
  1. `search_products`
  2. `check_stock`
  3. `get_order` (scoped to `auth.userId` for customers)
  4. `list_orders` (scoped to `auth.userId` for customers)
  5. `get_payment_status` (scoped to `auth.userId` for customers)
  6. `search_policy` (hybrid RAG via `rag/retrieve.js`)
- **Customer-Only Action Tools (+4, total 10 tools):**
  7. `create_order` (populates `paymentRequest: { orderId, amount: Number(totalAmount), currency: "INR" }`, amount in **rupees**)
  8. `request_cancellation` (populates `pendingApproval` when escalated)
  9. `request_return` (populates `pendingApproval` when escalated)
  10. `create_complaint`
- **Admin-Only Tools (+12, total 18 tools):**
  7. `get_product`
  8. `update_price` (`confirmed: true` required)
  9. `add_product`
  10. `soft_delete_product` (`confirmed: true` required)
  11. `restock` (`confirmed: true` required)
  12. `list_complaints`
  13. `reply_complaint`
  14. `list_returns`
  15. `daily_summary`
  16. `decide_approval`
  17. `get_analytics`
  18. `update_order_status`

### Exact Request & Response Shape vs `AGENTS.md` Section 7

- **Request (`ChatBodySchema`):** `{ sessionId: string | null | undefined, message: string (1..1000 chars) }` — matches section 7 (and auto-generates a UUID `sessionId` if omitted/blank).
- **Response (`ChatResponseSchema`):**
  ```json
  {
    "sessionId": "string",
    "reply": "string",
    "steps": [{ "type": "string", "name": "string", "summary": "string", "at": "ISO-8601" }],
    "pendingApproval": null | { "id": "string", "kind": "string", "details": {} },
    "paymentRequest": null | { "orderId": "string", "amount": 1450, "currency": "INR" },
    "attachments": [{ "type": "invoice", "label": "Download Invoice (...)", "url": "/api/invoices/<orderId>" }]
  }
  ```
  Matches `AGENTS.md` section 7 (`paymentRequest.amount` is in **rupees**).

### Stubbed, Unfinished, or Buggy Details

1. **`update_order_status` missing from `ACTION_TOOL_NAMES` (`backend/agents/langchainTools.js` lines 47–58):** `routeAfterReason` in `agentGraph.js` routes based on `ACTION_TOOL_NAMES.has(c.name)`, so `update_order_status` is dispatched through `lookupNode` (`allowedWrite = false`) instead of `actionNode` and recorded as `type: "lookup"` in `steps` rather than `"action"`. Similarly, `get_analytics` is omitted from `READ_TOOL_NAMES` (though it still runs in `lookupNode`).
2. **In-memory checkpointer (`MemorySaver`):** `sharedCheckpointer` in `agentGraph.js` lives in process memory; across restarts, `chatService.js` re-hydrates up to `MAX_STORED_TURNS = 24` turns from `chat_sessions` (`opsStore.js`, which itself falls back to `backend/logs/ops_fallback.json` if DB tables are absent).
3. **LLM fallback behavior:** `llm.js` supports primary + fallback keys/models and 60 s 429 cooldowns; if no LLM key is configured (`SKIP_STARTUP_ENV_CHECK=true`), `reasonNode` catches `LLM_NOT_CONFIGURED` and returns a friendly fallback string instead of failing the HTTP request.

---

## 5. Users Creation, Lookup & Schema Inspection

### How Users Are Created or Found

- **Signup (`POST /api/auth/signup`):** `signupWithPassword` creates a `customer` user in `public.users` with `email`, `password_hash` (`scrypt`), `owner_name`, `business_name`, `role: 'customer'`.
- **Google OAuth (`GET /api/auth/google/callback`):** `handleGoogleCallback` looks up by `google_id`, then `email` (attaching `google_id`), or inserts a new `customer` user.
- **Admin bootstrapping (`backend/index.js` / `authService.js`):** `ensureDefaultAdmin()` updates the seeded owner (`ef07e1bb-168b-4087-a30b-d95df621c62d`) with `role = 'admin'`, `ADMIN_DEFAULT_EMAIL`, and `ADMIN_DEFAULT_PASSWORD` if `password_hash` is null.
- **Seed script (`backend/db/seed.js`):** Seeds `Asha Traders` (owner/admin) + 5 demo customer rows (`Ravi Stores`, `Meena Kirana Store`, `Kiran Stationery Mart`, `Sri Lakshmi Provisions`, `Ganesh Office Depot`).
- **Legacy controller (`backend/controllers/user.controller.js`):** `POST /api/user` inserts `{ business_name, owner_name, phone }` directly without auth or password/role setup.

### `public.users` Columns (Read-Only Live Inspection)

Observed column names on `public.users`:
`id`, `business_name`, `owner_name`, `phone`, `role`, `email`, `auth_user_id`, `password_hash`, `google_id`, `updated_at`.

- Has `email` column? **Yes** (`email`).
- Has password column? **Yes** (`password_hash`).
- Has any Telegram-related column? **No** (no `telegram_user_id`, `telegram_chat_id`, or link-code column exists).

---

## 6. Recommended Minimal Design for Telegram Account Linking

To replace the insecure demo `/link <userId>` + `x-role`/`x-user-id` headers with real customer-scoped JWT auth without altering existing web login flows:

### Flow Overview

1. **Issue one-time code (Web → Backend, authenticated customer):**
   - Customer signs into the web app (`/login`), then requests `POST /api/auth/telegram/link-code` with `Authorization: Bearer <JWT>`.
   - Backend validates `req.user` (`customer` or `admin`, though bot link should issue a **customer-scoped** token only or enforce `role === "customer"` / mint customer-scoped JWT), generates a short-lived 6–8 char cryptographically random code (TTL 5 minutes, single-use, hashed before storage), and returns `{ code, expiresAt }`.
2. **Redeem code (Telegram Bot → Backend):**
   - Customer sends `/link <code>` in Telegram.
   - Bot sends `POST /api/auth/telegram/link` with `{ code, telegramUserId: String(ctx.from.id) }` (optionally authenticated with an internal `X-Telegram-Bot-Secret` shared secret `TELEGRAM_BOT_API_SECRET` if exposed publicly).
   - Backend validates the unused, unexpired code, marks it `used_at = now()`, records `telegram_user_id -> user_id` in a `telegram_links` table (or `users.telegram_user_id`), and mints a customer-scoped JWT via `signAccessToken({ id: user.id, role: "customer", email: user.email })` returning `{ token, user }`.
3. **Subsequent Telegram requests (`POST /api/chat`, `GET /api/invoices/:orderId`):**
   - Bot stores `telegramUserId -> { userId, token }` locally (or re-fetches via a signed bot service call) and sends `Authorization: Bearer <token>` on every `/api/chat` and `/api/invoices/:orderId` call — requiring **zero changes** to `requireAuth`, `chat.route.js`, or `invoices.route.js`.
4. **Unlink (`DELETE /api/auth/telegram/link` or `/unlink`):**
   - Bot clears its local token and notifies backend to revoke the `telegram_user_id` mapping.

### Exact Backend Files Requiring Changes

1. **`backend/sql/proposed/telegram_links.sql`** *(new proposed SQL for owner approval)*:
   - Create `public.telegram_link_codes` (`id`, `user_id`, `code_hash`, `expires_at`, `used_at`, `created_at`) and `public.telegram_links` (`telegram_user_id` PK, `user_id` FK → `users.id`, `created_at`) — or add `telegram_user_id text unique` to `public.users`.
2. **`backend/auth/telegramLinkService.js`** *(new)*:
   - `createTelegramLinkCode(userId)` and `redeemTelegramLinkCode({ code, telegramUserId })` returning `{ token, user }` using `signAccessToken({ ...user, role: "customer" })`.
3. **`backend/routes/auth.route.js`**:
   - Mount `POST /api/auth/telegram/link-code` (`requireAuth(["customer", "admin"])`) and `POST /api/auth/telegram/link` (rate-limited via `authRateLimiter`, optional `TELEGRAM_BOT_API_SECRET` check).
4. **`backend/config/env.js` & `backend/.env.example`**:
   - Add optional `TELEGRAM_BOT_API_SECRET` variable name.
5. **(`.agents/AGENTS.md` / `AGENTS.md` section 7)**:
   - Document the two new `/api/auth/telegram/*` endpoints in the API contract changelog.
