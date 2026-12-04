import app from "./app.js";
import { env } from "./config/env.js";
import { ensureDefaultAdmin } from "./auth/authService.js";
import { startDailySummaryCron } from "./jobs/dailySummary.js";
import { expireStalePendingOrders } from "./orders/orderService.js";

app.listen(env.port, () => {
  console.log(`server started on port ${env.port}`);
  ensureDefaultAdmin().catch((err) => {
    console.error("[auth] ensureDefaultAdmin failed:", err?.message || err);
  });
  startDailySummaryCron();
  expireStalePendingOrders({ force: true }).catch(() => {});
  const interval = setInterval(() => {
    expireStalePendingOrders({ force: true }).catch(() => {});
  }, 5 * 60_000);
  interval.unref();
});
