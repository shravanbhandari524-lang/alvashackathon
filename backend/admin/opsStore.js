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
      archived_ids: parsed.archived_ids || { complaints: [], returns: [] },
      chat_sessions: parsed.chat_sessions || {},
      admin_chat_history: parsed.admin_chat_history || [],
      customer_chat_history: parsed.customer_chat_history || [],
    };
  } catch {
    return {
      complaints: [],
      returns: [],
      approvals: [],
      archived_ids: { complaints: [], returns: [] },
      chat_sessions: {},
      admin_chat_history: [],
      customer_chat_history: [],
    };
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
  if (!res.fallback) {
    const fb = await readFallback();
    const archivedMap = new Map(
      (fb.archived_ids?.[table] || []).map((entry) =>
        typeof entry === "string" ? [entry, true] : [entry.id, entry.archived_at],
      ),
    );
    return (res.data || []).map((row) =>
      !row.archived_at && archivedMap.has(row.id)
        ? {
            ...row,
            archived_at:
              archivedMap.get(row.id) === true
                ? new Date().toISOString()
                : archivedMap.get(row.id),
          }
        : row,
    );
  }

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
  if (!res.fallback) {
    if (!res.data) return null;
    const fb = await readFallback();
    const match = (fb.archived_ids?.[table] || []).find((entry) =>
      typeof entry === "string" ? entry === id : entry?.id === id,
    );
    if (!res.data.archived_at && match) {
      return {
        ...res.data,
        archived_at: typeof match === "string" ? new Date().toISOString() : match.archived_at,
      };
    }
    return res.data;
  }

  const state = await readFallback();
  return (state[table] || []).find((r) => r.id === id) || null;
}

