import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, redactSecret } from "./config.js";
import { createLinksStore } from "./links.js";
import { createBackendClient } from "./backendClient.js";
import { BOT_COMMANDS, createTelegramBot } from "./bot.js";

/**
 * Start the Telegram long-polling bot embedded inside the backend process.
 * Never throws/crashes the HTTP server if TELEGRAM_BOT_TOKEN is unset or Telegram API fails.
 */
export async function startEmbeddedTelegramBot({
  port = 8080,
  frontendUrl = "",
  logger = console,
} = {}) {
  if (String(process.env.TELEGRAM_BOT_ENABLED || "true").trim().toLowerCase() === "false") {
    logger.log("[telegram] Disabled via TELEGRAM_BOT_ENABLED=false");
    return null;
  }

  let config;
  try {
    config = loadConfig({
      overrides: {
        BACKEND_BASE_URL: process.env.BACKEND_BASE_URL || `http://127.0.0.1:${port}`,
        ...(process.env.FRONTEND_BASE_URL || frontendUrl
          ? { FRONTEND_BASE_URL: process.env.FRONTEND_BASE_URL || frontendUrl }
          : {}),
      },
    });
  } catch (err) {
    logger.warn(`[telegram] Skipping Telegram bot startup: ${err.message}`);
    return null;
  }

  const linksStore = createLinksStore();
  const backendClient = createBackendClient(config, logger);
  const bot = createTelegramBot({ config, backendClient, linksStore, logger });

  let botInfo;
  try {
    botInfo = await bot.api.getMe();
  } catch (err) {
    const safeMsg = redactSecret(
      err?.message || "Telegram API authentication failed",
      config.telegramBotToken,
    );
    logger.error(`[telegram] Failed to verify TELEGRAM_BOT_TOKEN via getMe(): ${safeMsg}`);
    return null;
  }

  await bot.api.setMyCommands(BOT_COMMANDS).catch((err) => {
    logger.warn(
      `[telegram] Could not register Telegram command menu: ${redactSecret(err?.message || "unknown", config.telegramBotToken)}`,
    );
  });

  logger.log(
    `[telegram] Connected as @${botInfo.username} (BOT_MOCK=${config.botMock}, backend=${config.backendBaseUrl})`,
  );

  let stopped = false;
  const pollingPromise = bot
    .start({
      onStart: () => {
        logger.log(`[telegram] Polling for updates as @${botInfo.username}`);
      },
    })
    .catch((err) => {
      if (!stopped) {
        logger.error(
          `[telegram] Polling stopped with error: ${redactSecret(err?.message || "unknown error", config.telegramBotToken)}`,
        );
      }
    });

  return {
    bot,
    botInfo,
    pollingPromise,
    async stop() {
      if (stopped) return;
      stopped = true;
      try {
        await bot.stop();
      } catch (err) {
        logger.error(
          `[telegram] Error stopping bot: ${redactSecret(err?.message || "unknown", config.telegramBotToken)}`,
        );
      }
    },
  };
}

async function runStandalone() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`[startup] ${err.message}`);
    process.exit(1);
  }

  const linksStore = createLinksStore();
  const backendClient = createBackendClient(config, console);
  const bot = createTelegramBot({ config, backendClient, linksStore, logger: console });

  let botInfo;
  try {
    botInfo = await bot.api.getMe();
  } catch (err) {
    const safeMsg = redactSecret(err?.message || "Telegram API authentication failed", config.telegramBotToken);
    console.error(`[startup] Failed to verify TELEGRAM_BOT_TOKEN via getMe(): ${safeMsg}`);
    process.exit(1);
  }

  await bot.api.setMyCommands(BOT_COMMANDS).catch((err) => {
    console.warn(`[startup] Could not register Telegram command menu: ${redactSecret(err?.message || "unknown", config.telegramBotToken)}`);
  });

  console.log(
    `[startup] Connected to Telegram as @${botInfo.username} (BOT_MOCK=${config.botMock}, backend=${config.backendBaseUrl})`,
  );

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`[shutdown] Received ${signal}, stopping Telegram polling...`);
    try {
      await bot.stop();
    } catch (err) {
      console.error(`[shutdown] Error stopping bot: ${redactSecret(err?.message || "unknown", config.telegramBotToken)}`);
    }
    process.exit(0);
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  await bot.start({
    onStart: () => {
      console.log(`[polling] Listening for updates as @${botInfo.username}`);
    },
  });
}

const isDirectEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntry) {
  runStandalone().catch((err) => {
    console.error(`[fatal] Unhandled error: ${redactSecret(err?.message || "unknown error")}`);
    process.exit(1);
  });
}
