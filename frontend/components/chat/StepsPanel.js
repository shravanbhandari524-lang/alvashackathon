"use client";

import { useState } from "react";
import { formatAuditAction } from "@/lib/formatAudit";
import { replaceInlineUuids } from "@/lib/formatId";

function formatStepTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function StepsPanel({ steps = [] }) {
  const [expanded, setExpanded] = useState(false);

  if (!steps.length) return null;

  return (
    <div className="overflow-hidden rounded-lg bg-surface-container-low/75">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between px-3 py-2 text-left transition-colors hover:bg-surface-container-low"
      >
        <span className="flex items-center gap-2 text-xs font-medium text-on-surface">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4 text-primary"
          >
            <path
              fillRule="evenodd"
              d="M3.25 4A2.25 2.25 0 0 0 1 6.25v7.5A2.25 2.25 0 0 0 3.25 16h13.5A2.25 2.25 0 0 0 19 13.75v-7.5A2.25 2.25 0 0 0 16.75 4H3.25Zm2.22 3.22a.75.75 0 0 1 1.06 0l2.25 2.25a.75.75 0 0 1 0 1.06l-2.25 2.25a.75.75 0 0 1-1.06-1.06l1.72-1.72-1.72-1.72a.75.75 0 0 1 0-1.06Zm5.28 4.03a.75.75 0 0 0 0 1.5h3.5a.75.75 0 0 0 0-1.5h-3.5Z"
              clipRule="evenodd"
            />
          </svg>
          <span>Agent Steps / Tool Calls ({steps.length})</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-4 w-4 text-on-surface-variant transition-transform duration-150 ${
            expanded ? "rotate-180" : ""
          }`}
        >
          <path
            fillRule="evenodd"
            d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {expanded ? (
        <div className="divide-y divide-outline-variant/60 border-t border-outline-variant/70 bg-surface-container-lowest">
          {steps.map((step, index) => (
            <div
              key={`${step.name || "step"}-${index}`}
              className="flex items-start justify-between gap-3 px-3 py-2"
            >
              <div className="flex min-w-0 items-start gap-2">
                <span className="shrink-0 rounded bg-secondary-container px-1.5 py-0.5 font-mono text-xs font-semibold uppercase text-on-secondary-container">
                  {step.type || "step"}
                </span>
                <div className="min-w-0">
                  <p title={step.name} className="truncate text-xs font-medium text-on-surface">
                    {formatAuditAction(step.name)}
                  </p>
                  <p className="text-xs text-on-surface-variant break-words">
                    {replaceInlineUuids(step.summary).replace(/__([^_]+)__/g, "$1")}
                  </p>
                </div>
              </div>
              {step.at ? (
                <span className="shrink-0 text-xs tabular-nums text-on-surface-variant">
                  {formatStepTime(step.at)}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
