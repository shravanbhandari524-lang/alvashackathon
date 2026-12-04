"use client";

import { useState } from "react";
import ErrorState from "@/components/ErrorState";
import { formatItemName, formatProductId } from "@/lib/formatId";

export default function RestockDialog({
  product = null,
  loading = false,
  error = null,
  onContinue,
  onCancel,
}) {
  const [quantity, setQuantity] = useState("10");
  const [validationError, setValidationError] = useState("");

  if (!product) return null;

  const productName = product.name;
  const productId = product.id || product.productId;
  const currentStock = Number(product.stock ?? 0);

  function handleSubmit(e) {
    e.preventDefault();
    const parsed = Number(quantity);
    if (!quantity || !Number.isInteger(parsed) || parsed <= 0) {
      setValidationError("Enter a positive whole number quantity (at least 1).");
      return;
    }
    setValidationError("");
    onContinue({
      productId,
      productName,
      currentStock,
      quantity: parsed,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="restock-dialog-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-on-surface/45 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-5 text-on-surface sm:p-6">
        <div className="flex items-center justify-between border-b border-outline-variant/75 pb-3">
          <h2 id="restock-dialog-title" className="text-base font-semibold text-on-surface">
            Restock Product
          </h2>
          <span title={productId} className="font-mono text-xs text-on-surface-variant">
            {formatProductId(productId)}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-low px-3.5 py-2.5 text-sm">
            <span title={productName} className="font-medium text-on-surface">
              {formatItemName(productName)}
            </span>
            <span className="shrink-0 text-xs font-medium tabular-nums text-on-surface-variant">
              Current: {currentStock}
            </span>
          </div>

          <div>
            <label
              htmlFor="restock-quantity"
              className="mb-1 block text-xs font-medium text-on-surface"
            >
              Quantity to Add
            </label>
            <input
              id="restock-quantity"
              type="number"
              min="1"
              step="1"
              value={quantity}
              disabled={loading}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm tabular-nums text-on-surface focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
            />
            <p className="mt-1 text-xs text-on-surface-variant">
              Positive integer only. Next step asks for explicit confirmation.
            </p>
          </div>

          {validationError ? (
            <p role="alert" className="text-xs font-medium text-error">
              {validationError}
            </p>
          ) : null}

          {error ? <ErrorState error={error} /> : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={onCancel}
              className="min-h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-sm font-medium text-on-surface transition-colors hover:bg-surface-container-low disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="min-h-10 rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary transition-colors hover:bg-primary disabled:opacity-50"
            >
              Review Restock
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
