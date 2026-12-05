import supabase from "../db/db.js";
import { emitDbChange } from "../db/realtime.js";

const FIELDS = ["user_id", "product_id", "customer_name", "qty", "rate"];
const pick = (obj = {}) =>
  Object.fromEntries(
    FIELDS.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]),
  );

export const getTrans = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("transactions")
      .select("*")
      .eq("id", req.params.id)
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Transaction not found" });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const create = async (req, res) => {
  try {
    const body = pick(req.body);
    if (!body.user_id || !body.product_id)
      return res
        .status(400)
        .json({ error: "user_id and product_id are required" });
    if (body.qty === undefined || body.rate === undefined)
      return res.status(400).json({ error: "qty and rate are required" });
    const { data, error } = await supabase
      .from("transactions")
      .insert(body)
      .select()
      .single();
    if (error) return res.status(400).json({ error: error.message });
    emitDbChange({ table: "transactions", eventType: "INSERT", recordId: data?.id });
    return res.status(201).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const update = async (req, res) => {
  try {
    const body = pick(req.body);
    delete body.user_id;
    delete body.product_id;
    if (!Object.keys(body).length)
      return res.status(400).json({ error: "No valid fields to update" });
    const { data, error } = await supabase
      .from("transactions")
      .update(body)
      .eq("id", req.params.id)
      .select()
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Transaction not found" });
    emitDbChange({ table: "transactions", eventType: "UPDATE", recordId: data?.id });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const delet = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("transactions")
      .delete()
      .eq("id", req.params.id)
      .select()
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Transaction not found" });
    emitDbChange({ table: "transactions", eventType: "DELETE", recordId: data?.id });
    return res.json({ message: "Transaction deleted", data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
