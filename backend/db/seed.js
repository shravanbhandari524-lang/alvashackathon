// seed.js  ->  node seed.js          (adds sample data)
//              node seed.js --reset  (wipes all three tables first)
import supabase from "./db.js";

const reset = process.argv.includes("--reset");
const NIL_UUID = "00000000-0000-0000-0000-000000000000";

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) {
    console.error(`❌ ${label}: ${error.message}`);
    process.exit(1);
  }
  console.log(`✅ ${label}${Array.isArray(data) ? ` (${data.length})` : ""}`);
  return data;
}

if (reset) {
  // children first because of foreign keys
  await must(
    "clear transactions",
    supabase.from("transactions").delete().neq("id", NIL_UUID),
  );
  await must(
    "clear products",
    supabase.from("products").delete().neq("id", NIL_UUID),
  );
  await must(
    "clear users",
    supabase.from("users").delete().neq("id", NIL_UUID),
  );
}

const users = await must(
  "insert users",
  supabase
    .from("users")
    .insert([
      {
        business_name: "Asha Traders",
        owner_name: "Asha",
        phone: "9999900001",
      },
      { business_name: "Ravi Stores", owner_name: "Ravi", phone: "9999900002" },
    ])
    .select(),
);

const [asha, ravi] = users;

const products = await must(
  "insert products",
  supabase
    .from("products")
    .insert([
      { user_id: asha.id, name: "Rice", unit: "kg", current_stock: 100 },
      { user_id: asha.id, name: "Sugar", unit: "kg", current_stock: 50 },
      { user_id: asha.id, name: "Oil", unit: "litre", current_stock: 30 },
      { user_id: ravi.id, name: "Wheat", unit: "kg", current_stock: 80 },
      { user_id: ravi.id, name: "Salt", unit: "kg", current_stock: 40 },
    ])
    .select(),
);

const byName = Object.fromEntries(products.map((p) => [p.name, p]));

await must(
  "insert transactions",
  supabase
    .from("transactions")
    .insert([
      {
        user_id: asha.id,
        product_id: byName.Rice.id,
        customer_name: "Meena",
        qty: 5,
        rate: 60,
      },
      {
        user_id: asha.id,
        product_id: byName.Sugar.id,
        customer_name: "Kiran",
        qty: 2,
        rate: 45,
      },
      {
        user_id: asha.id,
        product_id: byName.Oil.id,
        customer_name: "Meena",
        qty: 1,
        rate: 140,
      },
      {
        user_id: ravi.id,
        product_id: byName.Wheat.id,
        customer_name: "Suresh",
        qty: 10,
        rate: 32,
      },
    ])
    .select(),
);

console.log("\nSample ids for manual testing:");
console.log("  user    :", asha.id);
console.log("  product :", byName.Rice.id);
process.exit(0);
