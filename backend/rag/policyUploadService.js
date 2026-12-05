import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { logEvent } from "../audit/logger.js";
import { emitDbChange } from "../db/realtime.js";
import { AppError } from "../middleware/error.middleware.js";
import { chunkPolicyMarkdown, ingestPolicyChunks } from "./ingest.js";

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, "../data/policies/uploads");
const MANIFEST_FILE = path.join(UPLOADS_DIR, "manifest.json");

const MAX_POLICY_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT_RE = /\.(pdf|txt|md)$/i;

/**
 * Parse a single file field from a raw multipart/form-data Buffer without altering binary bytes.
 */
export function parseMultipartSingleFile(rawBody, contentType, expectedField = "file") {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Missing multipart file body");
  }
  const ct = String(contentType || "");
  const boundaryMatch = ct.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    throw new AppError(400, "VALIDATION_ERROR", "Missing multipart boundary header");
  }
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const delim = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from("\r\n\r\n");

  let pos = rawBody.indexOf(delim);
  while (pos !== -1) {
    const partStart = pos + delim.length;
    if (rawBody.subarray(partStart, partStart + 2).equals(Buffer.from("--"))) {
      break; // closing boundary
    }
    const afterBoundary =
      rawBody[partStart] === 0x0d && rawBody[partStart + 1] === 0x0a
        ? partStart + 2
        : partStart;
    const nextDelim = rawBody.indexOf(delim, afterBoundary);
    if (nextDelim === -1) break;

    const headerEnd = rawBody.indexOf(headerSep, afterBoundary);
    if (headerEnd !== -1 && headerEnd < nextDelim) {
      const headersText = rawBody.subarray(afterBoundary, headerEnd).toString("utf8");
      const nameMatch = headersText.match(/name="([^"]+)"/i);
      const filenameMatch = headersText.match(/filename="([^"]*)"/i);
      const typeMatch = headersText.match(/content-type:\s*([^\r\n;]+)/i);

      if (nameMatch?.[1] === expectedField && filenameMatch) {
        let contentEnd = nextDelim;
        if (rawBody[contentEnd - 2] === 0x0d && rawBody[contentEnd - 1] === 0x0a) {
          contentEnd -= 2;
        }
        const fileData = rawBody.subarray(headerEnd + 4, contentEnd);
        return {
          fieldName: expectedField,
          filename: path.basename(filenameMatch[1] || ""),
          mimeType: (typeMatch?.[1] || "application/octet-stream").trim(),
          buffer: fileData,
        };
      }
    }
    pos = nextDelim;
  }

  throw new AppError(400, "VALIDATION_ERROR", `Multipart field '${expectedField}' is required`);
}

async function extractTextFromFile(buffer, ext) {
  if (ext === ".txt" || ext === ".md") {
    return buffer.toString("utf8").replace(/^\uFEFF/, "").trim();
  }
  if (ext === ".pdf") {
    const tmpPath = path.join(os.tmpdir(), `vendora-policy-${crypto.randomUUID()}.pdf`);
    try {
      await fs.writeFile(tmpPath, buffer);
      const { stdout } = await execFileAsync("pdftotext", ["-layout", tmpPath, "-"], {
        timeout: 8000,
        maxBuffer: 6 * 1024 * 1024,
      });
      return String(stdout || "").trim();
    } catch (err) {
      throw new AppError(
        400,
        "PDF_EXTRACT_FAILED",
        `Could not read text from PDF: ${err?.message || "Invalid PDF"}`,
      );
    } finally {
      await fs.unlink(tmpPath).catch(() => {});
    }
  }
  throw new AppError(400, "INVALID_FILE_TYPE", "Only .pdf, .txt, or .md files are supported");
}

async function readManifest() {
  try {
    const raw = await fs.readFile(MANIFEST_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeManifest(items) {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.writeFile(MANIFEST_FILE, JSON.stringify(items, null, 2), "utf8");
}

export async function listUploadedPolicies() {
  const rows = await readManifest();
  return {
    policies: rows.map((r) => ({
      id: r.id,
      name: r.name,
      size: Number(r.size ?? 0),
      uploadedAt: r.uploadedAt || null,
      status: r.status || "Uploaded",
      chunkCount: Number(r.chunkCount ?? 0),
    })),
    note: null,
  };
}

export async function uploadAndIngestPolicy({ rawBody, contentType, actor = "admin" }) {
  const part = parseMultipartSingleFile(rawBody, contentType, "file");
  const originalName = part.filename;
  if (!originalName) {
    throw new AppError(400, "VALIDATION_ERROR", "Policy filename is required");
  }
  const extMatch = originalName.match(ALLOWED_EXT_RE);
  if (!extMatch) {
    throw new AppError(
      400,
      "INVALID_FILE_TYPE",
      "Unsupported file type. Please upload a .pdf, .txt, or .md file.",
    );
  }
  const ext = extMatch[0].toLowerCase();
  const size = part.buffer.length;
  if (size <= 0) {
    throw new AppError(400, "EMPTY_FILE", "The selected policy file is empty");
  }
  if (size > MAX_POLICY_BYTES) {
    throw new AppError(413, "FILE_TOO_LARGE", "Policy file exceeds the 5 MB limit");
  }

  const text = await extractTextFromFile(part.buffer, ext);
  if (!text) {
    throw new AppError(
      400,
      "EMPTY_POLICY_TEXT",
      "No readable text was found in the uploaded policy file.",
    );
  }

  const chunks = chunkPolicyMarkdown(originalName, text);
  if (chunks.length === 0) {
    throw new AppError(400, "EMPTY_POLICY_TEXT", "No policy content chunks could be extracted");
  }

  const ingestResult = await ingestPolicyChunks(chunks, {
    actor,
    replaceDoc: chunks[0].doc,
  });

  const id = crypto.randomUUID();
  const safeBase = originalName.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
  const storedName = `${id.slice(0, 8)}_${safeBase}`;
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOADS_DIR, storedName), part.buffer);

  const record = {
    id,
    name: originalName,
    storedName,
    size,
    uploadedAt: new Date().toISOString(),
    status: "Uploaded",
    chunkCount: ingestResult.count,
  };

  const manifest = await readManifest();
  manifest.unshift(record);
  await writeManifest(manifest);

  await logEvent({
    actor,
    role: "admin",
    action: "admin:upload_policy",
    source: "policyUploadService",
    input: { filename: originalName, size, ext },
    output: { id: record.id, chunkCount: record.chunkCount, doc: chunks[0].doc },
    status: "ok",
  });

  emitDbChange({ table: "policy_chunks", eventType: "INSERT", recordId: record.id });

  return {
    file: {
      id: record.id,
      name: record.name,
      size: record.size,
      uploadedAt: record.uploadedAt,
      status: record.status,
      chunkCount: record.chunkCount,
    },
    note: null,
  };
}
