import assert from "node:assert/strict";
import supabase from "../db/db.js";
import { embedTexts, EMBEDDING_DIMENSION } from "../rag/embed.js";
import { ingestPolicies, loadPolicyChunks } from "../rag/ingest.js";
import { searchPolicyTool } from "../tools/policy.tool.js";

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name} -> ${err.message}`);
  }
}

await test("Load and chunk 4 policy documents", async () => {
  const chunks = await loadPolicyChunks();
  assert.ok(chunks.length >= 10, `Expected >= 10 chunks, got ${chunks.length}`);
  const docs = new Set(chunks.map((c) => c.doc));
  for (const d of [
    "cancellation",
    "returns_refunds",
    "payment_invoicing",
    "delivery",
  ]) {
    assert.ok(docs.has(d), `Missing policy doc: ${d}`);
  }
});

await test("Live Cohere embed-v5.0-fast generates 1024-dim multilingual embeddings", async () => {
  const vecs = await embedTexts(
    ["cancel order before dispatch", "damaged saman wapas karna hai"],
    "search_query",
  );
  assert.equal(vecs.length, 2);
  assert.equal(vecs[0].length, EMBEDDING_DIMENSION);
  assert.equal(vecs[1].length, EMBEDDING_DIMENSION);
});

// Check whether owner has applied backend/sql/proposed/policy_chunks.sql yet
const { error: probeErr } = await supabase
  .from("policy_chunks")
  .select("id")
  .limit(1);

if (probeErr) {
  await test("Missing policy_chunks fails safely without inventing policy", async () => {
    const res = await searchPolicyTool.execute(
      { query: "Can I cancel my order?" },
      { role: "customer", userId: "00000000-0000-0000-0000-000000000001" },
    );
    assert.equal(res.ok, false);
    assert.equal(res.error.code, "POLICY_INDEX_UNAVAILABLE");
  });

  console.log(
    `\nPENDING OWNER SQL: 'policy_chunks' table is not in Supabase yet (${probeErr.message}).`,
  );
  console.log(
    "Apply backend/sql/proposed/policy_chunks.sql in Supabase SQL Editor, then run:",
  );
  console.log("  npm run rag:ingest && npm run test:b3");
  console.log(`\nPartial B3 check: ${passed} passed, ${failed} failed (DB hybrid search not yet run)`);
  process.exit(2);
}

await test("Policy ingestion is safe to re-run (idempotent upsert)", async () => {
  const first = await ingestPolicies();
  const second = await ingestPolicies();
  assert.equal(first.count, second.count);
  assert.ok(first.count >= 10);
});

const cases = [
  {
    label: "English cancellation before dispatch",
    query: "Can I cancel my order before dispatch?",
    expectedDoc: "cancellation",
    expectedSection: "Cancellation Before Dispatch",
  },
  {
    label: "Hinglish cancellation before dispatch",
    query: "order cancel karna hai dispatch se pehle",
    expectedDoc: "cancellation",
  },
  {
    label: "Hinglish damaged return & refund timeline",
    query: "damaged item return aur refund kitne din me milega?",
    expectedDoc: "returns_refunds",
  },
  {
    label: "English non-returnable loose grains",
    query: "Can I return loose grains or pulses?",
    expectedDoc: "returns_refunds",
    expectedSection: "Non-Returnable Items",
  },
  {
    label: "Hinglish GST invoice & Razorpay payment",
    query: "GST invoice aur Razorpay payment kaise milega?",
    expectedDoc: "payment_invoicing",
  },
  {
    label: "Hinglish delivery timeline & fee",
    query: "delivery kitne din mein aur charge kitna hai?",
    expectedDoc: "delivery",
  },
];

for (const c of cases) {
  await test(`search_policy: ${c.label}`, async () => {
    const res = await searchPolicyTool.execute(
      { query: c.query, limit: 3 },
      { role: "customer", userId: "00000000-0000-0000-0000-000000000001" },
    );
    assert.equal(res.ok, true, res.error?.message);
    assert.ok(res.data.length > 0, "Expected at least 1 policy chunk");
    const top = res.data[0];
    assert.equal(
      top.doc,
      c.expectedDoc,
      `Expected top doc '${c.expectedDoc}', got '${top.doc}' (${top.section})`,
    );
    if (c.expectedSection) {
      assert.ok(
        res.data.some((r) => r.section === c.expectedSection),
        `Expected section '${c.expectedSection}' in top results: ${JSON.stringify(res.data.map((r) => r.citation))}`,
      );
    }
  });
}

console.log(`\nB3 test summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
