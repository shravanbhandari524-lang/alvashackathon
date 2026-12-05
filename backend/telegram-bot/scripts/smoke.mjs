import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Bot } from "grammy";
import { loadConfig, redactSecret } from "../src/config.js";
import { createLinksStore } from "../src/links.js";
import { createBackendClient } from "../src/backendClient.js";
import { createTelegramBot } from "../src/bot.js";
import { cleanMarkdownForTelegram, splitMessage } from "../src/format.js";

let passed = 0;
let failed = 0;

function recordPass(name, detail = "") {
  passed += 1;
  console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
}

function recordFail(name, err) {
  failed += 1;
  console.error(`FAIL  ${name} — ${err?.message || String(err)}`);
}

function makeTextUpdate(updateId, userId, chatId, text) {
  const entities = text.startsWith("/")
    ? [{ offset: 0, length: text.split(/\s+/)[0].length, type: "bot_command" }]
    : undefined;
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      chat: { id: chatId, type: "private" },
      from: { id: userId, is_bot: false, first_name: "Smoke" },
      text,
      ...(entities ? { entities } : {}),
    },
  };
}

function makeCallbackUpdate(updateId, userId, chatId, data) {
  return {
    update_id: updateId,
    callback_query: {
      id: `cbq-${updateId}`,
      from: { id: userId, is_bot: false, first_name: "Smoke" },
      chat_instance: String(chatId),
      data,
      message: {
        message_id: updateId - 1,
        date: Math.floor(Date.now() / 1000),
        chat: { id: chatId, type: "private" },
        text: "menu",
      },
    },
  };
}

