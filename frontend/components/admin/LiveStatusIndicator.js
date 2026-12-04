"use client";

const STATUS_STYLE_MAP = {
  live: {
    label: "Live",
    pill: "border-primary/20 bg-secondary-container text-on-secondary-container",
    dot: "bg-primary-container animate-pulse",
  },
  connecting: {
    label: "Connecting",
    pill: "border-outline-variant bg-surface-container-low text-on-surface-variant",
    dot: "bg-outline animate-pulse",
  },
  reconnecting: {
    label: "Reconnecting",
    pill: "border-tertiary/25 bg-tertiary-fixed text-tertiary",
    dot: "bg-tertiary animate-pulse",
  },
  offline: {
    label: "Offline",
    pill: "border-error/25 bg-error-container text-on-error-container",
    dot: "bg-error",
  },
};

export default function LiveStatusIndicator({
  status = "connecting",
  isPollingFallback = false,
}) {
  const config = STATUS_STYLE_MAP[status] || STATUS_STYLE_MAP.offline;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        role="status"
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${config.pill}`}
      >
        <span className={`h-2 w-2 rounded-full ${config.dot}`} />
        <span>
          {config.label}
          {isPollingFallback ? " · Polling" : ""}
        </span>
      </span>

      {isPollingFallback ? (
        <span className="text-xs font-medium text-tertiary">
          Stream unreachable — polling audit history every 10s
        </span>
      ) : null}
    </div>
  );
}
