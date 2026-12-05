import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";
import { embedTexts } from "./embed.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POLICIES_DIR = path.resolve(__dirname, "../data/policies");

/**
 * Split a policy markdown, text, or extracted PDF document into section chunks
 * for hybrid retrieval.
 */
export function chunkPolicyMarkdown(filename, markdown) {
  const docName = String(filename || "policy").replace(/\.(md|txt|pdf)$/i, "");
  const lines = String(markdown || "").split(/\r?\n/);

  let docTitle = docName;
  let currentSection = "Overview";
  let buffer = [];
  const chunks = [];
  let sawSubheading = false;

  const pushChunk = (sectionLabel, content) => {
    const cleanContent = String(content || "").trim();
    if (!cleanContent) return;
    const slug = `${docName}::${sectionLabel}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    chunks.push({
      chunk_key: slug,
      doc: docName,
      section: sectionLabel,
      content: `${docTitle} — ${sectionLabel}\n${cleanContent}`,
    });
  };

  const flush = () => {
    const content = buffer.join("\n").trim();
    buffer = [];
    if (!content) return;

    if (!sawSubheading && content.length > 1600) {
      const paragraphs = content.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      let partIdx = 1;
      let partBuf = "";
      for (const para of paragraphs) {
        if (partBuf && partBuf.length + para.length + 2 > 1400) {
          pushChunk(`Part ${partIdx++}`, partBuf);
          partBuf = para;
        } else {
          partBuf = partBuf ? `${partBuf}\n\n${para}` : para;
        }
      }
      if (partBuf) {
        pushChunk(partIdx === 1 ? currentSection : `Part ${partIdx}`, partBuf);
      }
      return;
    }

    pushChunk(currentSection, content);
  };

  for (const line of lines) {
    if (line.startsWith("# ")) {
      docTitle = line.slice(2).trim() || docName;
      continue;
    }
    if (line.startsWith("## ")) {
      flush();
      sawSubheading = true;
      currentSection = line.slice(3).trim() || "Section";
      continue;
    }
    buffer.push(line);
  }
  flush();

  return chunks;
}

export async function loadPolicyChunks() {
  const files = (await fs.readdir(POLICIES_DIR))
    .filter((f) => /\.(md|txt)$/i.test(f))
    .sort();

  const all = [];
  for (const file of files) {
    const raw = await fs.readFile(path.join(POLICIES_DIR, file), "utf8");
    all.push(...chunkPolicyMarkdown(file, raw));
  }
  return all;
}

/**
 * Embed and upsert a set of policy chunks into Supabase policy_chunks.
 */
export async function ingestPolicyChunks(chunks, { actor = "system", replaceDoc = null } = {}) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    throw new AppError(400, "NO_POLICIES", "No policy chunks to ingest");
  }

  const vectors = await embedTexts(
    chunks.map((c) => c.content),
    "search_document",
  );

  const now = new Date().toISOString();
  const rows = chunks.map((c, idx) => ({
    chunk_key: c.chunk_key,
    doc: c.doc,
    section: c.section,
    content: c.content,
    embedding: vectors[idx],
    updated_at: now,
  }));

  if (replaceDoc) {
    await runExternal(
      () => supabase.from("policy_chunks").delete().eq("doc", replaceDoc),
      { label: "supabase:policy_delete_doc" },
    );
  }

  const { data, error } = await runExternal(
    () =>
      supabase
        .from("policy_chunks")
        .upsert(rows, { onConflict: "chunk_key" })
        .select("id, chunk_key, doc, section"),
    { label: "supabase:policy_ingest" },
  );

  if (error) {
    if (
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      /policy_chunks/i.test(error.message)
    ) {
      throw new AppError(
        503,
        "POLICY_TABLE_MISSING",
        "Table 'policy_chunks' does not exist in Supabase yet. Apply backend/sql/proposed/policy_chunks.sql first.",
      );
    }
    throw new AppError(
      502,
      "POLICY_INGEST_FAILED",
      `Failed to upsert policy chunks: ${error.message}`,
    );
  }

  await logEvent({
    actor,
    role: actor === "system" ? "system" : "admin",
    action: "rag:ingest",
    source: "rag",
    input: { chunkCount: chunks.length, doc: replaceDoc || "all" },
    output: { upserted: data?.length ?? rows.length },
    status: "ok",
  });

  return { count: data?.length ?? rows.length, chunks: data || [] };
}

/**
 * Read, chunk, embed, and upsert all policy documents into Supabase policy_chunks.
 * Safe to re-run (upserts by chunk_key).
 */
export async function ingestPolicies() {
  const chunks = await loadPolicyChunks();
  if (chunks.length === 0) {
    throw new AppError(400, "NO_POLICIES", "No policy files found");
  }
  return ingestPolicyChunks(chunks, { actor: "system" });
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  ingestPolicies()
    .then((res) => {
      console.log(`Policy ingestion complete: ${res.count} chunks upserted.`);
      process.exit(0);
    })
    .catch((err) => {
      console.error(`Policy ingestion failed [${err.code || "ERR"}]: ${err.message}`);
      process.exit(1);
    });
}
