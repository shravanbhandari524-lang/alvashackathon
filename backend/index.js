import app from "./app.js";
import { env } from "./config/env.js";
import { ensureDefaultAdmin } from "./auth/authService.js";
import { startDailySummaryCron } from "./jobs/dailySummary.js";
import { expireStalePendingOrders } from "./orders/orderService.js";
import { startSupabaseRealtime, stopSupabaseRealtime } from "./db/realtime.js";
import { startEmbeddedTelegramBot } from "./telegram-bot/src/index.js";

let telegramHandle = null;

const server = app.listen(env.port, (err) => {
  if (err) {
    console.error(
      `[startup] Failed to listen on port ${env.port} (${err.code || "ERR"}): ${err.message}. Stop the existing process on port ${env.port} and retry.`,
    );
    process.exit(1);
  }
  console.log(`server started on port ${env.port}`);
  ensureDefaultAdmin().catch((err) => {
    console.error("[auth] ensureDefaultAdmin failed:", err?.message || err);
  });
  startDailySummaryCron();
  startSupabaseRealtime();
  expireStalePendingOrders({ force: true }).catch(() => {});
  const interval = setInterval(() => {
    expireStalePendingOrders({ force: true }).catch(() => {});
  }, 5 * 60_000);
  interval.unref();

  startEmbeddedTelegramBot({
    port: env.port,
    frontendUrl: env.frontendUrl,
  })
    .then((handle) => {
      telegramHandle = handle;
    })
    .catch((err) => {
      console.error("[telegram] Startup failed:", err?.message || err);
    });
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] Received ${signal}, stopping backend and Telegram bot...`);
  if (telegramHandle?.stop) {
    await telegramHandle.stop().catch(() => {});
  }
  await stopSupabaseRealtime().catch(() => {});
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