export async function updateRowById(table, id, patch) {
  const res = await trySupabase(table, () =>
    supabase.from(table).update(patch).eq("id", id).select().maybeSingle(),
  ).catch(async (err) => {
    if (/quantity|archived_at/i.test(err?.message || "")) {
      if (patch && Object.prototype.hasOwnProperty.call(patch, "archived_at")) {
        const fb = await readFallback();
        fb.archived_ids = fb.archived_ids || {};
        const list = Array.isArray(fb.archived_ids[table]) ? fb.archived_ids[table] : [];
        const existingRow = await supabase.from(table).select("*").eq("id", id).maybeSingle();
        if (!list.some((e) => (typeof e === "string" ? e === id : e?.id === id))) {
          list.push({ id, archived_at: patch.archived_at });
          fb.archived_ids[table] = list;
          await writeFallback(fb);
        }
        const cleaned = stripOptionalV1Columns(patch);
        if (Object.keys(cleaned).length === 0) {
          return {
            fallback: false,
            data: existingRow.data ? { ...existingRow.data, archived_at: patch.archived_at } : { id, archived_at: patch.archived_at },
          };
        }
        return trySupabase(table, () =>
          supabase.from(table).update(cleaned).eq("id", id).select().maybeSingle(),
        );
      }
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

export function getRoleChatHistoryTable(role) {
  return role === "admin" ? "admin_chat_history" : "customer_chat_history";
}

function summarizeTitle(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "Chat session";
  return clean.length > 64 ? `${clean.slice(0, 61)}...` : clean;
}

function normalizeMessageRecord(row, idx = 0) {
  const meta = row?.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const msgRole = row?.message_role || row?.role || "user";
  return {
    id: String(row?.id || `msg-${idx + 1}`),
    sender: msgRole === "assistant" ? "assistant" : "user",
    text: String(row?.content ?? row?.text ?? ""),
    steps: Array.isArray(meta.steps) ? meta.steps : Array.isArray(row?.steps) ? row.steps : [],
    pendingApproval: meta.pendingApproval ?? row?.pendingApproval ?? null,
    paymentRequest: meta.paymentRequest ?? row?.paymentRequest ?? null,
    attachments: Array.isArray(meta.attachments)
      ? meta.attachments
      : Array.isArray(row?.attachments)
      ? row.attachments
      : [],
    createdAt: row?.created_at || row?.at || null,
  };
}

/**
 * Dual-write new chat turns to the role-dedicated table (admin_chat_history or customer_chat_history),
 * the legacy chat_messages table, and local fallback when dedicated tables are not yet applied.
 */
export async function appendChatMessages({ sessionId, userId, role, turns = [] }) {
  if (!userId || !Array.isArray(turns) || turns.length === 0) return;
  const safeRole = role === "admin" ? "admin" : "customer";
  const historyTable = getRoleChatHistoryTable(safeRole);
  const baseMs = Date.now();

  const dedicatedRows = turns.map((t, idx) => ({
    session_id: sessionId,
    user_id: userId,
    message_role: t.messageRole,
    content: String(t.content || ""),
    metadata: t.metadata && typeof t.metadata === "object" ? t.metadata : {},
    created_at: t.createdAt || new Date(baseMs + idx).toISOString(),
  }));

  const dedicatedRes = await trySupabase(historyTable, () =>
    supabase.from(historyTable).insert(dedicatedRows),
  );

  if (dedicatedRes.fallback) {
    const state = await readFallback();
    const existingList = Array.isArray(state[historyTable]) ? state[historyTable] : [];
    for (const r of dedicatedRows) {
      existingList.push({ id: crypto.randomUUID(), ...r });
    }
    state[historyTable] = existingList.slice(-2000);
    await writeFallback(state);
  }

  const legacyRows = turns.map((t, idx) => ({
    session_id: sessionId,
    user_id: userId,
    role: safeRole,
    message_role: t.messageRole,
    content: String(t.content || ""),
    created_at: t.createdAt || new Date(baseMs + idx).toISOString(),
  }));
  await trySupabase("chat_messages", () =>
    supabase.from("chat_messages").insert(legacyRows),
  ).catch(() => {});
}

/**
 * List saved chat sessions strictly scoped to the requesting userId and role.
 */
export async function listUserChatSessions({ userId, role, limit = 25 } = {}) {
  if (!userId) return [];
  const safeRole = role === "admin" ? "admin" : "customer";
  const historyTable = getRoleChatHistoryTable(safeRole);
  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);

  const bySession = new Map();

  // 1. Load from dedicated role table (or fallback when table is not yet created)
  const roleRes = await trySupabase(historyTable, () =>
    supabase
      .from(historyTable)
      .select("id, session_id, message_role, content, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1000),
  );

  let roleRows = [];
  if (!roleRes.fallback) {
    roleRows = roleRes.data || [];
  } else {
    const state = await readFallback();
    roleRows = (state[historyTable] || [])
      .filter((r) => r.user_id === userId)
      .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  }

  for (const r of roleRows) {
    const sid = r.session_id;
    if (!sid) continue;
    let entry = bySession.get(sid);
    if (!entry) {
      entry = {
        sessionId: sid,
        role: safeRole,
        title: "Chat session",
        lastMessage: "",
        messageCount: 0,
        updatedAt: r.created_at || null,
      };
      bySession.set(sid, entry);
    }
    entry.messageCount += 1;
    if (entry.title === "Chat session" && r.message_role === "user" && r.content) {
      entry.title = summarizeTitle(r.content);
    }
    if (r.content) {
      entry.lastMessage = summarizeTitle(r.content);
    }
    if (r.created_at && (!entry.updatedAt || r.created_at > entry.updatedAt)) {
      entry.updatedAt = r.created_at;
    }
  }

  // 2. Merge existing chat_sessions rows for the same user + role so pre-migration sessions remain visible
  const sessRes = await trySupabase("chat_sessions", () =>
    supabase
      .from("chat_sessions")
      .select("session_id, role, user_id, messages, updated_at")
      .eq("user_id", userId)
      .eq("role", safeRole)
      .order("updated_at", { ascending: false })
      .limit(safeLimit),
  );

  let sessRows = [];
  if (!sessRes.fallback) {
    sessRows = sessRes.data || [];
  } else {
    const state = await readFallback();
    sessRows = Object.values(state.chat_sessions || {}).filter(
      (s) => s.user_id === userId && s.role === safeRole,
    );
  }

  for (const s of sessRows) {
    const sid = s.session_id;
    if (!sid || bySession.has(sid)) continue;
    const msgs = Array.isArray(s.messages) ? s.messages : [];
    const firstUser = msgs.find((m) => m?.role === "user" && m?.content);
    const lastMsg = msgs.at(-1);
    bySession.set(sid, {
      sessionId: sid,
      role: safeRole,
      title: summarizeTitle(firstUser?.content || lastMsg?.content || "Chat session"),
      lastMessage: summarizeTitle(lastMsg?.content || ""),
      messageCount: msgs.length,
      updatedAt: s.updated_at || lastMsg?.at || null,
    });
  }

  return Array.from(bySession.values())
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
    .slice(0, safeLimit);
}

/**
 * Load ordered chat messages for a specific session, enforcing userId + role isolation.
 */
export async function getRoleSessionHistoryMessages({ sessionId, userId, role }) {
  if (!sessionId || !userId) {
    return { notFound: true, forbidden: false, messages: [] };
  }
  const safeRole = role === "admin" ? "admin" : "customer";
  const historyTable = getRoleChatHistoryTable(safeRole);
  const otherTable = getRoleChatHistoryTable(safeRole === "admin" ? "customer" : "admin");

  // Ownership check on chat_sessions
  const sess = await getSessionHistory(sessionId);
  if (sess && (sess.user_id !== userId || sess.role !== safeRole)) {
    return { forbidden: true, notFound: false, messages: [] };
  }

  // Ownership check on dedicated role tables
  const ownCheck = await trySupabase(historyTable, () =>
    supabase
      .from(historyTable)
      .select("id, session_id, user_id, message_role, content, metadata, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true })
      .limit(200),
  );

  if (!ownCheck.fallback && Array.isArray(ownCheck.data) && ownCheck.data.length > 0) {
    const hasMismatch = ownCheck.data.some((r) => r.user_id !== userId);
    if (hasMismatch) {
      return { forbidden: true, notFound: false, messages: [] };
    }
    return {
      forbidden: false,
      notFound: false,
      sessionId,
      role: safeRole,
      messages: ownCheck.data.map((r, i) => normalizeMessageRecord(r, i)),
    };
  }

  // Check if session belongs to the opposite role's dedicated table
  const otherCheck = await trySupabase(otherTable, () =>
    supabase
      .from(otherTable)
      .select("user_id")
      .eq("session_id", sessionId)
      .limit(1),
  );
  if (!otherCheck.fallback && Array.isArray(otherCheck.data) && otherCheck.data.length > 0) {
    return { forbidden: true, notFound: false, messages: [] };
  }

  // Fallback to local ops_fallback.json if role table not applied
  if (ownCheck.fallback) {
    const state = await readFallback();
    const anyOpposite = (state[otherTable] || []).some((r) => r.session_id === sessionId);
    if (anyOpposite) return { forbidden: true, notFound: false, messages: [] };
    const sameSessAll = (state[historyTable] || []).filter((r) => r.session_id === sessionId);
    if (sameSessAll.some((r) => r.user_id !== userId)) {
      return { forbidden: true, notFound: false, messages: [] };
    }
    if (sameSessAll.length > 0) {
      const sorted = sameSessAll.sort((a, b) =>
        String(a.created_at || "").localeCompare(String(b.created_at || "")),
      );
      return {
        forbidden: false,
        notFound: false,
        sessionId,
        role: safeRole,
        messages: sorted.map((r, i) => normalizeMessageRecord(r, i)),
      };
    }
  }

  // Legacy fallback: read from chat_sessions.messages or chat_messages for pre-migration sessions
  if (sess && sess.user_id === userId && sess.role === safeRole && Array.isArray(sess.messages)) {
    return {
      forbidden: false,
      notFound: false,
      sessionId,
      role: safeRole,
      messages: sess.messages.map((m, i) => normalizeMessageRecord(m, i)),
    };
  }

  const legacyRes = await trySupabase("chat_messages", () =>
    supabase
      .from("chat_messages")
      .select("id, user_id, role, message_role, content, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true })
      .limit(200),
  );
  if (!legacyRes.fallback && Array.isArray(legacyRes.data) && legacyRes.data.length > 0) {
    if (legacyRes.data.some((r) => r.user_id !== userId || r.role !== safeRole)) {
      return { forbidden: true, notFound: false, messages: [] };
    }
    return {
      forbidden: false,
      notFound: false,
      sessionId,
      role: safeRole,
      messages: legacyRes.data.map((r, i) => normalizeMessageRecord(r, i)),
    };
  }

  return { forbidden: false, notFound: true, messages: [] };
}
