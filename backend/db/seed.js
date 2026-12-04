// seed.js  ->  node ./db/seed.js          (idempotent: ensures 4 users, 22 clean products, sample transactions; cleans duplicate/test clutter)
//              node ./db/seed.js --reset  (clears child rows in FK-safe order and resets catalog stock/prices while preserving fixed demo user IDs)
import supabase from "./db.js";
import { refreshIndex } from "../tools/match.js";

const reset = process.argv.includes("--reset");
const NIL_UUID = "00000000-0000-0000-0000-000000000000";

const PRIMARY_OWNER_ID = "ef07e1bb-168b-4087-a30b-d95df621c62d";
const SECONDARY_OWNER_ID = "43ed05df-6a6f-4186-800f-8412190bc6d9";

const DEMO_USERS = [
  {
    id: PRIMARY_OWNER_ID,
    business_name: "Asha Traders",
    owner_name: "Asha",
    phone: "9999900001",
  },
  {
    id: SECONDARY_OWNER_ID,
    business_name: "Ravi Stores",
    owner_name: "Ravi",
    phone: "9999900002",
  },
  {
    business_name: "Meena Kirana Store",
    owner_name: "Meena",
    phone: "9999900003",
  },
  {
    business_name: "Kiran Stationery Mart",
    owner_name: "Kiran",
    phone: "9999900004",
  },
];

// Clean 22-item wholesale catalog (groceries + stationery), all belonging to ONE store (Asha Traders)
// [name, unit, unit_price, current_stock, low_stock_threshold]
const CATALOG = [
  ["Rice", "kg", 60, 100, 20],
  ["Sugar", "kg", 45, 50, 15],
  ["Oil", "litre", 140, 30, 10],
  ["Wheat", "kg", 32, 80, 20],
  ["Salt", "kg", 22, 40, 10],
  ["Bengal Gram", "kg", 85, 45, 10],
  ["Green Gram", "kg", 110, 35, 10],
  ["Red Gram", "kg", 135, 60, 15],
  ["Black Gram", "kg", 120, 8, 10], // low stock demo
  ["Turmeric", "kg", 180, 25, 10],
  ["Cumin seeds", "kg", 320, 6, 10], // low stock demo
  ["Mustard seeds", "kg", 95, 30, 10],
  ["Coriander seeds", "kg", 130, 20, 10],
  ["Peanut", "kg", 115, 40, 10],
  ["Semolina", "kg", 48, 50, 10],
  ["Jaggery", "kg", 65, 35, 10],
  ["Honey", "kg", 280, 18, 5],
  ["Gram Flour", "kg", 90, 45, 10],
  ["Wheat Flour", "kg", 38, 75, 15],
  ["Kidney beans", "kg", 145, 0, 10], // out-of-stock demo
  ["A4 sheets", "ream", 260, 40, 10],
  ["Ball Pen Box", "box", 120, 5, 10], // low stock demo
];

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) {
    console.error(`❌ ${label}: ${error.message}`);
    process.exit(1);
  }
  console.log(`✅ ${label}${Array.isArray(data) ? ` (${data.length})` : ""}`);
  return data;
}

async function safeDeleteAll(table) {
  const { error } = await supabase.from(table).delete().neq("id", NIL_UUID);
  if (error && !/schema cache|does not exist/i.test(error.message)) {
    console.error(`❌ clear ${table}: ${error.message}`);
    process.exit(1);
  }
  console.log(`✅ cleared ${table}`);
}

if (reset) {
  // Child tables first due to foreign keys (preserve fixed demo users)
  for (const t of ["returns", "complaints", "approvals", "transactions", "orders", "product_alias", "products"]) {
    await safeDeleteAll(t);
  }
}

// 1. Ensure demo users exist without changing existing primary/secondary UUIDs
const resolvedUsers = [];
for (const u of DEMO_USERS) {
  let existing = null;
  if (u.id) {
    const { data } = await supabase.from("users").select("*").eq("id", u.id).maybeSingle();
    existing = data;
  }
  if (!existing && u.phone) {
    const { data } = await supabase.from("users").select("*").eq("phone", u.phone).maybeSingle();
    existing = data;
  }
  if (existing) {
    resolvedUsers.push(existing);
  } else {
    const inserted = await must(
      `insert user ${u.business_name}`,
      supabase.from("users").insert(u).select().single(),
    );
    resolvedUsers.push(inserted);
  }
}

// 2. Clean up leftover test rows & unreferenced duplicate/unpriced clutter
const { data: existingProducts, error: listErr } = await supabase
  .from("products")
  .select("id, user_id, name, unit_price, current_stock, is_deleted")
  .order("current_stock", { ascending: false });
