"use client";

import { useState } from "react";
import ErrorState from "@/components/ErrorState";

export default function ProductForm({
  mode = "add", // add | edit
  initialProduct = null,
  loading = false,
  error = null,
  onSubmit,
  onCancel,
}) {
  const isEdit = mode === "edit" && Boolean(initialProduct);
  const [name, setName] = useState(isEdit ? initialProduct.name : "");
  const [unit, setUnit] = useState(isEdit ? initialProduct.unit || "unit" : "unit");
  const [unitPrice, setUnitPrice] = useState(
    isEdit ? String(initialProduct.unitPrice ?? "") : ""
  );
  const [stock, setStock] = useState("0");
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedUnit = unit.trim() || "unit";
    const parsedPrice = Number(unitPrice);
    const parsedStock = Number(stock);

    if (!trimmedName) {
      setValidationError("Product name is required.");
      return;
    }
    if (unitPrice === "" || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setValidationError("Unit price must be a valid non-negative number in rupees.");
      return;
    }
    if (!isEdit && (stock === "" || !Number.isInteger(parsedStock) || parsedStock < 0)) {
      setValidationError("Initial stock must be a non-negative whole number.");
      return;
    }

    setValidationError("");
    onSubmit({
      name: trimmedName,
      unit: trimmedUnit,
      unitPrice: parsedPrice,
      ...(isEdit ? {} : { stock: parsedStock }),
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-form-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-on-surface/45 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-xl border border-outline-variant bg-surface-container-lowest p-5 text-on-surface sm:p-6">
        <div className="flex items-center justify-between border-b border-outline-variant/75 pb-3">
          <h2 id="product-form-title" className="text-base font-semibold text-on-surface">
            {isEdit ? "Edit Product" : "Add Product"}
          </h2>
          {isEdit ? (
            <span className="font-mono text-xs text-on-surface-variant">
              {initialProduct.id}
            </span>
          ) : null}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="product-name"
              className="mb-1 block text-xs font-medium text-on-surface"
            >
              Product Name
            </label>
            <input
              id="product-name"
              type="text"
              value={name}
              disabled={loading}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. A4 Paper 500 sheets"
              className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="product-unit"
                className="mb-1 block text-xs font-medium text-on-surface"
              >
                Unit
              </label>
              <input
                id="product-unit"
                type="text"
                value={unit}
                disabled={loading}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="kg, pack, box..."
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
              />
            </div>

            <div>
              <label
                htmlFor="product-price"
                className="mb-1 block text-xs font-medium text-on-surface"
              >
                Unit Price (INR)
              </label>
              <input
                id="product-price"
                type="number"
                step="0.01"
                min="0"
                value={unitPrice}
                disabled={loading}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="250"
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm tabular-nums text-on-surface focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
              />
            </div>
          </div>

          {!isEdit ? (
            <div>
              <label
                htmlFor="product-stock"
                className="mb-1 block text-xs font-medium text-on-surface"
              >
                Initial Stock
              </label>
              <input
                id="product-stock"
                type="number"
                step="1"
                min="0"
                value={stock}
                disabled={loading}
                onChange={(e) => setStock(e.target.value)}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm tabular-nums text-on-surface focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
              />
            </div>
          ) : null}

          {validationError ? (
            <p role="alert" className="text-xs font-medium text-error">
              {validationError}
            </p>
          ) : null}

          {error ? <ErrorState error={error} /> : null}

          <div className="flex justify-end gap-2 pt-2">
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
              {loading ? "Saving..." : isEdit ? "Review Changes" : "Add Product"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
