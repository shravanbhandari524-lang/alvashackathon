import supabase from "../db/db.js";
import { emitDbChange } from "../db/realtime.js";
import { refreshIndex } from "../tools/match.js";

const FIELDS = ["user_id", "name", "unit", "current_stock"];
const pick = (obj = {}) =>
  Object.fromEntries(
    FIELDS.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]),
  );

export const getProduct = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("id", req.params.id)
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Product not found" });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const create = async (req, res) => {
  try {
    const body = pick(req.body);
    if (!body.name) return res.status(400).json({ error: "name is required" });
    if (!body.user_id)
      return res.status(400).json({ error: "user_id is required" });
    const { data, error } = await supabase
      .from("products")
      .insert(body)
      .select()
      .single();
    if (error) return res.status(400).json({ error: error.message });
    refreshIndex();
    emitDbChange({ table: "products", eventType: "INSERT", recordId: data?.id });
    return res.status(201).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const update = async (req, res) => {
  try {
    const body = pick(req.body);
    delete body.user_id; // don't allow moving a product to another user
    if (!Object.keys(body).length)
      return res.status(400).json({ error: "No valid fields to update" });
    const { data, error } = await supabase
      .from("products")
      .update(body)
      .eq("id", req.params.id)
      .select()
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Product not found" });
    refreshIndex();
    emitDbChange({ table: "products", eventType: "UPDATE", recordId: data?.id });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const delet = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("products")
      .delete()
      .eq("id", req.params.id)
      .select()
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Product not found" });
    refreshIndex();
    emitDbChange({ table: "products", eventType: "DELETE", recordId: data?.id });
    return res.json({ message: "Product deleted", data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
