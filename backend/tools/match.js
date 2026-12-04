import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";

// Tune with scripts/matchTest.js
const MATCHED_MIN = 0.65; // top score needed to accept
const MARGIN_MIN = 0.15; // top must beat #2 by this much, else ambiguous
const AMBIGUOUS_MIN = 0.35; // below this it's no_match
const FUZZY_MIN = 0.3; // ignore anything weaker than this
const PAGE = 1000;
const CACHE_MS = 10 * 60_000;

const norm = (s) =>
  String(s ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

// ---------- trigram similarity (same idea as pg_trgm) ----------
export function trigrams(s) {
  const set = new Set();
  for (const word of s.split(" ")) {
    if (!word) continue;
    const c = Array.from(`  ${word} `); // code points, so Kannada/Hindi aren't split mid-character
    for (let i = 0; i + 3 <= c.length; i++) set.add(c.slice(i, i + 3).join(""));
  }
  return set;
}

export function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const t of small) if (large.has(t)) shared++;
  return shared / (a.size + b.size - shared);
}

// ---------- in-memory index of every alias ----------
async function fetchAll(table, cols) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await runExternal(
      () =>
        supabase
          .from(table)
          .select(cols)
          .order("id")
          .range(from, from + PAGE - 1),
      { label: `supabase:${table}` },
    );
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

async function buildIndex() {
  const [rawProducts, aliases] = await Promise.all([
    fetchAll("products", "*"),
    fetchAll("product_alias", "id, product_id, alias"),
  ]);
  const products = rawProducts.filter(
    (p) => p.is_deleted !== true && !p.deleted_at,
  );
  const nameById = new Map(products.map((p) => [p.id, p.name]));
  const entries = [];
  const exact = new Map(); // norm -> entries

  const add = (product_id, alias) => {
    const n = norm(alias);
    if (!n || !nameById.has(product_id)) return;
    const e = { product_id, alias, norm: n, tri: trigrams(n) };
    entries.push(e);
    if (exact.has(n)) exact.get(n).push(e);
    else exact.set(n, [e]);
  };
  for (const a of aliases) add(a.product_id, a.alias);
  for (const p of products) add(p.id, p.name);

  return { entries, exact, nameById };
}

let index = null;
let loadedAt = 0;
let loading = null;

async function getIndex() {
  if (index && Date.now() - loadedAt < CACHE_MS) return index;
  if (!loading) {
    loading = buildIndex()
      .then((idx) => {
        index = idx;
        loadedAt = Date.now();
        return idx;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}

// call after aliases/products change if you want it live immediately
export function refreshIndex() {
  loadedAt = 0;
}

// ---------- the match: name in, product id out ----------
export async function matchProduct(name) {
  const input = String(name ?? "");
  const query = norm(input);
  if (!query)
    return {
      input,
      status: "no_match",
      product_id: null,
      name: null,
      candidates: [],
    };

  const { entries, exact, nameById } = await getIndex();
  const best = new Map(); // product_id -> { score, alias, match_type }
  const keep = (product_id, alias, score, match_type) => {
    const cur = best.get(product_id);
    if (!cur || score > cur.score)
      best.set(product_id, { score, alias, match_type });
  };

  for (const e of exact.get(query) || [])
    keep(e.product_id, e.alias, 1, "exact");

  const qTri = trigrams(query);
  for (const e of entries) {
    const score = similarity(qTri, e.tri);
    if (score >= FUZZY_MIN) keep(e.product_id, e.alias, score, "fuzzy");
  }

  const candidates = [...best.entries()]
    .map(([product_id, v]) => ({
      product_id,
      name: nameById.get(product_id),
      matched_alias: v.alias,
      score: Math.round(v.score * 100) / 100,
      match_type: v.match_type,
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, 3);

  const [top, second] = candidates;
  let status = "no_match";
  if (top && top.score >= AMBIGUOUS_MIN) {
    status =
      top.score >= MATCHED_MIN &&
      (!second || top.score - second.score >= MARGIN_MIN)
        ? "matched"
        : "ambiguous";
  }

  return {
    input,
    status,
    product_id: status === "matched" ? top.product_id : null,
    name: status === "matched" ? top.name : null,
    candidates,
  };
}
