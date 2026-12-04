"use client";

const STATUS_MAP = {
  in_stock: {
    label: "In Stock",
    classes: "border-primary/20 bg-secondary-container text-on-secondary-container",
  },
  low_stock: {
    label: "Low Stock",
    classes: "border-tertiary/20 bg-tertiary-fixed text-tertiary",
  },
  out_of_stock: {
    label: "Out of Stock",
    classes: "border-error/20 bg-error-container text-on-error-container",
  },
  open: {
    label: "Open",
    classes: "border-tertiary/20 bg-tertiary-fixed text-tertiary",
  },
  replied: {
    label: "Replied",
    classes: "border-primary/20 bg-secondary-container text-on-secondary-container",
  },
  approved: {
    label: "Approved",
    classes: "border-primary/20 bg-secondary-container text-on-secondary-container",
  },
  auto_approved: {
    label: "Auto-Approved",
    classes: "border-primary/20 bg-secondary-container text-on-secondary-container",
  },
  rejected: {
    label: "Rejected",
    classes: "border-error/20 bg-error-container text-on-error-container",
  },
  cancelled: {
    label: "Cancelled",
    classes: "border-outline-variant bg-surface-container text-on-surface-variant",
  },
  resolved: {
    label: "Resolved",
    classes: "border-primary/20 bg-secondary-container text-on-secondary-container",
  },
  paid: {
    label: "Paid",
    classes: "border-primary/20 bg-secondary-container text-on-secondary-container",
  },
  refunded: {
    label: "Refunded",
    classes: "border-outline-variant bg-surface-container text-on-surface-variant",
  },
  ok: {
    label: "Success",
    classes: "border-primary/20 bg-secondary-container text-on-secondary-container",
  },
  pending_owner_approval: {
    label: "Pending Owner Approval",
    classes: "border-tertiary/20 bg-tertiary-fixed text-tertiary",
  },
  pending: {
    label: "Pending",
    classes: "border-tertiary/20 bg-tertiary-fixed text-tertiary",
  },
  success: {
    label: "Success",
    classes: "border-primary/20 bg-secondary-container text-on-secondary-container",
  },
  pending_approval: {
    label: "Pending Approval",
    classes: "border-tertiary/20 bg-tertiary-fixed text-tertiary",
  },
  escalated: {
    label: "Escalated",
    classes: "border-tertiary/30 bg-tertiary-container text-on-tertiary",
  },
  error: {
    label: "Error",
    classes: "border-error/20 bg-error-container text-on-error-container",
  },
};

export default function StatusBadge({ status, label = null }) {
  const key = String(status || "").toLowerCase();
  const entry = STATUS_MAP[key] || {
    label: String(status || "Unknown")
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    classes: "border-outline-variant bg-surface-container text-on-surface-variant",
  };

  return (
    <span
      className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-medium capitalize ${entry.classes}`}
    >
      {label || entry.label}
    </span>
  );
}
