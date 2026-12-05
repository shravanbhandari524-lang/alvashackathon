# Vendora AI — Telegram Bot Channel (`backend/telegram-bot/`)

Node.js + [grammY](https://grammy.dev/) long-polling bot embedded inside `backend/` so it starts automatically alongside `backend/index.js` (locally and on Render), giving **customers** full access to Vendora AI on Telegram (`POST /api/chat`, catalog, orders, Razorpay checkout links, invoice PDFs, complaints, returns, cancellations, and notifications).

## Setup

1. Install dependencies inside `backend/` (includes `grammy`):
   ```bash
   cd backend
   npm install
   ```

2. Set `TELEGRAM_BOT_TOKEN` in `backend/.env` (or Render Environment Variables), or in `backend/telegram-bot/.env` for local runs:
   Variables:
   - `TELEGRAM_BOT_TOKEN` — Token from `@BotFather` (required to start the bot; if unset, `backend/index.js` logs a warning and keeps the API server running).
   - `TELEGRAM_BOT_ENABLED` — Set to `false` to disable embedded Telegram startup (`true` by default).
   - `BACKEND_BASE_URL` — Optional; defaults to `http://127.0.0.1:$PORT` when started by `backend/index.js` (or `http://localhost:8080` standalone).
   - `BOT_MOCK` — Set to `true` to test the full bot offline using canned section-7 contract responses (`false` by default).
   - `FRONTEND_BASE_URL` — Frontend URL used for order payment buttons (defaults to `FRONTEND_URL` or `http://localhost:3000`).

## Run

- **Combined Backend + Telegram Bot (default & Render):**
  ```bash
  cd backend
  npm start
  ```
- **Standalone Telegram Bot only:**
  ```bash
  cd backend
  npm run telegram:start
  ```
- **Smoke test (validates `.env`, calls `getMe()`, and runs mock auth/tools/formatting/rendering checks):**
  ```bash
  cd backend
  npm run telegram:smoke
  ```
- **Syntax check:**
  ```bash
  cd backend
  npm run telegram:lint
  ```

## Supported Commands & Tools (Customer-Only)

### Account
- `/start` — Welcome message & quick inline action menu
- `/help` — Command list and natural-language examples
- `/login <email> <password>` — Sign in via `POST /api/auth/login` (rejects `admin` accounts, deletes password message, stores Bearer JWT in `telegram-bot/data/links.json`)
- `/signup <name> | <email> | <password>` — Register customer via `POST /api/auth/signup` (optional: `/signup <name> | <businessName> | <email> | <password>`)
- `/whoami` — View your profile (`GET /api/auth/me`)
- `/logout` (alias `/unlink`) — Sign out

### Catalog, Orders, Payments & Invoices
- `/products [query]` (alias `/catalog`) — Search catalog, prices & live stock (`GET /api/products`)
- `/orders` — List recent orders with inline **Details**, **Pay**, and **Invoice PDF** buttons (`GET /api/orders`)
- `/order <orderId>` — Full order details, line items & fulfillment timeline (`GET /api/orders/:id`, supports short `ORD-XXXXXX` prefix)
- `/pay <orderId>` — Prepare Razorpay payment & send web checkout button (`POST /api/payments/create`)
- `/invoice <orderId>` — Download & send invoice PDF directly in chat (`GET /api/invoices/:orderId`)

### Support & Alerts
- `/complaints` — List complaints & owner replies (`GET /api/complaints`)
- `/complain <orderId> | <itemName> | <issue>` — File a complaint (`POST /api/complaints`)
- `/returns` — List return & cancellation requests (`GET /api/returns`)
- `/return <orderId> | <itemName> | <reason>` — Policy-checked return request (`POST /api/returns`)
- `/cancel <orderId> | <reason>` — Policy-checked order cancellation (`POST /api/cancellations`)
- `/notifications` — View unread/recent alerts & mark all read (`GET /api/notifications`, `POST /api/notifications/read-all`)

### Natural Language AI Chat
Any regular text message goes to `POST /api/chat` with the customer's Bearer JWT, giving full conversational access to all 10 customer LangGraph tools (product search, stock check, order creation, order/payment status, policy RAG, complaints, returns, and cancellations) in English, Hinglish, and Hindi.

## Security & Architecture Notes

1. **Customer-only enforcement:** `loginCustomer` rejects any account with `role !== "customer"`. No admin tools or admin auth are exposed on Telegram.
2. **Bearer JWT auth:** All backend requests send `Authorization: Bearer <token>` matching `backend/middleware/role.middleware.js`.
3. **Google-only users:** Customers who signed in via Google on the web can set a password once on `/account` to log in via `/login`, or register with `/signup`.
4. **Payment amount unit:** `PAYMENT_AMOUNT_IS_PAISE` inside `telegram-bot/src/format.js` is centralised (`false` = rupees, matching `totalAmount` in `backend/agents/agentGraph.js`).
