# Frontend Expected Response Shapes

This document lists **only** the exact response fields that the `frontend/` codebase reads from each backend endpoint in `frontend/lib/api.js` and its UI consumers. Money units are noted explicitly wherever currency formatting or conversion occurs.

## Common Request Headers & Error Envelope

All requests sent by `frontend/lib/api.js` include:
- `x-role`: `"customer" | "admin"`
- `x-user-id`: `<string>`

Errors are parsed by `parseErrorResponse` in `frontend/lib/api.js`:

| Field | Type | Required | Notes |
|---|---|---|---|
| `error.code` | `string` | Required (in contract) | Falls back to top-level `code` or mapped HTTP status code (`BAD_REQUEST`, `FORBIDDEN`, `NOT_FOUND`, `SERVER_ERROR`, etc.) |
| `error.message` | `string` | Required (in contract) | Falls back to top-level `message` or HTTP `statusText` |

---

## Chat

### `POST /api/chat` (`sendChatMessage`)

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `sessionId` | `string \| null` | Optional | Stored in state and sent back on subsequent turns |
| `reply` | `string` | Required | Rendered as assistant message text |
| `steps` | `array` | Optional | Defaults to `[]` |
| `steps[].type` | `string` | Optional | Defaults to `"step"` |
| `steps[].name` | `string` | Required (if step present) | Tool or node name shown in `StepsPanel` |
| `steps[].summary` | `string` | Required (if step present) | Short description of step outcome |
| `steps[].at` | `string` (ISO timestamp) | Optional | Formatted in `en-IN` HH:MM if present |
| `pendingApproval` | `object \| null` | Optional | Renders owner-approval notice when non-null |
| `pendingApproval.id` | `string` | Optional | Part of contract; UI links to `/approvals` for admin role |
| `pendingApproval.kind` | `string` | Required (if non-null) | Displayed as monospace badge |
| `paymentRequest` | `object \| null` | Optional | Renders `PaymentRequestCard` when non-null |
| `paymentRequest.orderId` | `string` | Required (if non-null) | Passed to `POST /api/payments/create` and `/orders/:id` link |
| `paymentRequest.amount` | `number` | Required (if non-null) | **Unit: rupees** (formatted via `lib/money.js` `PAYMENT_REQUEST_UNIT = "rupees"`; **unconfirmed** — see `Needs from owner`) |
| `paymentRequest.currency` | `string` | Optional | Defaults to `"INR"` |
| `attachments` | `array` | Optional | Defaults to `[]` |
| `attachments[].type` | `string` | Optional | Defaults to `"file"` |
| `attachments[].label` | `string` | Optional | Defaults to `"Download attachment"` |
| `attachments[].url` | `string` | Required (if item present) | Last non-empty path segment is extracted as `orderId` for `downloadAndSaveInvoice` |

---

## Customer Endpoints

### `GET /api/products?q=` (`getProducts`)

Returns an array of product objects:

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Required | Used as React key |
| `name` | `string` | Required | Product display name |
| `unitPrice` | `number` | Required | **Unit: rupees** |
| `stock` | `number` | Required | Available stock count |
| `inStock` | `boolean` | Required | Availability indicator |

### `GET /api/orders` (`getOrders`)

Returns an array of order objects (adapted in `frontend/lib/api.js` via `normalizeOrder`):

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Required | Order identifier and link target `/orders/:id` |
| `status` | `string` | Optional | Order lifecycle status badge (live legacy rows return `"recorded"`; `orders` table returns `"pending_payment" \| "confirmed" \| ...`) |
| `paymentStatus` | `string` | Required | Checked as `=== "paid"` vs pending |
| `currency` | `string` | Optional | Defaults to `"INR"` |
| `subtotal` | `number` | Optional | **Unit: rupees** |
| `gstAmount` | `number` | Optional | **Unit: rupees** |
| `totalAmount` | `number` | Required | **Unit: rupees** (verified against live `/api/orders`) |
| `createdAt` | `string` (ISO timestamp) | Optional | Formatted in `en-IN` |
| `items` | `array` | Optional | Defaults to `[]` |
| `items[].name` | `string` | Required (if item present) | UI reads `name`; live backend returns `productName` which `lib/api.js` maps to `name` |
| `items[].productName` | `string` | Optional | Raw backend line-item field mapped to `name` by `lib/api.js` |
| `items[].quantity` | `number` | Required (if item present) | Used in card item summary |

### `GET /api/orders/:id` (`getOrderById`)

