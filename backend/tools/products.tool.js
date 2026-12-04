import { z } from "zod";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { AppError } from "../middleware/error.middleware.js";
import { matchProduct } from "./match.js";
import { createTool } from "./toolWrapper.js";

const ProductSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  unitPrice: z.number().nullable(),
  stock: z.number(),
  inStock: z.boolean(),
});

const ProductDetailSchema = ProductSummarySchema.extend({
  unit: z.string().nullable(),
});

const StockCheckSchema = z.object({
  productId: z.string().uuid(),
  name: z.string(),
  requestedQuantity: z.number().positive(),
  availableStock: z.number(),
  inStock: z.boolean(),
  sufficient: z.boolean(),
  shortfall: z.number(),
});

function isDeletedProduct(row) {
  return row?.is_deleted === true || Boolean(row?.deleted_at);
}

function toProductSummary(row) {
  const stock = Number(row.current_stock ?? 0);
  const rawPrice = row.unit_price ?? row.price ?? null;
  const unitPrice =
    rawPrice !== null && rawPrice !== undefined ? Number(rawPrice) : null;
  return {
    id: row.id,
    name: row.name,
    unitPrice: Number.isFinite(unitPrice) ? unitPrice : null,
    stock: Number.isFinite(stock) ? stock : 0,
    inStock: stock > 0,
  };
}

function sanitizeToken(token) {
  return token.replace(/[%_,()."'\\]/g, "").trim();
}

function scoreProduct(row, normalizedQuery, tokens, fuzzyScore = 0) {
  const nameLower = String(row.name || "").toLowerCase();
  let score = fuzzyScore;
  if (normalizedQuery && nameLower === normalizedQuery) score += 2.0;
  else if (normalizedQuery && nameLower.includes(normalizedQuery)) score += 1.0;

  if (tokens.length > 0) {
    let tokenHits = 0;
    for (const t of tokens) {
      if (nameLower.includes(t)) tokenHits++;
    }
    score += (tokenHits / tokens.length) * 0.8;
  }
  return score;
}

export const searchProductsTool = createTool({
  name: "search_products",
  inputSchema: z.object({
    query: z.string().trim().optional().default(""),
    limit: z.number().int().min(1).max(50).optional().default(10),
  }),
  outputSchema: z.array(ProductSummarySchema),
  run: async ({ query, limit }) => {
    const cleanQuery = query.trim();

    if (!cleanQuery) {
      const { data, error } = await runExternal(
        () =>
          supabase
            .from("products")
            .select("*")
            .order("name", { ascending: true })
            .limit(limit),
        { label: "supabase:search_products_all" },
      );
      if (error) {
        throw new AppError(502, "DB_ERROR", `Product search failed: ${error.message}`);
      }
      return (data || []).filter((r) => !isDeletedProduct(r)).map(toProductSummary);
    }

    const normalizedQuery = cleanQuery.toLowerCase();
    const tokens = [
      ...new Set(
        normalizedQuery
          .split(/\s+/)
          .map(sanitizeToken)
          .filter((t) => t.length >= 2)
          .slice(0, 5),
      ),
    ];

    const orFilters = [`name.ilike.%${sanitizeToken(cleanQuery)}%`];
    for (const t of tokens) {
      orFilters.push(`name.ilike.%${t}%`);
    }

    const [sqlRes, fuzzyRes] = await Promise.all([
      runExternal(
        () =>
          supabase
            .from("products")
            .select("*")
            .or(orFilters.join(","))
            .limit(Math.max(limit * 2, 20)),
        { label: "supabase:search_products_ilike" },
      ),
      matchProduct(cleanQuery).catch(() => ({ candidates: [] })),
    ]);

    if (sqlRes.error) {
      throw new AppError(
        502,
        "DB_ERROR",
        `Product search failed: ${sqlRes.error.message}`,
      );
    }

    const byId = new Map();
    for (const row of sqlRes.data || []) {
      if (!isDeletedProduct(row)) {
        byId.set(row.id, { row, fuzzyScore: 0 });
      }
    }

    const missingIds = [];
    const fuzzyScores = new Map();
    for (const cand of fuzzyRes?.candidates || []) {
      fuzzyScores.set(cand.product_id, cand.score || 0);
      if (byId.has(cand.product_id)) {
        byId.get(cand.product_id).fuzzyScore = cand.score || 0;
      } else {
        missingIds.push(cand.product_id);
      }
    }

    if (missingIds.length > 0) {
      const { data: extraRows, error: extraErr } = await runExternal(
        () => supabase.from("products").select("*").in("id", missingIds),
        { label: "supabase:search_products_candidates" },
      );
      if (!extraErr && extraRows) {
        for (const row of extraRows) {
          if (!isDeletedProduct(row)) {
            byId.set(row.id, {
              row,
              fuzzyScore: fuzzyScores.get(row.id) || 0,
            });
          }
        }
      }
    }

    return [...byId.values()]
      .map(({ row, fuzzyScore }) => ({
        summary: toProductSummary(row),
        rank: scoreProduct(row, normalizedQuery, tokens, fuzzyScore),
      }))
      .sort(
        (a, b) =>
          b.rank - a.rank || a.summary.name.localeCompare(b.summary.name),
      )
      .slice(0, limit)
      .map((entry) => entry.summary);
  },
});

export const getProductTool = createTool({
  name: "get_product",
  inputSchema: z.object({
    productId: z.string().uuid("productId must be a valid UUID"),
  }),
  outputSchema: ProductDetailSchema,
  run: async ({ productId }) => {
    const { data, error } = await runExternal(
      () =>
        supabase.from("products").select("*").eq("id", productId).maybeSingle(),
      { label: "supabase:get_product" },
    );
    if (error) {
      throw new AppError(502, "DB_ERROR", `Failed to fetch product: ${error.message}`);
    }
    if (!data || isDeletedProduct(data)) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
    }
    return {
      ...toProductSummary(data),
      unit: data.unit ?? null,
    };
  },
});

export const checkStockTool = createTool({
  name: "check_stock",
  inputSchema: z.object({
    productId: z.string().uuid("productId must be a valid UUID"),
    quantity: z.number().positive("quantity must be greater than 0"),
  }),
  outputSchema: StockCheckSchema,
  run: async ({ productId, quantity }) => {
    const { data, error } = await runExternal(
      () =>
        supabase.from("products").select("*").eq("id", productId).maybeSingle(),
      { label: "supabase:check_stock" },
    );
    if (error) {
      throw new AppError(502, "DB_ERROR", `Failed to check stock: ${error.message}`);
    }
    if (!data || isDeletedProduct(data)) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
    }
    const availableStock = Number(data.current_stock ?? 0);
    return {
      productId: data.id,
      name: data.name,
      requestedQuantity: quantity,
      availableStock,
      inStock: availableStock > 0,
      sufficient: availableStock >= quantity,
      shortfall: Math.max(0, quantity - availableStock),
    };
  },
});
