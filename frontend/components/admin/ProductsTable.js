"use client";

import { useMemo, useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import StatusBadge from "@/components/admin/StatusBadge";
import { formatItemName, formatProductId } from "@/lib/formatId";
import { formatINR } from "@/lib/money";

function getProductStockStatus(product) {
  const stock = Number(product.stock ?? 0);
  const threshold = Number(product.lowStockThreshold ?? 10);
  if (stock <= 0) return "out_of_stock";
  if (stock <= threshold) return "low_stock";
  return "in_stock";
}

export default function ProductsTable({
  products = [],
  loading = false,
  error = null,
  onRetry,
  onAddClick,
  onEditClick,
  onRestockClick,
  onDeleteClick,
}) {
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState("all"); // all | low | out

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      const status = getProductStockStatus(product);
      if (stockFilter === "low" && status !== "low_stock") return false;
      if (stockFilter === "out" && status !== "out_of_stock") return false;
      if (!query) return true;
      return (
        String(product.name || "").toLowerCase().includes(query) ||
        formatItemName(product.name).toLowerCase().includes(query) ||
        String(product.id || "").toLowerCase().includes(query) ||
        formatProductId(product.id).toLowerCase().includes(query)
      );
    });
  }, [products, search, stockFilter]);

  return (
    <section aria-label="Products catalog" className="space-y-4">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative max-w-md flex-1">
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
            >
              <path
                fillRule="evenodd"
                d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
                clipRule="evenodd"
              />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search products"
              placeholder="Search products by name or ID..."
              className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest py-2 pr-3 pl-9 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
            />
          </div>

          <div className="inline-flex items-center rounded-lg border border-outline-variant bg-surface-container-lowest p-1">
            {[
              { id: "all", label: "All" },
              { id: "low", label: "Low Stock" },
              { id: "out", label: "Out of Stock" },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStockFilter(pill.id)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  stockFilter === pill.id
                    ? "bg-secondary-container text-on-secondary-container"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onAddClick}
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary transition-colors hover:bg-primary"
        >
          <span>+ Add Product</span>
        </button>
      </div>

      {loading ? (
        <Loading label="Loading products..." />
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : filteredProducts.length === 0 ? (
        <Empty
          title="No matching products"
          description={
            products.length === 0
              ? "Add your first wholesale item to begin managing inventory."
              : "Try adjusting your search query or stock filter."
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/75 bg-surface-container-low text-xs font-medium text-on-surface-variant">
                  <th scope="col" className="px-4 py-3">
                    Item Name
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Unit
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                    Unit Price
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                    Stock
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60 text-sm">
                {filteredProducts.map((product) => {
                  const status = getProductStockStatus(product);
                  return (
                    <tr
                      key={product.id}
                      className="transition-colors hover:bg-surface-container-low/50"
                    >
                      <td className="px-4 py-3.5">
                        <div title={product.name || undefined} className="font-medium text-on-surface">
                          {formatItemName(product.name)}
                        </div>
                        <div
                          title={product.id}
                          className="font-mono text-xs whitespace-nowrap text-on-surface-variant"
                        >
                          {formatProductId(product.id)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-on-surface-variant">
                        {product.unit || "unit"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-medium tracking-tight tabular-nums text-on-surface">
                        {formatINR(product.unitPrice)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span className="tabular-nums text-on-surface">
                            {product.stock}
                          </span>
                          <StatusBadge status={status} />
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditClick(product)}
                            className="min-h-8 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container-low"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => onRestockClick(product)}
                            className="min-h-8 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-surface-container-low"
                          >
                            Restock
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteClick(product)}
                            className="min-h-8 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-xs font-medium text-on-surface-variant transition-colors hover:border-error/40 hover:bg-error-container hover:text-on-error-container"
                          >
                            Soft Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