Returns a single order object (adapted in `frontend/lib/api.js` via `normalizeOrder`):

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Required | Order identifier |
| `customerName` | `string` | Optional | Displayed in order header |
| `status` | `string` | Optional | Order status badge |
| `paymentStatus` | `string` | Required | Checked as `=== "paid"` in `OrderDetail` and `useCheckout` polling fallback |
| `invoiceUrl` | `string \| null` | Optional | Not returned by live backend (`invoiceNumber` is returned instead); `lib/api.js` synthesizes `/api/invoices/:id` when `paymentStatus === "paid"` |
| `currency` | `string` | Optional | Defaults to `"INR"` |
| `subtotal` | `number` | Optional | **Unit: rupees** |
| `gstAmount` | `number` | Optional | **Unit: rupees** |
| `totalAmount` | `number` | Required | **Unit: rupees** (verified against live `/api/orders/:id`) |
| `createdAt` | `string` (ISO timestamp) | Optional | Formatted in `en-IN` |
| `items` | `array` | Optional | Defaults to `[]` |
| `items[].productId` | `string` | Optional | React key fallback (`productId \|\| name`) |
| `items[].name` | `string` | Required | UI reads `name`; mapped from `productName` in `lib/api.js` |
| `items[].quantity` | `number` | Required | Quantity ordered |
| `items[].unitPrice` | `number` | Required | **Unit: rupees** (locked unit price) |
| `items[].lineTotal` | `number` | Required | **Unit: rupees** |

### `POST /api/payments/create` (`createPayment`)

Returns a Razorpay checkout order payload (verified against live backend):

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `razorpayOrderId` | `string` | Required | Passed as `order_id` to Razorpay Checkout |
| `amount` | `number \| string` | Required | **Unit: paise** (verified: `₹300` order returns `30000`; passed directly to Razorpay Checkout `amount` without recomputing) |
| `currency` | `string` | Optional | Defaults to `"INR"` |
| `keyId` | `string` | Required | Passed as `key` to Razorpay Checkout |

### `POST /api/payments/verify` (`verifyPayment`)

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `status` | `string` | Required | Checked strictly as `=== "paid"` before showing paid state |
| `orderId` | `string` | Required | Confirmed paid order ID |
| `invoiceUrl` | `string \| null` | Optional | Returned by backend as `/api/invoices/:orderId` |

### `GET /api/invoices/:orderId` (`downloadInvoice` / `downloadAndSaveInvoice`)

- Response body: binary PDF (`Blob`).
- Response header `content-disposition`: backend sends `attachment; filename="..."`, though CORS does not yet include `Access-Control-Expose-Headers: Content-Disposition`, so browser clients fall back to `invoice-:orderId.pdf`.
- HTTP `403`, `404`, and `409` (`ORDER_NOT_PAID`) responses are mapped cleanly to `ErrorState` messages.

---

## Admin Endpoints

### `GET /api/admin/products` (`getAdminProducts`)

Returns an array of active (non-deleted) product objects:

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Required | Product ID |
| `name` | `string` | Required | Product name |
| `unit` | `string` | Optional | Defaults to `"unit"` |
| `unitPrice` | `number` | Required | **Unit: rupees** |
| `stock` | `number` | Required | Current stock |
| `lowStockThreshold` | `number` | Optional | Defaults to `10` for low-stock badge evaluation |

### `POST /api/admin/products` (`createAdminProduct`)

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `name` | `string` | Required | Displayed in confirmation banner; list reloads via `GET /api/admin/products` |

### `PATCH /api/admin/products/:id` (`updateAdminProduct`)

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `name` | `string` | Required | Displayed in confirmation banner |
| `unitPrice` | `number` | Required (on price edit) | **Unit: rupees**; displayed in confirmation banner |

### `DELETE /api/admin/products/:id` (`deleteAdminProduct`)

- HTTP `2xx` status confirms soft delete; response fields are not read directly because products and alerts reload via `GET`.

### `POST /api/admin/restock` (`restockProduct`)

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `stock` | `number` | Required | Updated stock count displayed in confirmation banner; products and alerts reload via `GET` |

### `GET /api/admin/alerts` (`getAdminAlerts`)

Returns an array of low-stock alert objects:

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `productId` | `string` | Required | Passed to `RestockDialog` / `POST /api/admin/restock` |
| `name` | `string` | Required | Product name |
| `stock` | `number` | Required | Remaining stock |
| `threshold` | `number` | Required | Alert threshold |
| `severity` | `string` | Optional | Defaults to `"low_stock"` (e.g. `"low_stock" \| "out_of_stock"`) |

### `GET /api/admin/complaints` (`getAdminComplaints`)

