import supabase from "../db/db.js";
import { emitDbChange } from "../db/realtime.js";

const FIELDS = ["business_name", "owner_name", "phone"];
const pick = (obj = {}) =>
  Object.fromEntries(
    FIELDS.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]),
  );

export const getUser = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("id", req.params.id)
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "User not found" });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const create = async (req, res) => {
  try {
    const body = pick(req.body);
    if (!body.business_name)
      return res.status(400).json({ error: "business_name is required" });
    const { data, error } = await supabase
      .from("users")
      .insert(body)
      .select()
      .single();
    if (error) return res.status(400).json({ error: error.message });
    emitDbChange({ table: "users", eventType: "INSERT", recordId: data?.id });
    return res.status(201).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const update = async (req, res) => {
  try {
    const body = pick(req.body);
    if (!Object.keys(body).length)
      return res.status(400).json({ error: "No valid fields to update" });
    const { data, error } = await supabase
      .from("users")
      .update(body)
      .eq("id", req.params.id)
      .select()
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "User not found" });
    emitDbChange({ table: "users", eventType: "UPDATE", recordId: data?.id });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

export const delet = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("users")
      .delete()
      .eq("id", req.params.id)
      .select()
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "User not found" });
    emitDbChange({ table: "users", eventType: "DELETE", recordId: data?.id });
    return res.json({ message: "User deleted", data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
