"use client";

export default function Composer({
  value,
  onChange,
  onSend,
  disabled = false,
}) {
  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && String(value || "").trim()) {
        onSend();
      }
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!disabled && String(value || "").trim()) {
      onSend();
    }
  }

  return (
    <div className="sticky bottom-0 z-20 border-t border-outline-variant bg-surface-container-lowest/95 backdrop-blur">
      <form
        onSubmit={handleSubmit}
        className="mx-auto flex w-full max-w-3xl items-end gap-2.5 px-4 py-3"
      >
        <textarea
          rows={2}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Message input"
          placeholder="Type in English, Hinglish, or हिंदी... (Enter to send, Shift+Enter for newline)"
          className="min-h-12 max-h-36 flex-1 resize-y rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 font-body text-sm leading-[1.6] text-on-surface placeholder:text-on-surface-variant focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container disabled:cursor-not-allowed disabled:bg-surface-container-low/50 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={disabled || !String(value || "").trim()}
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-primary-container px-4 py-2.5 text-sm font-medium text-on-primary transition-colors hover:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span>{disabled ? "Sending..." : "Send"}</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4"
          >
            <path d="M3.105 2.288a.75.75 0 0 0-.826.95l1.414 4.926A1.5 1.5 0 0 0 5.135 9.25h6.115a.75.75 0 0 1 0 1.5H5.135a1.5 1.5 0 0 0-1.442 1.086l-1.414 4.926a.75.75 0 0 0 .826.95 28.897 28.897 0 0 0 15.293-7.155.75.75 0 0 0 0-1.114A28.897 28.897 0 0 0 3.105 2.288Z" />
          </svg>
        </button>
      </form>
    </div>
  );
}