Returns an array of complaint objects:

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Required | Complaint ID |
| `orderId` | `string` | Optional | Falls back to `id` in header |
| `customerName` | `string` | Optional | Customer display name |
| `createdAt` | `string` (ISO timestamp) | Optional | Formatted in `en-IN` |
| `status` | `string` | Required | e.g. `"open" \| "replied"` |
| `item` | `string` | Optional | Rendered only if present |
| `issue` | `string` | Optional | Primary issue text; falls back to `subject` |
| `subject` | `string` | Optional | Used if `issue` is absent |
| `replies` | `array` | Optional | Existing replies |
| `replies[].message` | `string` | Required (if reply present) | Reply text |
| `replies[].at` | `string` (ISO timestamp) | Optional | Formatted in `en-IN` |

### `POST /api/admin/complaints/:id/reply` (`replyToComplaint`)

- Returns the updated complaint object matching the `GET /api/admin/complaints` item shape (at minimum `id`, `status`, `replies`); replaces the matching item in state.

### `GET /api/admin/returns` (`getAdminReturns`)

Returns an array of return objects:

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Required | Return ID |
| `orderId` | `string` | Required | Order ID |
| `item` | `string` | Required | Returned item name |
| `quantity` | `number` | Required | Quantity |
| `reason` | `string` | Required | Customer reason |
| `policyOutcome` | `string` | Optional | Column rendered only when `policyOutcome` or `policy_outcome` exists on at least one item |
| `policy_outcome` | `string` | Optional | Alternate snake_case field checked by UI |
| `refundAmount` | `number` | Optional | **Unit: rupees**; displays `"—"` if absent |
| `status` | `string` | Required | Return status badge |

### `GET /api/admin/approvals` (`getAdminApprovals`)

Returns an array of approval objects:

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Required | Approval ID |
| `kind` | `string` | Required | Request type (`return_request`, `price_change`, `bulk_restock`, etc.) |
| `status` | `string` | Required | `"pending"` items are sorted first |
| `requestedBy` | `string` | Optional | Actor identifier |
| `createdAt` | `string` (ISO timestamp) | Optional | Formatted in `en-IN` |
| `details` | `object` | Optional | Key/value pairs rendered dynamically; numeric `amount`, `currentPrice`, `proposedPrice`, `estimatedCost` formatted in **rupees** using `details.currency` or `"INR"` |
| `details.currency` | `string` | Optional | Defaults to `"INR"` |
| `note` | `string` | Optional | Owner note displayed when present |

### `POST /api/admin/approvals/:id/decision` (`decideApproval`)

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Required | Displayed in confirmation banner |
| `status` | `string` | Required | Displayed in confirmation banner; list refreshes via `GET /api/admin/approvals` |

### `GET /api/admin/summary?date=YYYY-MM-DD` (`getAdminSummary`)

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `date` | `string` (`YYYY-MM-DD`, IST) | Optional | Displayed in date picker fallback and Orders card |
| `orders` | `number` | Optional | Displays `"—"` if missing |
| `revenue` | `number` | Optional | **Unit: rupees**; displays `"—"` if missing |
| `currency` | `string` | Optional | Defaults to `"INR"` |
| `complaints` | `number` | Optional | Open complaints count; displays `"—"` if missing |
| `returns` | `number` | Optional | Pending returns count; displays `"—"` if missing |
| `pendingPayments` | `number` | Optional | Pending payments count; displays `"—"` if missing |
| `lowStock` | `number` | Optional | Low-stock items count; displays `"—"` if missing |

### `GET /api/admin/metrics` (`getAdminMetrics`)

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `tasksHandled` | `number` | Optional | Displays `"—"` if missing |
| `averageAgentTimeSeconds` | `number` | Optional | Unit: seconds; displays `"—"` if missing |
| `manualBaselineSeconds` | `number` | Optional | Unit: seconds; displays `"—"` if missing |
| `timeSavedPercent` | `number` | Optional | If missing, computed from `averageAgentTimeSeconds` and `manualBaselineSeconds` (> 0); otherwise displays `"—"` |

### `GET /api/admin/audit?limit=` (`getAdminAudit`) & `GET /api/admin/events/stream` (`subscribeAdminEvents` SSE)

`GET /api/admin/audit` returns an array of audit event objects; `GET /api/admin/events/stream` sends individual JSON-encoded audit event objects inside SSE `data:` frames:

| Field | Type | Required | Money Unit / Notes |
|---|---|---|---|
| `id` | `string` | Optional | Used for deduplication (falls back to composite `timestamp\|actor\|action\|inputSummary`) |
| `timestamp` | `string` (ISO timestamp) | Optional | Formatted in IST (`Asia/Kolkata`); displays `"—"` if missing |
| `actor` | `string` | Optional | Displays `"—"` if missing |
| `role` | `string` | Optional | Displays `"—"` if missing |
| `action` | `string` | Optional | Displays `"—"` if missing |
| `inputSummary` | `string` | Optional | Displays `"—"` if missing |
| `outputSummary` | `string` | Optional | Displays `"—"` if missing |
| `status` | `string` | Optional | Rendered via `StatusBadge` |
