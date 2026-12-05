import supabase from "../db/db.js";
import { emitDbChange } from "../db/realtime.js";
import { refreshIndex } from "../tools/match.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LANGS = ["en", "kn", "kn-latn", "hi", "hi-latn"];
const SOURCES = ["seed", "manual", "user"];

const clean = (s) =>
  typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "";

const fail = (res, status, message) =>
  res.status(status).json({ error: message });

// maps a Supabase/Postgres error to a response
const dbError = (res, error) => {
  if (error.code === "23505")
    return fail(res, 409, "Alias already exists for this product");
  if (error.code === "23503") return fail(res, 404, "Product not found");
  if (error.code === "22P02") return fail(res, 400, "Invalid id");
  console.error("alias db error:", error);
  return fail(res, 500, "Server error");
};

// GET /api/alias?product_id=&lang=&q=&limit=&offset=
export const listAliases = async (req, res) => {
  const { product_id, lang, q } = req.query;
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 100, 1), 500);
  const offset = Math.max(parseInt(req.query.offset) || 0, 0);

  if (product_id && !UUID.test(product_id))
    return fail(res, 400, "Invalid product_id");
  if (lang && !LANGS.includes(lang))
    return fail(res, 400, `lang must be one of: ${LANGS.join(", ")}`);

  let query = supabase
    .from("product_alias")
    .select("*")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (product_id) query = query.eq("product_id", product_id);
  if (lang) query = query.eq("lang", lang);
  if (q)
    query = query.ilike(
      "alias_norm",
      `%${clean(q).toLowerCase().replace(/[%_]/g, "")}%`,
    );

  const { data, error } = await query;
  if (error) return dbError(res, error);
  res.json({ aliases: data });
};

// GET /api/alias/:id
export const getAlias = async (req, res) => {
  const { id } = req.params;
  if (!UUID.test(id)) return fail(res, 400, "Invalid id");

  const { data, error } = await supabase
    .from("product_alias")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) return dbError(res, error);
  if (!data) return fail(res, 404, "Alias not found");
  res.json({ alias: data });
};

// POST /api/alias   { product_id, alias, lang?, source? }
// Only these four fields are read. id, alias_norm and created_at are ignored.
export const createAlias = async (req, res) => {
  const { product_id, lang = "en", source = "user" } = req.body || {};
  const alias = clean(req.body?.alias);

  if (!product_id || !UUID.test(product_id))
    return fail(res, 400, "Valid product_id is required");
  if (!alias) return fail(res, 400, "alias is required");
  if (alias.length > 100) return fail(res, 400, "alias is too long (max 100)");
  if (!LANGS.includes(lang))
    return fail(res, 400, `lang must be one of: ${LANGS.join(", ")}`);
  if (!SOURCES.includes(source))
    return fail(res, 400, `source must be one of: ${SOURCES.join(", ")}`);

  const { data: product, error: pErr } = await supabase
    .from("products")
    .select("id")
    .eq("id", product_id)
    .maybeSingle();
  if (pErr) return dbError(res, pErr);
  if (!product) return fail(res, 404, "Product not found");

  // alias_norm is filled by the database trigger
  const { data, error } = await supabase
    .from("product_alias")
    .insert({ product_id, alias, lang, source })
    .select()
    .single();
  if (error) return dbError(res, error);
  refreshIndex();
  emitDbChange({ table: "product_alias", eventType: "INSERT", recordId: data?.id });
  res.status(201).json({ alias: data });
};

// PATCH /api/alias/:id   { alias?, lang? }
// product_id, source, alias_norm and id cannot be changed.
export const updateAlias = async (req, res) => {
  const { id } = req.params;
  if (!UUID.test(id)) return fail(res, 400, "Invalid id");

  const updates = {};
  if (req.body?.alias !== undefined) {
    const alias = clean(req.body.alias);
    if (!alias) return fail(res, 400, "alias cannot be empty");
    if (alias.length > 100)
      return fail(res, 400, "alias is too long (max 100)");
    updates.alias = alias;
  }
  if (req.body?.lang !== undefined) {
    if (!LANGS.includes(req.body.lang))
      return fail(res, 400, `lang must be one of: ${LANGS.join(", ")}`);
    updates.lang = req.body.lang;
  }
  if (!Object.keys(updates).length)
    return fail(res, 400, "Nothing to update (allowed: alias, lang)");

  const { data, error } = await supabase
    .from("product_alias")
    .update(updates)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return dbError(res, error);
  if (!data) return fail(res, 404, "Alias not found");
  refreshIndex();
  emitDbChange({ table: "product_alias", eventType: "UPDATE", recordId: data?.id });
  res.json({ alias: data });
};

// DELETE /api/alias/:id
export const deleteAlias = async (req, res) => {
  const { id } = req.params;
  if (!UUID.test(id)) return fail(res, 400, "Invalid id");

  const { data, error } = await supabase
    .from("product_alias")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return dbError(res, error);
  if (!data) return fail(res, 404, "Alias not found");
  refreshIndex();
  emitDbChange({ table: "product_alias", eventType: "DELETE", recordId: data?.id });
  res.json({ message: "Alias deleted" });
};
