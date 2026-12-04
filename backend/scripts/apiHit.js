// apiHit.js  ->  node apiHit.js     (server must be running: npm run dev)
const BASE_URL = process.env.BASE_URL || "http://localhost:8080/api";
const RANDOM_UUID = "123e4567-e89b-42d3-a456-426614174000";

let pass = 0;
let fail = 0;

async function call(method, path, body) {
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data };
  } catch (err) {
    return { status: 0, data: { error: err.message } };
  }
}

function check(label, cond, extra) {
  if (cond) {
    pass++;
    console.log(`  ✅ ${label}`);
  } else {
    fail++;
    console.log(
      `  ❌ ${label}`,
      extra !== undefined ? `\n     got: ${JSON.stringify(extra)}` : "",
    );
  }
}

async function main() {
  const ping = await call("GET", `/user/${RANDOM_UUID}`);
  if (ping.status === 0) {
    console.error(`Cannot reach ${BASE_URL}. Is the server running on 8080?`);
    process.exit(1);
  }

  let userId, productId, transId, aliasId, aliasId2;

  console.log("\n=== USER ===");
  let r = await call("POST", "/user", { owner_name: "No Business" });
  check("POST without business_name -> 400", r.status === 400, r);

  r = await call("POST", "/user", {
    business_name: "Test Traders",
    owner_name: "Tester",
    phone: "1234567890",
  });
  check("POST valid -> 201", r.status === 201, r);
  userId = r.data?.id;
  if (!userId) {
    console.error(
      "\nStopping: could not create a user. Server said:",
      JSON.stringify(r.data),
    );
    console.error(
      "If this says 'permission denied', run the GRANT SQL for service_role in Supabase.",
    );
    process.exit(1);
  }
  check(
    "POST returns uuid id",
    typeof userId === "string" && userId.length === 36,
    r.data,
  );

  r = await call("GET", `/user/${userId}`);
  check(
    "GET -> 200 with correct data",
    r.status === 200 && r.data.business_name === "Test Traders",
    r,
  );

  r = await call("PUT", `/user/${userId}`, {
    owner_name: "Tester Updated",
    id: RANDOM_UUID,
  });
  check(
    "PUT -> 200 and value changed",
    r.status === 200 && r.data.owner_name === "Tester Updated",
    r,
  );
  check("PUT ignores id in body", r.data?.id === userId, r.data);

  r = await call("PUT", `/user/${userId}`, { junk: 1 });
  check("PUT with no valid fields -> 400", r.status === 400, r);

  r = await call("GET", `/user/${RANDOM_UUID}`);
  check("GET unknown uuid -> 404", r.status === 404, r);

  r = await call("GET", "/user/not-a-uuid");
  check("GET invalid uuid -> 400", r.status === 400, r);

  console.log("\n=== PRODUCT ===");
  r = await call("POST", "/product", { name: "Rice" });
  check("POST without user_id -> 400", r.status === 400, r);

  r = await call("POST", "/product", { user_id: RANDOM_UUID, name: "Ghost" });
  check("POST with nonexistent user_id -> 400 (FK)", r.status === 400, r);

  r = await call("POST", "/product", {
    user_id: userId,
    name: "Rice",
    unit: "kg",
    current_stock: 100,
  });
  check("POST valid -> 201", r.status === 201, r);
  productId = r.data?.id;

  r = await call("GET", `/product/${productId}`);
  check(
    "GET -> 200 with correct data",
    r.status === 200 && r.data.name === "Rice",
    r,
  );

  r = await call("PUT", `/product/${productId}`, {
    current_stock: 90,
    user_id: RANDOM_UUID,
  });
  check(
    "PUT -> 200 and stock changed",
    r.status === 200 && Number(r.data.current_stock) === 90,
    r,
  );
  check("PUT cannot change user_id", r.data?.user_id === userId, r.data);

  r = await call("GET", `/product/${RANDOM_UUID}`);
  check("GET unknown uuid -> 404", r.status === 404, r);

  console.log("\n=== ALIAS ===");
  r = await call("POST", "/alias", { product_id: productId, alias: "akki" });
  check("POST without business_id -> 400", r.status === 400, r);

  r = await call("POST", "/alias", { business_id: userId, alias: "akki" });
  check("POST without product_id -> 400", r.status === 400, r);

  r = await call("POST", "/alias", {
    business_id: userId,
    product_id: productId,
  });
  check("POST without alias -> 400", r.status === 400, r);

  r = await call("POST", "/alias", {
    business_id: userId,
    product_id: productId,
    alias: "   ",
  });
  check("POST with blank alias -> 400", r.status === 400, r);

  r = await call("POST", "/alias", {
    business_id: userId,
    product_id: RANDOM_UUID,
    alias: "ghost",
  });
  check("POST with nonexistent product_id -> 400 (FK)", r.status === 400, r);

  r = await call("POST", "/alias", {
    business_id: userId,
    product_id: productId,
    alias: "  Akki   Rice ",
    lang: "kn-latn",
  });
  check("POST valid -> 201", r.status === 201, r);
  aliasId = r.data?.id;
  check(
    "alias_norm is lowercased, trimmed, single-spaced",
    r.data?.alias_norm === "akki rice",
    r.data,
  );
  check("source defaults to 'seed'", r.data?.source === "seed", r.data);

  r = await call("POST", "/alias", {
    business_id: userId,
    product_id: productId,
    alias: "ಅಕ್ಕಿ",
    lang: "kn",
    source: "manual",
  });
  check(
    "POST Kannada script alias -> 201",
    r.status === 201 && r.data.alias === "ಅಕ್ಕಿ",
    r,
  );
  aliasId2 = r.data?.id;

  r = await call("POST", "/alias", {
    business_id: userId,
    product_id: productId,
    alias: "AKKI RICE",
  });
  check("POST duplicate alias (different case) -> 409", r.status === 409, r);

  r = await call("GET", `/alias/${aliasId}`);
  check(
    "GET -> 200 with correct data",
    r.status === 200 && r.data.alias_norm === "akki rice",
    r,
  );

  r = await call("PUT", `/alias/${aliasId}`, {
    lang: "kn-latn-v2",
    business_id: RANDOM_UUID,
  });
  check(
    "PUT -> 200 and lang changed",
    r.status === 200 && r.data.lang === "kn-latn-v2",
    r,
  );
  check(
    "PUT cannot change business_id",
    r.data?.business_id === userId,
    r.data,
  );

  r = await call("PUT", `/alias/${aliasId}`, { alias: "Chawal" });
  check(
    "PUT alias -> alias_norm re-normalised",
    r.status === 200 && r.data.alias_norm === "chawal",
    r,
  );

  r = await call("PUT", `/alias/${aliasId}`, { alias: "ಅಕ್ಕಿ" });
  check("PUT alias to an existing one -> 409", r.status === 409, r);

  r = await call("PUT", `/alias/${aliasId}`, { business_id: RANDOM_UUID });
  check("PUT with only protected fields -> 400", r.status === 400, r);

  r = await call("GET", `/alias/${RANDOM_UUID}`);
  check("GET unknown uuid -> 404", r.status === 404, r);

  r = await call("GET", "/alias/not-a-uuid");
  check("GET invalid uuid -> 400", r.status === 400, r);

  console.log("\n=== TRANSACTION ===");
  r = await call("POST", "/trans", { user_id: userId, product_id: productId });
  check("POST without qty/rate -> 400", r.status === 400, r);

  r = await call("POST", "/trans", {
    user_id: userId,
    product_id: productId,
    customer_name: "Ravi",
    qty: 5,
    rate: 60,
  });
  check("POST valid -> 201", r.status === 201, r);
  transId = r.data?.id;

  r = await call("GET", `/trans/${transId}`);
  check(
    "GET -> 200 with correct data",
    r.status === 200 && r.data.customer_name === "Ravi",
    r,
  );

  r = await call("PUT", `/trans/${transId}`, {
    qty: 8,
    product_id: RANDOM_UUID,
  });
  check(
    "PUT -> 200 and qty changed",
    r.status === 200 && Number(r.data.qty) === 8,
    r,
  );
  check(
    "PUT cannot change product_id",
    r.data?.product_id === productId,
    r.data,
  );

  r = await call("PUT", `/trans/${transId}`, { user_id: RANDOM_UUID });
  check("PUT with only protected fields -> 400", r.status === 400, r);

  console.log("\n=== FK PROTECTION ===");
  r = await call("DELETE", `/user/${userId}`);
  check("DELETE user that has products -> 400 (FK)", r.status === 400, r);

  console.log("\n=== DELETE / CLEANUP ===");
  r = await call("DELETE", `/alias/${aliasId}`);
  check("DELETE alias -> 200", r.status === 200, r);
  r = await call("GET", `/alias/${aliasId}`);
  check("GET deleted alias -> 404", r.status === 404, r);
  r = await call("DELETE", `/alias/${aliasId}`);
  check("DELETE already-deleted alias -> 404", r.status === 404, r);

  r = await call("DELETE", `/trans/${transId}`);
  check("DELETE transaction -> 200", r.status === 200, r);
  r = await call("DELETE", `/product/${productId}`);
  check("DELETE product -> 200", r.status === 200, r);

  r = await call("GET", `/alias/${aliasId2}`);
  check("Deleting product cascades to its aliases -> 404", r.status === 404, r);

  r = await call("DELETE", `/user/${userId}`);
  check("DELETE user -> 200", r.status === 200, r);

  r = await call("GET", `/trans/${transId}`);
  check("GET deleted transaction -> 404", r.status === 404, r);
  r = await call("DELETE", `/user/${userId}`);
  check("DELETE already-deleted user -> 404", r.status === 404, r);

  console.log(`\nDone: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main();
