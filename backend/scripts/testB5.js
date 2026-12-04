import assert from "node:assert/strict";
import { AIMessage } from "@langchain/core/messages";
import app from "../app.js";
import supabase from "../db/db.js";
import { createTestAuthSession } from "./_authHelper.js";
import { handleChat } from "../agents/chatService.js";
import { buildToolsForRole } from "../agents/langchainTools.js";
import { createOrderTool } from "../tools/orders.tool.js";
import { createComplaintTool } from "../tools/support.tool.js";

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

/**
 * Helper to create a scripted mock chat model (supports .bindTools() and .invoke())
 * that replays deterministic tool calls / replies per round.
 */
function createScriptedModel(handler) {
  let round = 0;
  const runnable = {
    bindTools: () => runnable,
    invoke: async (messages) => {
      round++;
      return handler(messages, round);
    },
  };
  return runnable;
}

const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const tempProductIds = [];
const tempOrderIds = [];
let customerA;
let customerB;

try {
  customerA = await createTestAuthSession({ role: "customer", name: "B5 Customer A" });
  customerB = await createTestAuthSession({ role: "customer", name: "B5 Customer B" });

  const { data: tempProds, error: pErr } = await supabase
    .from("products")
    .insert([
      {
        user_id: customerA.id,
        name: "__B5 Test Diary__",
        unit: "piece",
        current_stock: 20,
        unit_price: 120,
      },
    ])
    .select();
  assert.ok(!pErr && tempProds?.length === 1, pErr?.message);
  const diary = tempProds[0];
  tempProductIds.push(diary.id);

  await test("Role isolation: customer has zero admin tools; admin has admin tools", async () => {
    const custTools = buildToolsForRole({ role: "customer", userId: customerA.id });
    const custNames = new Set(custTools.map((t) => t.name));
    for (const forbidden of [
      "update_price",
      "add_product",
      "soft_delete_product",
      "restock",
      "reply_complaint",
      "daily_summary",
      "decide_approval",
      "get_analytics",
    ]) {
      assert.equal(custNames.has(forbidden), false, `Customer must not have ${forbidden}`);
    }
    assert.ok(custNames.has("create_order") && custNames.has("search_policy"));

    const adminTools = buildToolsForRole({ role: "admin", userId: null });
    const adminNames = new Set(adminTools.map((t) => t.name));
    assert.ok(
      adminNames.has("update_price") &&
        adminNames.has("restock") &&
        adminNames.has("daily_summary") &&
        adminNames.has("decide_approval"),
    );
  });

  let createdOrderId = null;
  const orderSessionId = `b5-order-${Date.now()}`;

  await test("Customer Hinglish order: search -> clarify/confirm -> create_order -> paymentRequest", async () => {
    // Turn 1: Hinglish lookup + confirmation summary (no create_order yet)
    const turn1Model = createScriptedModel((_msgs, round) => {
      if (round === 1) {
        return new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "call_search_1",
              name: "search_products",
              args: { query: "Diary" },
            },
            {
              id: "call_stock_1",
              name: "check_stock",
              args: { productId: diary.id, quantity: 3 },
            },
          ],
        });
      }
      return new AIMessage(
        "__B5 Test Diary__ ₹120/piece par available hai (20 stock mein). 3 pieces ka total ₹360 + 5% GST = ₹378 hoga. Confirm karein toh order place kar doon?",
      );
    });

    const r1 = await handleChat({
      sessionId: orderSessionId,
      message: "Mujhe 3 diary chahiye",
      auth: { role: "customer", userId: customerA.id },
      overrideModels: { primary: turn1Model },
    });
    assert.equal(r1.sessionId, orderSessionId);
    assert.equal(r1.paymentRequest, null);
    assert.ok(r1.steps.some((s) => s.type === "lookup" && s.name === "search_products"));
    assert.ok(r1.reply.includes("Confirm"));

    // Turn 2 (same sessionId): customer confirms -> create_order in action node
    const turn2Model = createScriptedModel((msgs, round) => {
      if (round === 1) {
        return new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "call_create_order",
              name: "create_order",
              args: {
                items: [{ productId: diary.id, quantity: 3 }],
              },
            },
          ],
        });
      }
      const lastToolMsg = msgs.at(-1);
      const parsed = JSON.parse(lastToolMsg.content);
      createdOrderId = parsed.data.id;
      return new AIMessage(
        `Aapka order ${createdOrderId} place ho gaya hai! Total ₹${parsed.data.totalAmount} pay karne ke liye payment button use karein.`,
      );
    });

    const r2 = await handleChat({
      sessionId: orderSessionId,
      message: "Haan confirm, order kar do",
      auth: { role: "customer", userId: customerA.id },
      overrideModels: { primary: turn2Model },
    });
    assert.ok(createdOrderId);
    tempOrderIds.push(createdOrderId);
    assert.ok(r2.paymentRequest, "Expected paymentRequest after create_order");
    assert.equal(r2.paymentRequest.orderId, createdOrderId);
    assert.equal(r2.paymentRequest.amount, 378);
    assert.equal(r2.paymentRequest.currency, "INR");
    assert.ok(r2.steps.some((s) => s.type === "action" && s.name === "create_order"));
  });

  await test("Session isolation: another customer cannot reuse customer A's sessionId", async () => {
    await assert.rejects(
      () =>
        handleChat({
          sessionId: orderSessionId,
          message: "Show my order",
          auth: { role: "customer", userId: customerB.id },
          overrideModels: { primary: createScriptedModel(() => new AIMessage("hi")) },
        }),
      /access to this chat session/i,
    );
  });

  await test("Cancellation flow: searches policy and auto-approves pending_payment order", async () => {
    const cancelModel = createScriptedModel((_msgs, round) => {
      if (round === 1) {
        return new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "call_pol_cancel",
              name: "search_policy",
              args: { query: "cancel order before dispatch" },
            },
          ],
        });
      }
      if (round === 2) {
        return new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "call_cancel",
              name: "request_cancellation",
              args: {
                orderId: createdOrderId,
                reason: "Ordered wrong quantity by mistake",
              },
            },
          ],
        });
      }
      return new AIMessage("Your order was cancelled automatically before dispatch.");
    });

    const r = await handleChat({
      message: "Please cancel this order, ordered wrong quantity",
      auth: { role: "customer", userId: customerA.id },
      overrideModels: { primary: cancelModel },
    });
    assert.equal(r.pendingApproval, null);
    assert.ok(r.steps.some((s) => s.name === "request_cancellation"));
  });

  let pendingApprovalId = null;
  let complaintOrderId = null;

  await test("Return flow escalates opened >48h return to pendingApproval for owner", async () => {
    const ordRes = await createOrderTool.execute(
      { items: [{ productId: diary.id, quantity: 1 }] },
      { role: "customer", userId: customerA.id },
    );
    assert.equal(ordRes.ok, true);
    complaintOrderId = ordRes.data.id;
    tempOrderIds.push(complaintOrderId);

    const returnModel = createScriptedModel((_msgs, round) => {
      if (round === 1) {
        return new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "call_pol_ret",
              name: "search_policy",
              args: { query: "return damaged item after 48 hours" },
            },
          ],
        });
      }
      if (round === 2) {
        return new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "call_ret",
              name: "request_return",
              args: {
                orderId: complaintOrderId,
                itemName: "__B5 Test Diary__",
                reason: "Pages are damaged and pack is opened",
                hoursSinceDelivery: 72,
                isOpened: true,
              },
            },
          ],
        });
      }
      return new AIMessage("Your return request has been escalated to the store owner.");
    });

    const r = await handleChat({
      message: "Diary pages are damaged, want to return after 3 days",
      auth: { role: "customer", userId: customerA.id },
      overrideModels: { primary: returnModel },
    });
    assert.ok(r.pendingApproval, "Expected pendingApproval for escalated return");
    assert.equal(r.pendingApproval.kind, "return");
    pendingApprovalId = r.pendingApproval.id;
  });

  await test("Complaint verification rejects non-order item and files valid item complaint", async () => {
    const bad = await createComplaintTool.execute(
      {
        orderId: complaintOrderId,
        itemName: "Nonexistent Eraser",
        issue: "Broken",
      },
      { role: "customer", userId: customerA.id },
    );
    assert.equal(bad.ok, false);
    assert.equal(bad.error.code, "ITEM_NOT_IN_ORDER");

    const good = await createComplaintTool.execute(
      {
        orderId: complaintOrderId,
        itemName: "__B5 Test Diary__",
        issue: "Cover arrived torn",
      },
      { role: "customer", userId: customerA.id },
    );
    assert.equal(good.ok, true);
    assert.equal(good.data.status, "open");
  });

  await test("Admin agent decides approval, restocks with confirmation, and fetches IST daily summary", async () => {
    const adminModel = createScriptedModel((_msgs, round) => {
      if (round === 1) {
        return new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "call_approve",
              name: "decide_approval",
              args: {
                approvalId: pendingApprovalId,
                decision: "approve",
                note: "Approved replacement",
              },
            },
            {
              id: "call_restock",
              name: "restock",
              args: {
                productId: diary.id,
                quantity: 10,
                confirmed: true,
              },
            },
            {
              id: "call_summary",
              name: "daily_summary",
              args: {},
            },
          ],
        });
      }
      return new AIMessage("Approved the return, restocked 10 units, and pulled today's IST summary.");
    });

    const r = await handleChat({
      message: "Approve the pending return, confirm restock 10 diaries, and give today's status",
      auth: { role: "admin", userId: null },
      overrideModels: { primary: adminModel },
    });
    assert.ok(r.steps.some((s) => s.name === "decide_approval"));
    assert.ok(r.steps.some((s) => s.name === "restock"));
    assert.ok(r.steps.some((s) => s.name === "daily_summary"));
  });

  await test("LLM error recovery: uses fallback model when primary fails", async () => {
    const failingPrimary = {
      bindTools: () => failingPrimary,
      invoke: async () => {
        throw new Error("Simulated primary LLM outage");
      },
    };
    const workingFallback = createScriptedModel(
      () => new AIMessage("Fallback model answered cleanly!"),
    );

    const r = await handleChat({
      message: "Hello",
      auth: { role: "customer", userId: customerA.id },
      overrideModels: { primary: failingPrimary, fallback: workingFallback },
    });
    assert.equal(r.reply, "Fallback model answered cleanly!");
    assert.ok(r.steps.some((s) => s.name.includes("(fallback)")));
  });

  await test("POST /api/chat returns contract shape gracefully even without live LLM key", async () => {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...customerA.headers,
      },
      body: JSON.stringify({ message: "What can you do?" }),
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.ok(json.sessionId && typeof json.reply === "string");
    assert.ok(Array.isArray(json.steps) && Array.isArray(json.attachments));
    assert.ok("pendingApproval" in json && "paymentRequest" in json);
  });
} finally {
  if (tempOrderIds.length > 0) {
    const { data: rets } = await supabase
      .from("returns")
      .select("approval_id")
      .in("order_id", tempOrderIds);
    const appIds = (rets || []).map((r) => r.approval_id).filter(Boolean);
    await supabase.from("returns").delete().in("order_id", tempOrderIds);
    await supabase.from("complaints").delete().in("order_id", tempOrderIds);
    if (appIds.length > 0) {
      await supabase.from("approvals").delete().in("id", appIds);
    }
    await supabase.from("transactions").delete().in("order_id", tempOrderIds);
    await supabase.from("orders").delete().in("id", tempOrderIds);
  }
  if (tempProductIds.length > 0) {
    await supabase.from("product_alias").delete().in("product_id", tempProductIds);
    await supabase.from("products").delete().in("id", tempProductIds);
  }
  await Promise.all([customerA?.cleanup(), customerB?.cleanup()]);
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\nB5 test summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
