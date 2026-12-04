// seedPrices.js -> node ./db/seedPrices.js
// Sets realistic Indian wholesale unit_price, stock, and low_stock_threshold
// on demo grocery & stationery products safely (idempotent).
import supabase from "./db.js";
import { refreshIndex } from "../tools/match.js";

const CATALOG_PRICES = [
  // [name, unit, unit_price_inr, demo_stock_if_zero, low_stock_threshold]
  ["Rice", "kg", 60, 100, 20],
  ["Sugar", "kg", 45, 50, 15],
  ["Oil", "litre", 140, 30, 10],
  ["Wheat", "kg", 32, 80, 20],
  ["Salt", "kg", 22, 40, 10],
  ["Bengal Gram", "kg", 85, 45, 10],
  ["Green Gram", "kg", 110, 35, 10],
  ["Red Gram", "kg", 135, 60, 15],
  ["Black Gram", "kg", 120, 8, 10], // low-stock demo item
  ["Turmeric", "kg", 180, 25, 10],
  ["Cumin seeds", "kg", 320, 6, 10], // low-stock demo item
  ["Mustard seeds", "kg", 95, 30, 10],
  ["Coriander seeds", "kg", 130, 20, 10],
  ["Peanut", "kg", 115, 40, 10],
  ["Semolina", "kg", 48, 50, 10],
  ["Jaggery", "kg", 65, 35, 10],
  ["Honey", "kg", 280, 18, 5],
  ["Gram Flour", "kg", 90, 45, 10],
  ["Wheat Flour", "kg", 38, 75, 15],
  ["Kidney beans", "kg", 145, 0, 10], // intentionally out-of-stock demo item
];

const STATIONERY_ITEMS = [
  {
    name: "A4 sheets",
    unit: "ream",
    unit_price: 260,
    current_stock: 40,
    low_stock_threshold: 10,
    aliases: [
      ["A4 paper", "en"],
      ["a4 rim", "hi-latn"],
      ["printing paper", "en"],
    ],
  },
  {
    name: "Ball Pen Box",
    unit: "box",
    unit_price: 120,
    current_stock: 5,
    low_stock_threshold: 10,
    aliases: [
      ["ball pen", "en"],
      ["blue pen box", "en"],
    ],
  },
];

const { data: users, error: uErr } = await supabase
  .from("users")
  .select("id")
  .limit(1);
if (uErr || !users?.length) {
  console.error("No users found in Supabase:", uErr?.message);
  process.exit(1);
}
const defaultUserId = users[0].id;

let updatedCount = 0;

for (const [name, _unit, price, targetStock, threshold] of CATALOG_PRICES) {
  const { data: matches, error } = await supabase
    .from("products")
    .select("id, current_stock")
    .ilike("name", name)
    .eq("is_deleted", false);

  if (error) {
    console.error(`Failed querying ${name}:`, error.message);
    continue;
  }

  for (let i = 0; i < (matches || []).length; i++) {
    const row = matches[i];
    const currentStock = Number(row.current_stock ?? 0);
    // Only set stock on the first store row if currently 0 (keep intentionally 0 items at 0)
    const nextStock =
      i === 0 && currentStock === 0 && targetStock > 0
        ? targetStock
        : currentStock;

    const { error: updErr } = await supabase
      .from("products")
      .update({
        unit_price: price,
        current_stock: nextStock,
        low_stock_threshold: threshold,
      })
      .eq("id", row.id);

    if (!updErr) updatedCount++;
  }
}

for (const item of STATIONERY_ITEMS) {
  const { data: existing } = await supabase
    .from("products")
    .select("id")
    .ilike("name", item.name)
    .eq("is_deleted", false)
    .limit(1);

  let productId;
  if (existing?.length) {
    productId = existing[0].id;
    await supabase
      .from("products")
      .update({
        unit_price: item.unit_price,
        low_stock_threshold: item.low_stock_threshold,
      })
      .eq("id", productId);
    updatedCount++;
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from("products")
      .insert({
        user_id: defaultUserId,
        name: item.name,
        unit: item.unit,
        unit_price: item.unit_price,
        current_stock: item.current_stock,
        low_stock_threshold: item.low_stock_threshold,
        is_deleted: false,
      })
      .select("id")
      .single();
    if (insErr) {
      console.error(`Failed inserting ${item.name}:`, insErr.message);
      continue;
    }
    productId = inserted.id;
    updatedCount++;
  }

  for (const [alias, lang] of item.aliases) {
    await supabase.from("product_alias").upsert(
      {
        product_id: productId,
        alias,
        alias_norm: alias.trim().toLowerCase(),
        lang,
        source: "manual",
      },
      { onConflict: "product_id,alias_norm", ignoreDuplicates: true },
    );
  }
}

refreshIndex();
console.log(`Updated/seeded prices on ${updatedCount} product row(s).`);
process.exit(0);
