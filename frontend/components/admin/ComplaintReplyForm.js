"use client";

import { useState } from "react";
import ErrorState from "@/components/ErrorState";

export default function ComplaintReplyForm({ complaintId, onSendReply }) {
  const [message, setMessage] = useState("");
  const [validationError, setValidationError] = useState("");
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    const trimmed = message.trim();
    if (!trimmed) {
      setValidationError("Please enter a reply message before sending.");
      return;
    }

    setValidationError("");
    setSubmitError(null);
    setSubmitting(true);

    try {
      await onSendReply(complaintId, trimmed);
      setMessage("");
    } catch (err) {
      setSubmitError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-2.5 border-t border-outline-variant/65 pt-3.5"
    >
      <label
        htmlFor={`reply-${complaintId}`}
        className="block text-xs font-medium text-on-surface"
      >
        Owner Reply
      </label>
      <textarea
        id={`reply-${complaintId}`}
        rows={2}
        value={message}
        disabled={submitting}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Write a clear response to the customer... (type 'simulate error' in mock mode to test error state)"
        className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-2.5 font-body text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container disabled:opacity-60"
      />

      {validationError ? (
        <p role="alert" className="text-xs font-medium text-error">
          {validationError}
        </p>
      ) : null}

      {submitError ? <ErrorState error={submitError} /> : null}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="min-h-9 rounded-lg bg-primary-container px-4 py-1.5 text-sm font-medium text-on-primary transition-colors hover:bg-primary disabled:opacity-50"
        >
          {submitting ? "Sending..." : "Send Reply"}
        </button>
      </div>
    </form>
  );
}
