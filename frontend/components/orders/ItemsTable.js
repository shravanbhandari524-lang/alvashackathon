"use client";

import Empty from "@/components/Empty";
import { formatItemName } from "@/lib/formatId";
import { formatINR } from "@/lib/money";

export default function ItemsTable({ items = [], totalAmount, currency = "INR" }) {
  if (!items.length) {
    return (
      <Empty
        title="No line items"
        description="This order does not have any line items recorded."
      />
    );
  }

  return (
    <section
      aria-labelledby="items-table-heading"
      className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest"
    >
      <div className="flex items-center justify-between border-b border-outline-variant/75 px-5 py-4">
        <h2 id="items-table-heading" className="text-base font-semibold text-on-surface">
          Order Items
        </h2>
        <span className="text-xs font-medium tabular-nums text-on-surface-variant">
          {items.length} {items.length === 1 ? "item" : "items"}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant/75 bg-surface-container-low text-xs font-medium text-on-surface-variant">
              <th scope="col" className="px-5 py-3">
                Product Name
              </th>
              <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                Quantity
              </th>
              <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                Locked Unit Price
              </th>
              <th scope="col" className="whitespace-nowrap px-5 py-3 text-right">
                Line Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/60 text-sm">
            {items.map((item, idx) => (
              <tr
                key={`${item.productId || item.name}-${idx}`}
                className="transition-colors hover:bg-surface-container-low/50"
              >
                <td title={item.name || undefined} className="px-5 py-3.5 font-medium text-on-surface">
                  {formatItemName(item.name)}
                </td>
                <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-on-surface">
                  {item.quantity}
                </td>
                <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-on-surface-variant">
                  {formatINR(item.unitPrice, { currency })}
                </td>
                <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium tabular-nums text-on-surface">
                  {formatINR(item.lineTotal, { currency })}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-outline-variant/75 bg-surface-container-low">
              <td
                colSpan={3}
                className="px-5 py-4 text-right text-sm font-medium text-on-surface"
              >
                Total Amount
              </td>
              <td className="whitespace-nowrap px-5 py-4 text-right text-base font-semibold tracking-tight tabular-nums text-on-surface">
                {formatINR(totalAmount, { currency })}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
