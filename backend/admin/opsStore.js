import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { AppError } from "../middleware/error.middleware.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FALLBACK_FILE = path.resolve(__dirname, "../logs/ops_fallback.json");

const tableCache = new Map();

function isTableMissing(error) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /schema cache|does not exist/i.test(error.message || "")
  );
}

async function readFallback() {
  try {
    const raw = await fs.readFile(FALLBACK_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      complaints: parsed.complaints || [],
      returns: parsed.returns || [],
      approvals: parsed.approvals || [],
      chat_sessions: parsed.chat_sessions || {},
    };
  } catch {
    return { complaints: [], returns: [], approvals: [], chat_sessions: {} };
  }
}

async function writeFallback(state) {
  await fs.mkdir(path.dirname(FALLBACK_FILE), { recursive: true });
  await fs.writeFile(FALLBACK_FILE, JSON.stringify(state, null, 2), "utf8");
}

async function trySupabase(table, fn) {
  if (tableCache.get(table) === false) {
    return { fallback: true };
  }
  const res = await runExternal(fn, { label: `supabase:${table}` });
  if (res.error) {
    if (isTableMissing(res.error)) {
      tableCache.set(table, false);
      return { fallback: true };
    }
    throw new AppError(502, "DB_ERROR", `${table} query failed: ${res.error.message}`);
  }
  tableCache.set(table, true);
  return { fallback: false, data: res.data };
}

function stripOptionalV1Columns(obj) {
  if (!obj || typeof obj !== "object") return obj;
  const copy = { ...obj };
  delete copy.quantity;
  delete copy.archived_at;
  return copy;
}

export async function insertRow(table, row) {
  let res = await trySupabase(table, () =>
    supabase.from(table).insert(row).select().single(),
  ).catch(async (err) => {
    if (/quantity|archived_at/i.test(err?.message || "")) {
      return trySupabase(table, () =>
        supabase.from(table).insert(stripOptionalV1Columns(row)).select().single(),
      );
    }
    throw err;
  });
  if (!res.fallback) return res.data;

  const state = await readFallback();
  const created = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    ...row,
  };
  state[table].unshift(created);
  await writeFallback(state);
  return created;
}

export async function listRows(table, { eq = {}, limit = 100 } = {}) {
  const res = await trySupabase(table, () => {
    let q = supabase
      .from(table)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    for (const [k, v] of Object.entries(eq)) {
      if (v !== undefined && v !== null) q = q.eq(k, v);
    }
    return q;
  });
  if (!res.fallback) return res.data || [];

  const state = await readFallback();
  return (state[table] || [])
    .filter((r) =>
      Object.entries(eq).every(([k, v]) => v === undefined || v === null || r[k] === v),
    )
    .slice(0, limit);
}

export async function getRowById(table, id) {
  const res = await trySupabase(table, () =>
    supabase.from(table).select("*").eq("id", id).maybeSingle(),
  );
  if (!res.fallback) return res.data || null;

  const state = await readFallback();
  return (state[table] || []).find((r) => r.id === id) || null;
}

export async function updateRowById(table, id, patch) {
  const res = await trySupabase(table, () =>
    supabase.from(table).update(patch).eq("id", id).select().maybeSingle(),
  ).catch(async (err) => {
    if (/quantity|archived_at/i.test(err?.message || "")) {
      const cleaned = stripOptionalV1Columns(patch);
      if (Object.keys(cleaned).length === 0) return { fallback: false, data: null };
      return trySupabase(table, () =>
        supabase.from(table).update(cleaned).eq("id", id).select().maybeSingle(),
      );
    }
    throw err;
  });
  if (!res.fallback) return res.data || null;

  const state = await readFallback();
  const idx = (state[table] || []).findIndex((r) => r.id === id);
  if (idx === -1) return null;
  state[table][idx] = { ...state[table][idx], ...patch };
  await writeFallback(state);
  return state[table][idx];
}

export async function getSessionHistory(sessionId) {
  const res = await trySupabase("chat_sessions", () =>
    supabase
      .from("chat_sessions")
      .select("*")
      .eq("session_id", sessionId)
      .maybeSingle(),
  );
  if (!res.fallback) return res.data || null;

  const state = await readFallback();
  return state.chat_sessions[sessionId] || null;
}

export async function saveSessionHistory({ sessionId, role, userId, messages }) {
  const payload = {
    session_id: sessionId,
    role,
    user_id: userId || null,
    messages,
    updated_at: new Date().toISOString(),
  };
  const res = await trySupabase("chat_sessions", () =>
    supabase
      .from("chat_sessions")
      .upsert(payload, { onConflict: "session_id" })
      .select()
      .single(),
  );
  if (!res.fallback) return res.data;

  const state = await readFallback();
  state.chat_sessions[sessionId] = payload;
  await writeFallback(state);
  return payload;
}

/** Append new chat turns to normalized chat_messages table when applied in Supabase. */
export async function appendChatMessages({ sessionId, userId, role, turns = [] }) {
  if (!userId || !Array.isArray(turns) || turns.length === 0) return;
  const rows = turns.map((t) => ({
    session_id: sessionId,
    user_id: userId,
    role,
    message_role: t.messageRole,
    content: String(t.content || ""),
  }));
  await trySupabase("chat_messages", () =>
    supabase.from("chat_messages").insert(rows),
  );
}
