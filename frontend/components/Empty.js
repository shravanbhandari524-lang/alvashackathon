"use client";

export default function Empty({
  title = "Nothing here yet",
  description = "No records found for this view.",
}) {
  return (
    <div className="rounded border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-sm text-slate-600">
      <p className="font-medium text-slate-800">{title}</p>
      {description ? <p className="mt-1 text-slate-500">{description}</p> : null}
    </div>
  );
}
