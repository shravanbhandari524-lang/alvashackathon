# Payment and Invoicing Policy

## Accepted Payment Methods
All online payments are processed securely via **Razorpay** (UPI, cards, and netbanking). Orders are confirmed and stock is deducted only after backend payment signature verification succeeds.

## Locked Pricing and GST
Product unit prices are locked at the time the order is created. Later catalog price updates do not change existing orders. Applicable GST and totals are calculated and locked on the order.

## Invoices
A downloadable PDF tax invoice containing the invoice number, date, customer details, itemised locked prices, total, and Razorpay payment ID is generated automatically as soon as payment is verified.

## Failed or Duplicate Payments
If a payment fails, the order remains unpaid (`pending_payment`) and no stock is deducted; the customer may retry payment. Duplicate payment callbacks are safely ignored without charging twice or deducting stock again.
