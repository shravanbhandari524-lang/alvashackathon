"use client";

export default function SuggestionChips({ suggestions = [], onSelect, disabled = false }) {
  if (!suggestions.length) return null;

  return (
    <div className="flex flex-col gap-2 border-t border-outline-variant/60 pt-3">
      <span className="text-xs font-medium text-on-surface-variant">
        Try asking:
      </span>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((text) => (
          <button
            key={text}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(text)}
            className="min-h-9 rounded-lg border border-outline-variant bg-secondary-container/55 px-3.5 py-2 text-left font-body text-xs font-medium leading-snug text-primary transition-colors hover:border-primary/40 hover:bg-secondary-container disabled:cursor-not-allowed disabled:opacity-50"
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
