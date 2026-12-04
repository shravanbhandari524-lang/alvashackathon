import { z } from "zod";
import { retrieve } from "../rag/retrieve.js";
import { createTool } from "./toolWrapper.js";

const PolicyChunkSchema = z.object({
  id: z.string().uuid(),
  doc: z.string(),
  section: z.string(),
  content: z.string(),
  score: z.number(),
  citation: z.string(),
});

export const searchPolicyTool = createTool({
  name: "search_policy",
  inputSchema: z.object({
    query: z.string().trim().min(1, "query is required"),
    limit: z.number().int().min(1).max(10).optional().default(4),
  }),
  outputSchema: z.array(PolicyChunkSchema),
  timeoutMs: 15000,
  run: async ({ query, limit }) => retrieve(query, { matchCount: limit }),
});
