// seedAlias.js  ->  node seedAlias.js          (adds aliases to EXISTING products only)
//                   node seedAlias.js --reset  (deletes seed/manual aliases first)
// Data comes from groceryDataset.js (NRIOL English/Kannada/Hindi grocery tables).
// Does not create products and does not touch users.
import supabase from "./db.js";
import { GROCERY, SUPPLEMENT } from "./groceryDataset.js";

const reset = process.argv.includes("--reset");
const CHUNK = 500;
const PAGE = 1000;

const norm = (s) => s.trim().replace(/\s+/g, " ").toLowerCase();

// "Neeruli, Eerulli" / "A / B" -> ["Neeruli", "Eerulli"]; drops "(kacca)" notes
const split = (s) =>
  s
    .replace(/\([^)]*\)?/g, "")
    .split(/[,/]/)
    .map((x) => x.trim())
    .filter(Boolean);

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) {
    console.error(`❌ ${label}: ${error.message}`);
    process.exit(1);
  }
  console.log(`✅ ${label}${Array.isArray(data) ? ` (${data.length})` : ""}`);
  return data;
}

// product name -> { aliases: [[alias, lang, source]] }
const catalog = new Map();
const entry = (name) => {
  const key = name.toLowerCase();
  if (!catalog.has(key)) catalog.set(key, { name, aliases: [] });
  return catalog.get(key);
};

for (const [en, , knL, kn, hiL, hi, extras = []] of GROCERY) {
  const e = entry(en);
  e.aliases.push([en, "en", "seed"]);
  for (const x of extras) e.aliases.push([x, "en", "seed"]);
  for (const x of split(knL)) e.aliases.push([x, "kn-latn", "seed"]);
  for (const x of split(kn)) e.aliases.push([x, "kn", "seed"]);
  for (const x of split(hiL)) e.aliases.push([x, "hi-latn", "seed"]);
  for (const x of split(hi)) e.aliases.push([x, "hi", "seed"]);
}
for (const [name, , aliases] of SUPPLEMENT) {
  const e = entry(name);
  e.aliases.push([name, "en", "manual"]);
  for (const [a, lang] of aliases) e.aliases.push([a, lang, "manual"]);
}

if (reset) {
  await must(
    "clear seed/manual aliases",
    supabase
      .from("product_alias")
      .delete()
      .in("source", ["seed", "manual"])
      .select("id"),
  );
}

// load all existing products (paged, Supabase caps a select at 1000 rows)
const products = [];
for (let from = 0; ; from += PAGE) {
  const { data, error } = await supabase
    .from("products")
    .select("id, name")
    .range(from, from + PAGE - 1);
  if (error) {
    console.error(`❌ find products: ${error.message}`);
    process.exit(1);
  }
  products.push(...data);
  if (data.length < PAGE) break;
}
console.log(`✅ find products (${products.length})`);

// name -> [product ids]  (several stores can have the same product name)
const idsByName = new Map();
for (const p of products) {
  const key = p.name.toLowerCase();
  if (!idsByName.has(key)) idsByName.set(key, []);
  idsByName.get(key).push(p.id);
}

// build alias rows, one set per product, first one wins on duplicate alias_norm
const rows = [];
const skipped = [];
for (const [key, c] of catalog) {
  const ids = idsByName.get(key);
  if (!ids) {
    skipped.push(c.name);
    continue;
  }
  for (const product_id of ids) {
    const seen = new Set();
    for (const [alias, lang, source] of c.aliases) {
      const alias_norm = norm(alias);
      if (seen.has(alias_norm)) continue;
      seen.add(alias_norm);
      rows.push({ product_id, alias, alias_norm, lang, source });
    }
  }
}

let inserted = 0;
for (let i = 0; i < rows.length; i += CHUNK) {
  const done = await must(
    "insert aliases",
    supabase
      .from("product_alias")
      .upsert(rows.slice(i, i + CHUNK), {
        onConflict: "product_id,alias_norm",
        ignoreDuplicates: true,
      })
      .select("id"),
  );
  inserted += done.length;
}

if (skipped.length) {
  console.log(`\nSkipped (no product with this name): ${skipped.join(", ")}`);
}
console.log(`\nDone: ${inserted} new aliases (${rows.length} checked)`);
process.exit(0);
