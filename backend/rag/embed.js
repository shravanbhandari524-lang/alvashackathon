import { z } from "zod";
import { env } from "../config/env.js";
import { runExternal } from "../db/query.js";
import { AppError } from "../middleware/error.middleware.js";

export const EMBEDDING_DIMENSION = 1024;
const COHERE_EMBED_URL = "https://api.cohere.com/v2/embed";

const CohereResponseSchema = z.object({
  embeddings: z.object({
    float: z.array(z.array(z.number()).length(EMBEDDING_DIMENSION)),
  }),
});

/**
 * Generate 1024-dim embeddings via Cohere v2 Embed API.
 * Throws typed AppError on missing key, timeout, or API error.
 */
export async function embedTexts(texts, inputType = "search_query") {
  if (!Array.isArray(texts) || texts.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "texts must be a non-empty array");
  }
  if (!env.embeddingApiKey) {
    throw new AppError(
      503,
      "EMBEDDING_NOT_CONFIGURED",
      "EMBEDDING_API_KEY is not configured in backend/.env",
    );
  }

  return runExternal(
    async () => {
      const res = await fetch(COHERE_EMBED_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.embeddingApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: env.embeddingModel,
          input_type: inputType,
          output_dimension: EMBEDDING_DIMENSION,
          embedding_types: ["float"],
          texts,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json?.message || `HTTP ${res.status}`;
        if (res.status >= 500 || res.status === 429) {
          throw new Error(`Cohere embed transient error (${res.status}): ${msg}`);
        }
        throw new AppError(
          502,
          "EMBEDDING_FAILED",
          `Embedding provider error: ${msg}`,
        );
      }

      const parsed = CohereResponseSchema.safeParse(json);
      if (!parsed.success || parsed.data.embeddings.float.length !== texts.length) {
        throw new AppError(
          502,
          "EMBEDDING_INVALID_RESPONSE",
          "Embedding provider returned an unexpected vector format",
        );
      }

      return parsed.data.embeddings.float;
    },
    { label: "cohere:embed", timeoutMs: 12000, retries: 1 },
  );
}
