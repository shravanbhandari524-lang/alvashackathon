"use client";

import StatusBadge from "@/components/admin/StatusBadge";
import {
  formatAuditAction,
  formatAuditActor,
  formatAuditRole,
  formatAuditSummary,
} from "@/lib/formatAudit";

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
  const actorLabel = formatAuditActor(event.actor, event.role);
  const roleLabel = formatAuditRole(event.role);
  const actionLabel = formatAuditAction(event.action);
  const inputLabel = formatAuditSummary(event.inputSummary, event.input_summary);
  const outputLabel = formatAuditSummary(event.outputSummary, event.output_summary);

  return (
    <tr className="transition-colors hover:bg-surface-container-low/50">
      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-on-surface-variant">
        {formatTimestamp(event.timestamp)}
      </td>
      <td
        title={event.actor || ""}
        className="whitespace-nowrap px-4 py-3 text-xs font-medium text-on-surface"
      >
        {actorLabel}
      </td>
      <td className="whitespace-nowrap px-4 py-3">
        <span className="inline-flex items-center rounded-lg border border-outline-variant bg-surface-container-low px-2 py-0.5 text-xs font-medium text-on-surface-variant">
          {roleLabel}
        </span>
      </td>
      <td
        title={event.action || ""}
        className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-primary"
      >
        {actionLabel}
      </td>
      <td
        title={event.inputSummary || ""}
        className="max-w-xs px-4 py-3 text-sm leading-relaxed text-on-surface break-words"
      >
        {inputLabel}
      </td>
      <td
        title={event.outputSummary || ""}
        className="max-w-xs px-4 py-3 text-sm leading-relaxed text-on-surface-variant break-words"
      >
        {outputLabel}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right">
        <StatusBadge status={event.status} />
      </td>
    </tr>
  );
}
