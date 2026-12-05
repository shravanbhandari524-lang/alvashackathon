"use client";

import Empty from "@/components/Empty";

export default function MetricsPanel({ metrics }) {
  if (!metrics) {
    return (
      <Empty
        title="No efficiency metrics available"
        description="Vendora AI task metrics were not returned by the server."
      />
    );
  }

  const tasksHandled =
    metrics.tasksHandled !== undefined && metrics.tasksHandled !== null
      ? metrics.tasksHandled
      : null;

  const agentSeconds =
    metrics.averageAgentTimeSeconds !== undefined &&
    metrics.averageAgentTimeSeconds !== null
      ? Number(metrics.averageAgentTimeSeconds)
      : null;

  const baselineSeconds =
    metrics.manualBaselineSeconds !== undefined &&
    metrics.manualBaselineSeconds !== null
      ? Number(metrics.manualBaselineSeconds)
      : null;

  const hasTimingPair =
    Number.isFinite(agentSeconds) &&
    Number.isFinite(baselineSeconds) &&
    baselineSeconds > 0;

  let timeSavedDisplay = "—";
  if (
    metrics.timeSavedPercent !== undefined &&
    metrics.timeSavedPercent !== null &&
    Number.isFinite(Number(metrics.timeSavedPercent))
  ) {
    timeSavedDisplay = `${Number(metrics.timeSavedPercent)}%`;
  } else if (hasTimingPair) {
    const computed = Math.round(
      ((baselineSeconds - agentSeconds) / baselineSeconds) * 100
    );
    timeSavedDisplay = `${computed}%`;
  }

  const barPercent = hasTimingPair
    ? Math.max(0, Math.min(100, (agentSeconds / baselineSeconds) * 100))
    : null;

  return (
    <section
      aria-labelledby="metrics-panel-heading"
      className="space-y-5 rounded-xl border border-outline-variant bg-surface-container-lowest p-5 sm:p-6"
    >
      <div>
        <h2
          id="metrics-panel-heading"
          className="text-lg font-semibold tracking-tight text-on-surface"
        >
          Vendora AI Efficiency
        </h2>
        <p className="mt-0.5 text-xs text-on-surface-variant">
          Measured agent handling time compared against manual baseline
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="space-y-1">
          <p className="text-xs font-medium text-on-surface-variant">
            Tasks Handled
          </p>
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-on-surface">
            {tasksHandled !== null ? tasksHandled : "—"}
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-medium text-on-surface-variant">
            Average Agent Time vs Manual Baseline
          </p>
          <p className="text-2xl font-semibold tracking-tight tabular-nums">
            <span className="text-primary">
              {Number.isFinite(agentSeconds) ? `${agentSeconds}s` : "—"}
            </span>
            <span className="mx-1.5 text-sm font-normal text-on-surface-variant">
              vs
            </span>
            <span className="text-on-surface-variant">
              {Number.isFinite(baselineSeconds) ? `${baselineSeconds}s` : "—"}
            </span>
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-medium text-on-surface-variant">
            Time Saved
          </p>
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-primary">
            {timeSavedDisplay}
          </p>
        </div>
      </div>

      {barPercent !== null ? (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <span className="font-medium text-primary">
              Agent Time: {agentSeconds}s ({barPercent.toFixed(1)}%)
            </span>
            <span className="text-on-surface-variant">
              Manual Baseline: {baselineSeconds}s (100%)
            </span>
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded-lg bg-surface-container">
            <div
              className="h-full rounded-lg bg-primary-container"
              style={{ width: `${barPercent}%` }}
              title={`Agent Time: ${agentSeconds}s`}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
