import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { AppError } from "../middleware/error.middleware.js";
import { embedTexts } from "./embed.js";

/**
 * Retrieve relevant policy chunks using Supabase hybrid_search (FTS + pgvector + RRF).
 * Never fabricates policies on failure.
 */
export async function retrieve(query, { matchCount = 4 } = {}) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) {
    throw new AppError(400, "VALIDATION_ERROR", "query cannot be empty");
  }

  const [queryEmbedding] = await embedTexts([cleanQuery], "search_query");

  const { data, error } = await runExternal(
    () =>
      supabase.rpc("hybrid_search", {
        query_text: cleanQuery,
        query_embedding: queryEmbedding,
        match_count: matchCount,
      }),
    { label: "supabase:hybrid_search" },
  );

  if (error) {
    if (
      error.code === "42883" ||
      error.code === "42P01" ||
      error.code === "PGRST202" ||
      /hybrid_search|policy_chunks/i.test(error.message)
    ) {
      throw new AppError(
        503,
        "POLICY_INDEX_UNAVAILABLE",
        "Policy hybrid_search is not ready in Supabase. Apply backend/sql/proposed/policy_chunks.sql and run policy ingestion.",
      );
    }
    throw new AppError(
      502,
      "POLICY_RETRIEVAL_FAILED",
      `Policy retrieval failed: ${error.message}`,
    );
  }

  return (data || []).map((row) => ({
    id: row.id,
    doc: row.doc,
    section: row.section,
    content: row.content,
    score: Number(Number(row.score ?? 0).toFixed(6)),
    citation: `${row.doc} — ${row.section}`,
  }));
}
