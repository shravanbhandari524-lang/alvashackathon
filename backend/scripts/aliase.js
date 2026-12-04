// Tests the /api/alias routes. Creates one temporary product for the first
// user it finds, and removes it at the end.
// Env: BASE (default http://localhost:3000/api), TOKEN (optional bearer token)
import supabase from "../db/db.js";

const BASE = process.env.BASE || "http://localhost:8080/api";
const NIL = "00000000-0000-0000-0000-000000000000";
let pass = 0;
let failed = 0;

const call = async (method, path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(process.env.TOKEN
        ? { Authorization: `Bearer ${process.env.TOKEN}` }
        : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
};

const check = (label, ok, extra = "") => {
  if (ok) {
    pass++;
    console.log(`✅ ${label}`);
  } else {
    failed++;
    console.log(`❌ ${label} ${extra}`);
  }
};

const expectStatus = (label, r, status) =>
  check(
    label,
    r.status === status,
    `(got ${r.status}: ${JSON.stringify(r.json)})`,
  );

// ---------- setup ----------
const { data: users, error: uErr } = await supabase
  .from("users")
  .select("id")
  .limit(1);
if (uErr || !users?.length) {
  console.error("Need at least one user. Run `node seed.js` first.");
  process.exit(1);
}
const { data: product, error: pErr } = await supabase
  .from("products")
  .insert({
    user_id: users[0].id,
    name: "__alias_test_product__",
    unit: "kg",
    current_stock: 0,
  })
  .select()
  .single();
if (pErr) {
  console.error("Could not create test product:", pErr.message);
  process.exit(1);
}
const pid = product.id;
console.log(`\n--- ALIAS tests (product ${pid}) ---`);

// ---------- validation ----------
expectStatus(
  "POST without alias -> 400",
  await call("POST", "/alias", { product_id: pid }),
  400,
);
expectStatus(
  "POST blank alias -> 400",
  await call("POST", "/alias", { product_id: pid, alias: "   " }),
  400,
);
expectStatus(
  "POST without product_id -> 400",
  await call("POST", "/alias", { alias: "x" }),
  400,
);
expectStatus(
  "POST bad product_id -> 400",
  await call("POST", "/alias", { product_id: "abc", alias: "x" }),
  400,
);
expectStatus(
  "POST bad lang -> 400",
  await call("POST", "/alias", { product_id: pid, alias: "x", lang: "fr" }),
  400,
);
expectStatus(
  "POST bad source -> 400",
  await call("POST", "/alias", { product_id: pid, alias: "x", source: "hack" }),
  400,
);
expectStatus(
  "POST unknown product -> 404",
  await call("POST", "/alias", { product_id: NIL, alias: "x" }),
  404,
);

// ---------- create ----------
const created = await call("POST", "/alias", {
  product_id: pid,
  alias: "  Sugar   Test ",
  lang: "en",
});
expectStatus("POST valid -> 201", created, 201);
check(
  "alias is trimmed/collapsed in alias_norm",
  created.json?.alias?.alias_norm === "sugar test",
  JSON.stringify(created.json),
);
check("default source is 'user'", created.json?.alias?.source === "user");
const aliasId = created.json?.alias?.id;

// ---------- protected fields ----------
const prot = await call("POST", "/alias", {
  product_id: pid,
  alias: "Chini",
  lang: "hi-latn",
  id: NIL,
  alias_norm: "hacked",
  created_at: "2000-01-01",
});
expectStatus("POST with protected fields -> 201", prot, 201);
check(
  "client alias_norm ignored",
  prot.json?.alias?.alias_norm === "chini",
  JSON.stringify(prot.json),
);
check("client id ignored", prot.json?.alias?.id !== NIL);
check(
  "client created_at ignored",
  !String(prot.json?.alias?.created_at).startsWith("2000"),
);
const protId = prot.json?.alias?.id;

// ---------- duplicate ----------
expectStatus(
  "POST duplicate (different case/spacing) -> 409",
  await call("POST", "/alias", { product_id: pid, alias: "SUGAR  test" }),
  409,
);

// ---------- read ----------
const list = await call("GET", `/alias?product_id=${pid}`);
expectStatus("GET list by product -> 200", list, 200);
check(
  "list contains both aliases",
  list.json?.aliases?.length === 2,
  JSON.stringify(list.json),
);
expectStatus(
  "GET list bad product_id -> 400",
  await call("GET", "/alias?product_id=abc"),
  400,
);
expectStatus(
  "GET list bad lang -> 400",
  await call("GET", `/alias?lang=zz`),
  400,
);
const search = await call("GET", `/alias?product_id=${pid}&q=chin`);
check("GET list q filter works", search.json?.aliases?.length === 1);
const one = await call("GET", `/alias/${aliasId}`);
expectStatus("GET one -> 200", one, 200);
check("GET one returns right alias", one.json?.alias?.id === aliasId);

// ---------- update ----------
const upd = await call("PATCH", `/alias/${aliasId}`, {
  alias: "Sakkare Test",
  lang: "kn-latn",
});
expectStatus("PATCH alias+lang -> 200", upd, 200);
check(
  "PATCH recomputes alias_norm",
  upd.json?.alias?.alias_norm === "sakkare test",
  JSON.stringify(upd.json),
);
check("PATCH changes lang", upd.json?.alias?.lang === "kn-latn");
expectStatus(
  "PATCH empty body -> 400",
  await call("PATCH", `/alias/${aliasId}`, {}),
  400,
);
expectStatus(
  "PATCH blank alias -> 400",
  await call("PATCH", `/alias/${aliasId}`, { alias: " " }),
  400,
);
expectStatus(
  "PATCH bad lang -> 400",
  await call("PATCH", `/alias/${aliasId}`, { lang: "fr" }),
  400,
);
const protPatch = await call("PATCH", `/alias/${aliasId}`, {
  lang: "kn",
  product_id: NIL,
  alias_norm: "hacked",
  source: "seed",
});
expectStatus("PATCH with protected fields -> 200", protPatch, 200);
check(
  "PATCH ignores product_id / alias_norm / source",
  protPatch.json?.alias?.product_id === pid &&
    protPatch.json?.alias?.alias_norm === "sakkare test" &&
    protPatch.json?.alias?.source === "user",
  JSON.stringify(protPatch.json),
);
expectStatus(
  "PATCH to existing alias -> 409",
  await call("PATCH", `/alias/${aliasId}`, { alias: "chini" }),
  409,
);

// ---------- 404 / bad id ----------
expectStatus("GET unknown id -> 404", await call("GET", `/alias/${NIL}`), 404);
expectStatus(
  "PATCH unknown id -> 404",
  await call("PATCH", `/alias/${NIL}`, { lang: "en" }),
  404,
);
expectStatus(
  "DELETE unknown id -> 404",
  await call("DELETE", `/alias/${NIL}`),
  404,
);
expectStatus("GET bad id -> 400", await call("GET", "/alias/not-a-uuid"), 400);

// ---------- delete ----------
expectStatus(
  "DELETE alias -> 200",
  await call("DELETE", `/alias/${aliasId}`),
  200,
);
expectStatus(
  "GET deleted alias -> 404",
  await call("GET", `/alias/${aliasId}`),
  404,
);

// ---------- cascade: deleting the product removes its aliases ----------
await supabase.from("products").delete().eq("id", pid);
expectStatus(
  "alias gone after product deleted -> 404",
  await call("GET", `/alias/${protId}`),
  404,
);

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
