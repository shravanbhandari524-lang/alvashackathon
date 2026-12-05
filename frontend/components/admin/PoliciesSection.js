"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, RefreshCw, TriangleAlert, Upload } from "lucide-react";
import {
  isMockMode,
  listPolicies,
  toErrorInfo,
  uploadPolicy,
} from "@/lib/api";

const ALLOWED_EXTENSIONS_RE = /\.(pdf|txt|md)$/i;
const MAX_POLICY_BYTES = 5 * 1024 * 1024;
const UNAVAILABLE_MESSAGE =
  "Policy upload is not available on this server yet. Policies are currently loaded by the owner through the ingestion script.";

function validatePolicyFile(file) {
  if (!file || !file.name) {
    return "Please select a policy file to upload.";
  }
  if (!ALLOWED_EXTENSIONS_RE.test(file.name)) {
    return "Unsupported file type. Please upload a .pdf, .txt, or .md file.";
  }
  const size = Number(file.size ?? 0);
  if (!Number.isFinite(size) || size <= 0) {
    return "The selected file is empty. Please choose a non-empty .pdf, .txt, or .md file.";
  }
  if (size > MAX_POLICY_BYTES) {
    return "File is too large. Maximum allowed size is 5 MB.";
  }
  return null;
}

function formatBytes(bytes) {
  const n = Number(bytes ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatPolicyDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function formatPolicyError(err) {
  if (!err) return "";
  const status = Number(err?.status ?? 0);
  const code = String(err?.code || "");
  if (
    status === 404 ||
    status === 405 ||
    status === 501 ||
    status === 0 ||
    code === "NETWORK_ERROR" ||
    code === "BACKEND_NOT_CONFIGURED"
  ) {
    return UNAVAILABLE_MESSAGE;
  }
  return toErrorInfo(err).message;
}

export default function PoliciesSection({ toast }) {
  const mocksEnabled = isMockMode();
  const [items, setItems] = useState([]);
  const [policyNote, setPolicyNote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef(null);
  const uploadingRef = useRef(false);

  const fetchPolicies = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await listPolicies();
      setItems(Array.isArray(res?.items) ? res.items : []);
      setPolicyNote(res?.note || null);
    } catch (err) {
      setItems([]);
      setPolicyNote(null);
      setLoadError(formatPolicyError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listPolicies()
      .then((res) => {
        if (!active) return;
        setItems(Array.isArray(res?.items) ? res.items : []);
        setPolicyNote(res?.note || null);
        setLoadError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setItems([]);
        setPolicyNote(null);
        setLoadError(formatPolicyError(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFileSelected = async (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (!file) return;

    if (uploadingRef.current) return;

    const validationError = validatePolicyFile(file);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    uploadingRef.current = true;
    setUploading(true);
    setUploadError(null);

    try {
      const res = await uploadPolicy(file);
      if (res?.item) {
        setItems((prev) => [res.item, ...prev.filter((p) => p.id !== res.item.id)]);
      }
      if (res?.note) {
        setPolicyNote(res.note);
      }
      setLoadError(null);
      toast?.(`Uploaded "${res?.item?.name || file.name}"`);
    } catch (err) {
      setUploadError(formatPolicyError(err));
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  };

  return (
    <section
      aria-label="Company policies"
      className="cb-pane grid gap-[18px] p-4 sm:px-[22px] sm:py-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-[260px]">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
              Company policies
            </h2>
            {mocksEnabled && (
              <span className="cb-well cb-muted rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                Sample mode: nothing is saved
              </span>
            )}
          </div>
          <p className="cb-faint mt-1 text-[13px]">
            Upload your cancellation, return, payment and delivery policies. The assistant uses them to answer customers and to decide returns.
          </p>
        </div>

        <div className="flex flex-none items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
            onChange={handleFileSelected}
            disabled={uploading}
            aria-label="Choose policy file"
            className="sr-only"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => {
              if (!uploadingRef.current) {
                fileInputRef.current?.click();
              }
            }}
            className="cb-btn cb-btn-ink cb-btn-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload size={14} aria-hidden="true" />
            <span>{uploading ? "Uploading..." : "Upload custom policies"}</span>
          </button>
        </div>
      </header>

      {uploadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[14px] border border-[var(--cb-down)]/40 bg-[var(--cb-down-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--cb-down)]"
        >
          <TriangleAlert size={16} className="mt-0.5 flex-none" aria-hidden="true" />
          <span>{uploadError}</span>
        </div>
      )}

      {loading ? (
        <div
          role="status"
          aria-live="polite"
          className="cb-well flex items-center gap-2.5 rounded-[14px] px-4 py-4 text-[13px] font-semibold cb-muted"
        >
          <RefreshCw size={15} className="animate-spin" aria-hidden="true" />
          <span>Loading company policies...</span>
        </div>
      ) : loadError && loadError !== uploadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--cb-down)]/40 bg-[var(--cb-down-soft)] px-4 py-3 text-[13px] text-[var(--cb-down)]"
        >
          <span className="flex items-start gap-2 font-medium">
            <TriangleAlert size={16} className="mt-0.5 flex-none" aria-hidden="true" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={fetchPolicies}
            className="cb-btn cb-btn-sm"
          >
            <RefreshCw size={13} aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="cb-well grid place-items-center gap-1 rounded-[14px] px-4 py-8 text-center">
          <FileText size={20} className="cb-faint mb-1" aria-hidden="true" />
          <p className="text-[13.5px] font-semibold">No custom policies uploaded yet</p>
          <p className="cb-faint text-xs">
            Supported formats: .pdf, .txt, or .md (max 5 MB).
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[16px] border border-[var(--cb-line)]">
          <div className="cb-scroll overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                  <th scope="col" className="border-b border-[var(--cb-line)] py-2.5 pl-4 pr-3 font-semibold">
                    File
                  </th>
                  <th scope="col" className="border-b border-[var(--cb-line)] px-3 py-2.5 font-semibold">
                    Size
                  </th>
                  <th scope="col" className="border-b border-[var(--cb-line)] px-3 py-2.5 font-semibold">
                    Date
                  </th>
                  <th scope="col" className="border-b border-[var(--cb-line)] py-2.5 pl-3 pr-4 text-right font-semibold">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-[var(--cb-line)] last:border-b-0"
                  >
                    <td className="py-2.5 pl-4 pr-3 font-semibold">
                      <span className="inline-flex items-center gap-2">
                        <FileText size={14} className="cb-muted flex-none" aria-hidden="true" />
                        <span className="truncate max-w-[260px]" title={item.name}>
                          {item.name}
                        </span>
                      </span>
                    </td>
                    <td className="cb-muted whitespace-nowrap px-3 py-2.5">
                      {formatBytes(item.size)}
                    </td>
                    <td className="cb-muted whitespace-nowrap px-3 py-2.5">
                      {formatPolicyDate(item.uploadedAt)}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pl-3 pr-4 text-right">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cb-up-soft)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--cb-up)]">
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {policyNote ? <p className="cb-faint text-xs">{policyNote}</p> : null}
    </section>
  );
}
