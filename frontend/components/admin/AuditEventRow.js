"use client";

import StatusBadge from "@/components/admin/StatusBadge";

function formatTimestamp(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export default function AuditEventRow({ event }) {
  return (
    <tr className="transition-colors hover:bg-surface-container-low/50">
      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-on-surface-variant">
        {formatTimestamp(event.timestamp)}
      </td>
      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-on-surface">
        {event.actor || "—"}
      </td>
      <td className="whitespace-nowrap px-4 py-3">
        <span className="inline-flex items-center rounded-lg border border-outline-variant bg-surface-container-low px-2 py-0.5 text-xs font-medium capitalize text-on-surface-variant">
          {event.role || "—"}
        </span>
      </td>
      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-primary">
        {event.action || "—"}
      </td>
      <td className="max-w-xs px-4 py-3 text-sm leading-relaxed text-on-surface break-words">
        {event.inputSummary || "—"}
      </td>
      <td className="max-w-xs px-4 py-3 text-sm leading-relaxed text-on-surface-variant break-words">
        {event.outputSummary || "—"}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right">
        <StatusBadge status={event.status} />
      </td>
    </tr>
  );
}
