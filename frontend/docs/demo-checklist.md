# Operations Copilot — Demo Checklist

Exact click paths for the four demo scenarios in `AGENTS.md` section 8, with active mode notes.

## Active User Identities

- **Live Mode (`NEXT_PUBLIC_USE_MOCKS=false`, backend on `http://localhost:8080`):**
  - Customer: **Asha Traders (Asha)** (`ef07e1bb-168b-4087-a30b-d95df621c62d`) or **Ravi Stores (Ravi)** (`43ed05df-6a6f-4186-800f-8412190bc6d9`)
  - Admin: **Asha (Asha Traders Owner)** (`ef07e1bb-168b-4087-a30b-d95df621c62d`)
- **Mock Mode (`NEXT_PUBLIC_USE_MOCKS=true`):**
  - Customer: **Meena Kirana Store** (`cust-meena-001`) or **Kiran Stationery Mart** (`cust-kiran-002`)
  - Admin: **Asha (Asha Traders Owner)** (`admin-asha-001`)

## Test Payment Details (Razorpay Test Mode)

- **Success UPI:** `success@razorpay`
- **Failure UPI:** `failure@razorpay`
- **Mock mode fallback:** clicking **Pay now** opens the in-app **Test Checkout** modal with **Simulate Payment Success (`success@razorpay`)** and **Simulate Payment Failure (`failure@razorpay`)**.

---

## Scenario 1: Happy Path (Order -> Confirm -> Razorpay Test Payment -> Invoice Download)

1. Ensure top bar is set to **Customer** (`Asha Traders (Asha)` in Live mode, `Meena Kirana Store` in Mock mode).
2. Open `/chat`.
3. Send a Hinglish message: `2 bag Basmati rice bhej do` (or click the suggestion chip).
   - **Expected:** Assistant summarizes items, quantities, locked unit price, total, and asks for explicit confirmation.
4. Send `confirm` (or `Haan confirm karo`).
   - **Expected:** Assistant creates the order and renders a **Pay now** card (`paymentRequest`) with locked rupee amount.
5. Click **Pay now** (in chat or after opening `/orders` -> **View Details** on `/orders/[id]`).
6. Complete test UPI checkout with `success@razorpay`.
   - **Expected:** `POST /api/payments/verify` returns `{ status: "paid", invoiceUrl }`; badge updates to **Paid**; clicking **Download PDF Invoice** downloads a valid PDF; product stock decreases and transaction is recorded.

## Scenario 2: Error Recovery (Out-of-Stock / Ambiguous Item)

1. Stay on `/chat` as **Customer**.
2. Ask for an ambiguous or out-of-stock item (e.g. `2 bag basmati` or `1000 pack Classmate notebook`).
   - **Expected:** Assistant asks a clarifying question or explains stock shortfall and offers an in-stock alternative; no crash and composer remains usable.
3. Send Devanagari text (e.g. `2 बोरी बासमती चावल और 5 टाटा नमक भेज दो`).
   - **Expected:** Renders cleanly and responds without errors.

## Scenario 3: Complaint / Return -> Policy Check -> Owner Dashboard & Reply

1. On `/chat` as **Customer**, send: `Classmate notebook damaged hai, return karna hai`.
   - **Expected:** Assistant collects the reason, checks company policy via RAG, and escalates/queues owner review (`pendingApproval` or complaint created).
2. Switch top bar role to **Admin**.
3. Open `/dashboard` -> **Complaints** tab (and `/approvals` if escalated to approval queue).
4. Enter an owner reply on the complaint and click **Send Reply** (or click **Approve**/**Reject** on `/approvals`).
   - **Expected:** Confirmation status banner displays and complaint status updates to `replied` (or approval status updates cleanly).

## Scenario 4: Admin Low-Stock Alert -> Restock -> Daily Summary -> Live Audit Trail

1. Keep top bar role on **Admin**.
2. Open `/dashboard`:
   - **Overview** tab: inspect today's IST Daily Summary cards and **Copilot Efficiency** (`MetricsPanel`).
   - **Low-Stock Alerts** tab: locate a low-stock product and click **Restock**, enter quantity `+50`, review confirmation modal, and confirm.
   - **Expected:** Stock updates and low-stock alert refreshes cleanly.
   - *(Alternative via chat)* Open `/chat` as **Admin** and send `Restock Basmati rice by 50`.
3. Open `/audit`.
   - **Expected:** Recent audit events appear in IST timestamp order (`Live` indicator active) showing the restock/order/payment actions.