async function run() {
  // 1. Validate env config & fail-fast behavior
  let config;
  try {
    config = loadConfig();
    assert.ok(config.telegramBotToken.length > 0, "TELEGRAM_BOT_TOKEN must be present");
    assert.throws(
      () => loadConfig({ envPath: "/nonexistent/.env", env: {} }),
      /TELEGRAM_BOT_TOKEN/,
    );
    recordPass("loadConfig()", `BOT_MOCK=${config.botMock}, backend=${config.backendBaseUrl}`);
  } catch (err) {
    recordFail("loadConfig()", err);
    process.exit(1);
  }

  // 2. Verify live Telegram token with getMe()
  try {
    const liveBot = new Bot(config.telegramBotToken);
    const me = await liveBot.api.getMe();
    assert.ok(me?.username, "getMe() did not return username");
    recordPass("Telegram api.getMe()", `@${me.username}`);
  } catch (err) {
    recordFail("Telegram api.getMe()", new Error(redactSecret(err?.message, config.telegramBotToken)));
  }

  // 3. Full grammY + BOT_MOCK=true round trip (auth, all customer tools, callbacks, all 4 chat reply types)
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "vendora-tg-smoke-"));
  try {
    const mockConfig = loadConfig({ overrides: { BOT_MOCK: true } });
    const linksStore = createLinksStore(path.join(tmpDir, "links.json"));
    const backendClient = createBackendClient(mockConfig);
    const bot = createTelegramBot({ config: mockConfig, backendClient, linksStore });

    bot.botInfo = {
      id: 900001,
      is_bot: true,
      first_name: "Vendora Smoke Bot",
      username: "vendora_smoke_bot",
      can_join_groups: true,
      can_read_all_group_messages: false,
      supports_inline_queries: false,
      can_connect_to_business: false,
      has_main_web_app: false,
    };

    const outgoing = [];
    bot.api.config.use(async (_prev, method, payload) => {
      outgoing.push({ method, payload });
      if (method === "sendChatAction" || method === "deleteMessage" || method === "answerCallbackQuery") {
        return { ok: true, result: true };
      }
      return {
        ok: true,
        result: {
          message_id: outgoing.length,
          date: Math.floor(Date.now() / 1000),
          chat: { id: payload.chat_id, type: "private" },
        },
      };
    });

    assert.equal(splitMessage("x".repeat(5000)).length, 2);
    assert.equal(
      cleanMarkdownForTelegram("### Quote\n| Item | Qty |\n|---|---|\n| Rice | 2 |"),
      "Quote\n• Item | Qty\n• Rice | 2",
    );

    const tgUserId = 999001;
    const chatId = 888001;
    let uid = 1;

    // /start + /help + unauthenticated prompt
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/start"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/help"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "Hello"));
    assert.ok(outgoing.some((c) => c.method === "sendMessage" && c.payload.text.includes("/login <email> <password>")));

    // Customer-only enforcement: reject admin login
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/login owner@ashatraders.in secret123"));
    assert.equal(await linksStore.get(tgUserId), null);

    // Customer /login + /whoami
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/login ravi@store.in secret123"));
    const session = await linksStore.get(tgUserId);
    assert.ok(session?.token === "mock-customer-jwt" && session?.userId);
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/whoami"));

    // All direct customer tools + callbacks
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/products rice"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/orders"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/order demo-ord-1001"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/pay demo-ord-1002"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/invoice demo-ord-1001"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/complaints"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/complain demo-ord-1001 | Tata Salt | Packet torn"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/returns"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/return demo-ord-1001 | Notebook | Damaged"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/cancel demo-ord-1002 | Changed quantity"));
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/notifications"));
    await bot.handleUpdate(makeCallbackUpdate(uid++, tgUserId, chatId, "notif:readall"));
    await bot.handleUpdate(makeCallbackUpdate(uid++, tgUserId, chatId, "inv:demo-ord-1001"));

    // Non-text message polite ignore
    await bot.handleUpdate({
      update_id: uid++,
      message: {
        message_id: uid,
        date: Math.floor(Date.now() / 1000),
        chat: { id: chatId, type: "private" },
        from: { id: tgUserId, is_bot: false, first_name: "Smoke" },
        photo: [{ file_id: "x", file_unique_id: "y", width: 10, height: 10 }],
      },
    });
    assert.ok(outgoing.some((c) => c.method === "sendMessage" && c.payload.text.includes("not supported yet")));

    // All 4 BOT_MOCK chat contract response types
    const mockPrompts = [
      { label: "normal", text: "What products do you have?" },
      { label: "paymentRequest", text: "2 bag rice order bhej do" },
      { label: "invoiceAttachment", text: "Send my invoice pdf" },
      { label: "pendingApproval", text: "I want to return damaged item" },
    ];

    for (const item of mockPrompts) {
      const startIdx = outgoing.length;
      await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, item.text));
      const slice = outgoing.slice(startIdx);
      assert.ok(slice.some((c) => c.method === "sendChatAction" && c.payload.action === "typing"), `${item.label} missing typing indicator`);

      if (item.label === "paymentRequest") {
        const payMsg = slice.find((c) => c.method === "sendMessage" && c.payload.reply_markup);
        assert.ok(payMsg, "paymentRequest inline URL button missing");
        const serializedMarkup = JSON.stringify(payMsg.payload.reply_markup);
        assert.ok(serializedMarkup.includes("/orders/demo-ord-1001"), "payment URL missing order ID");
      }
      if (item.label === "invoiceAttachment") {
        const docCall = slice.find((c) => c.method === "sendDocument");
        assert.ok(docCall, "invoiceAttachment sendDocument call missing");
      }
      if (item.label === "pendingApproval") {
        const notice = slice.find((c) => c.method === "sendMessage" && c.payload.text.toLowerCase().includes("owner has been notified"));
        assert.ok(notice, "pendingApproval owner notice missing");
      }
      recordPass(`mock handleUpdate (${item.label})`, `${slice.length} Telegram API calls`);
    }

    // /logout + /signup round trip
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/logout"));
    assert.equal(await linksStore.get(tgUserId), null);

    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/signup Ravi | ravi2@store.in | secret123"));
    const signedUp = await linksStore.get(tgUserId);
    assert.equal(signedUp?.email, "ravi2@store.in");
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/unlink"));
    assert.equal(await linksStore.get(tgUserId), null);

    // Space-separated /signup fallback
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/signup Ravi Sharma ravi3@store.in secret123"));
    const signedUpSpaces = await linksStore.get(tgUserId);
    assert.equal(signedUpSpaces?.email, "ravi3@store.in");
    await bot.handleUpdate(makeTextUpdate(uid++, tgUserId, chatId, "/unlink"));
    assert.equal(await linksStore.get(tgUserId), null);

    recordPass("all customer commands & callbacks", `${outgoing.length} total API calls verified`);
  } catch (err) {
    recordFail("mock-mode grammY round trip", err);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }

  console.log(`\nSmoke summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run();
