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
  deletedProducts = [],
  deletedLoading = false,
  deletedError = null,
  loading = false,
  error = null,
  onRetry,
  onRetryDeleted,
  onAddClick,
  onEditClick,
  onRestockClick,
  onDeleteClick,
  onRestoreClick,
  onBulkAction,
}) {
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState("all"); // all | low | out
  const [viewMode, setViewMode] = useState("active"); // active | deleted
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkValue, setBulkValue] = useState("10");

  const activeList = viewMode === "deleted" ? deletedProducts : products;
  const activeLoading = viewMode === "deleted" ? deletedLoading : loading;
  const activeError = viewMode === "deleted" ? deletedError : error;
  const activeRetry = viewMode === "deleted" ? onRetryDeleted : onRetry;

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return activeList.filter((product) => {
      if (viewMode === "active") {
        const status = getProductStockStatus(product);
        if (stockFilter === "low" && status !== "low_stock") return false;
        if (stockFilter === "out" && status !== "out_of_stock") return false;
      }
      if (!query) return true;
      return (
        String(product.name || "").toLowerCase().includes(query) ||
        formatItemName(product.name).toLowerCase().includes(query) ||
        String(product.category || "").toLowerCase().includes(query) ||
        String(product.id || "").toLowerCase().includes(query) ||
        formatProductId(product.id).toLowerCase().includes(query)
      );
    });
  }, [activeList, viewMode, search, stockFilter]);

  const validSelected = useMemo(() => {
    const visibleSet = new Set(filteredProducts.map((p) => p.id));
    return selectedIds.filter((id) => visibleSet.has(id));
  }, [filteredProducts, selectedIds]);

  const allVisibleSelected =
    filteredProducts.length > 0 && validSelected.length === filteredProducts.length;

  function toggleOne(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleAll() {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredProducts.slice(0, 50).map((p) => p.id));
    }
  }

  return (
    <section aria-label="Products catalog" className="space-y-4">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-lg border border-outline-variant bg-surface-container-lowest p-1">
            {[
              { id: "active", label: `Active (${products.length})` },
              { id: "deleted", label: `Deleted products (${deletedProducts.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setViewMode(tab.id);
                  setSelectedIds([]);
                }}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  viewMode === tab.id
                    ? "bg-primary-container text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative max-w-md flex-1 min-w-[200px]">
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
              placeholder="Search products by name, category, or ID..."
              className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest py-2 pr-3 pl-9 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
            />
          </div>

          {viewMode === "active" ? (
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
          ) : null}
        </div>

        {viewMode === "active" ? (
          <button
            type="button"
            onClick={onAddClick}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary transition-colors hover:bg-primary"
          >
            <span>+ Add Product</span>
          </button>
        ) : null}
      </div>

      {viewMode === "active" && validSelected.length > 0 && onBulkAction ? (
        <div
          role="region"
          aria-label="Bulk product actions"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-secondary-container/50 px-4 py-2.5 text-xs"
        >
          <div className="flex items-center gap-3">
            <span className="font-semibold text-on-surface">
              {validSelected.length} selected (max 50)
            </span>
            <label className="flex items-center gap-1.5 text-on-surface-variant">
              <span>Qty / Threshold:</span>
              <input
                type="number"
                min="0"
                step="1"
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
                className="w-20 rounded border border-outline-variant bg-surface-container-lowest px-2 py-1 text-xs tabular-nums text-on-surface"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onBulkAction({
                  ids: validSelected,
                  action: "restock",
                  value: Number(bulkValue),
                })
              }
              className="rounded-lg bg-primary-container px-3 py-1.5 font-medium text-on-primary hover:bg-primary"
            >
              Bulk Restock
            </button>
            <button
              type="button"
              onClick={() =>
                onBulkAction({
                  ids: validSelected,
                  action: "set_threshold",
                  value: Number(bulkValue),
                })
              }
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 font-medium text-on-surface hover:bg-surface-container-low"
            >
              Set Threshold
            </button>
            <button
              type="button"
              onClick={() =>
                onBulkAction({
                  ids: validSelected,
                  action: "soft_delete",
                  value: null,
                })
              }
              className="rounded-lg border border-error/40 bg-error-container px-3 py-1.5 font-medium text-on-error-container hover:opacity-90"
            >
              Soft Delete Selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2 py-1 text-on-surface-variant underline"
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}

      {activeLoading ? (
        <Loading
          label={
            viewMode === "deleted"
              ? "Loading deleted products..."
              : "Loading products..."
          }
        />
      ) : activeError ? (
        <ErrorState error={activeError} onRetry={activeRetry} />
      ) : filteredProducts.length === 0 ? (
        <Empty
          title={
            viewMode === "deleted"
              ? "No deleted products"
              : "No matching products"
          }
          description={
            viewMode === "deleted"
              ? "Soft-deleted catalog items appear here and can be restored anytime."
              : products.length === 0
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
                  {viewMode === "active" ? (
                    <th scope="col" className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all visible products"
                        checked={allVisibleSelected}
                        onChange={toggleAll}
                        className="h-4 w-4 rounded border-outline-variant"
                      />
                    </th>
                  ) : null}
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
                  const isChecked = validSelected.includes(product.id);
                  return (
                    <tr
                      key={product.id}
                      className="transition-colors hover:bg-surface-container-low/50"
                    >
                      {viewMode === "active" ? (
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            aria-label={`Select ${formatItemName(product.name)}`}
                            checked={isChecked}
                            onChange={() => toggleOne(product.id)}
                            className="h-4 w-4 rounded border-outline-variant"
                          />
                        </td>
                      ) : null}
                      <td className="px-4 py-3.5">
                        <div
                          title={product.name || undefined}
                          className="font-medium text-on-surface"
                        >
                          {formatItemName(product.name)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
                          <span title={product.id} className="font-mono whitespace-nowrap">
                            {formatProductId(product.id)}
                          </span>
                          {product.category ? (
                            <span className="rounded bg-surface-container px-1.5 py-0.5 text-[11px]">
                              {product.category}
                            </span>
                          ) : null}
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
                        {viewMode === "deleted" ? (
                          <button
                            type="button"
                            onClick={() => onRestoreClick?.(product)}
                            className="min-h-8 rounded-lg bg-primary-container px-3 py-1 text-xs font-medium text-on-primary transition-colors hover:bg-primary"
                          >
                            Restore
                          </button>
                        ) : (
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
                        )}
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