if (listErr) {
  console.error(`❌ load products: ${listErr.message}`);
  process.exit(1);
}

const { data: txRefs } = await supabase.from("transactions").select("product_id");
const referencedIds = new Set((txRefs || []).map((r) => r.product_id).filter(Boolean));

const catalogNames = new Set(CATALOG.map(([n]) => n.toLowerCase()));
const keepByName = new Map();
const deleteIds = [];

for (const p of existingProducts || []) {
  const lower = p.name.toLowerCase();
  const isJunk = /__|contract_probe|alias_test/i.test(p.name);
  if (isJunk && !referencedIds.has(p.id)) {
    deleteIds.push(p.id);
    continue;
  }
  if (!catalogNames.has(lower) && Number(p.unit_price || 0) === 0 && !referencedIds.has(p.id)) {
    deleteIds.push(p.id);
    continue;
  }
  // Deduplicate same-name catalog items (prefer referenced row or higher stock)
  if (catalogNames.has(lower)) {
    const existingKeep = keepByName.get(lower);
    if (!existingKeep) {
      keepByName.set(lower, p);
    } else if (!referencedIds.has(p.id)) {
      deleteIds.push(p.id);
    } else if (!referencedIds.has(existingKeep.id)) {
      deleteIds.push(existingKeep.id);
      keepByName.set(lower, p);
    }
  }
}

if (deleteIds.length > 0) {
  for (let i = 0; i < deleteIds.length; i += 100) {
    const chunk = deleteIds.slice(i, i + 100);
    await supabase.from("product_alias").delete().in("product_id", chunk);
    await must(
      `remove ${chunk.length} duplicate/test products`,
      supabase.from("products").delete().in("id", chunk),
    );
  }
}

// 3. Upsert the clean 22-product catalog under ONE store (Asha Traders)
const productByName = {};
for (const [name, unit, unit_price, stock, low_stock_threshold] of CATALOG) {
  const existing = keepByName.get(name.toLowerCase());
  if (existing) {
    const { data: updated, error: updErr } = await supabase
      .from("products")
      .update({
        user_id: PRIMARY_OWNER_ID,
        unit,
        unit_price,
        low_stock_threshold,
        is_deleted: false,
        deleted_at: null,
        ...(reset ? { current_stock: stock } : {}),
      })
      .eq("id", existing.id)
      .select()
      .single();
    if (updErr) {
      console.error(`❌ update ${name}: ${updErr.message}`);
      process.exit(1);
    }
    productByName[name] = updated;
  } else {
    const inserted = await must(
      `insert product ${name}`,
      supabase
        .from("products")
        .insert({
          user_id: PRIMARY_OWNER_ID,
          name,
          unit,
          unit_price,
          current_stock: stock,
          low_stock_threshold,
          is_deleted: false,
        })
        .select()
        .single(),
    );
    productByName[name] = inserted;
  }
}

// 4. Ensure sample transactions exist without duplicating
const { count: txCount } = await supabase
  .from("transactions")
  .select("*", { count: "exact", head: true });

if (!txCount) {
  await must(
    "insert sample transactions",
    supabase
      .from("transactions")
      .insert([
        {
          user_id: PRIMARY_OWNER_ID,
          product_id: productByName.Rice.id,
          customer_name: "Meena",
          qty: 5,
          rate: 60,
          status: "recorded",
          payment_status: "paid",
        },
        {
          user_id: PRIMARY_OWNER_ID,
          product_id: productByName.Sugar.id,
          customer_name: "Kiran",
          qty: 2,
          rate: 45,
          status: "recorded",
          payment_status: "paid",
        },
        {
          user_id: PRIMARY_OWNER_ID,
          product_id: productByName.Oil.id,
          customer_name: "Meena",
          qty: 1,
          rate: 140,
          status: "recorded",
          payment_status: "pending",
        },
        {
          user_id: SECONDARY_OWNER_ID,
          product_id: productByName.Wheat.id,
          customer_name: "Suresh",
          qty: 10,
          rate: 32,
          status: "recorded",
          payment_status: "paid",
        },
      ])
      .select(),
  );
} else {
  console.log(`✅ transactions already present (${txCount})`);
}

refreshIndex();
console.log(`\nClean seed ready: ${resolvedUsers.length} users, ${Object.keys(productByName).length} products.`);
console.log("Next: run `npm run seedAliase -- --reset` to refresh multilingual aliases for these products.");
process.exit(0);
