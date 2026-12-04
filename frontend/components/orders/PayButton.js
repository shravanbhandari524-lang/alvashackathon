"use client";

export default function PayButton({
  onPay,
  disabled = false,
  isProcessing = false,
  label = "Pay now",
}) {
  return (
    <button
      type="button"
      disabled={disabled || isProcessing}
      onClick={onPay}
      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary transition-colors hover:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="currentColor"
        className="h-4 w-4 shrink-0"
      >
        <path
          fillRule="evenodd"
          d="M2.5 4A1.5 1.5 0 0 0 1 5.5V6h18v-.5A1.5 1.5 0 0 0 17.5 4h-15ZM19 8.5H1v6A1.5 1.5 0 0 0 2.5 16h15a1.5 1.5 0 0 0 1.5-1.5v-6ZM3 13.25a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 0 1.5h-1.5a.75.75 0 0 1-.75-.75Zm4.75-.75a.75.75 0 0 0 0 1.5h3.5a.75.75 0 0 0 0-1.5h-3.5Z"
          clipRule="evenodd"
        />
      </svg>
      <span>{isProcessing ? "Processing..." : label}</span>
    </button>
  );
}
