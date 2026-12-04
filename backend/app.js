import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { corsMiddleware } from "./middleware/cors.middleware.js";
import { requestTimeout } from "./middleware/timeout.middleware.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import healthRouter from "./routes/health.route.js";
import authRouter from "./routes/auth.route.js";
import contractProductsRouter from "./routes/contractProducts.route.js";
import ordersRouter from "./routes/orders.route.js";
import paymentsRouter from "./routes/payments.route.js";
import invoicesRouter from "./routes/invoices.route.js";
import chatRouter from "./routes/chat.route.js";
import adminRouter from "./routes/admin.route.js";
import { notificationsRouter, pushRouter } from "./routes/notifications.route.js";
import supportRouter from "./routes/support.route.js";
import userRouter from "./routes/user.route.js";
import productRouter from "./routes/product.route.js";
import transRouter from "./routes/transaction.route.js";
import aliasRouter from "./routes/aliase.route.js";

const app = express();

app.set("trust proxy", 1);
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);
app.use(corsMiddleware);
app.use(
  express.json({
    limit: env.maxBodySize,
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  }),
);
app.use(requestTimeout());

// Contract routes (AGENTS.md section 7)
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/products", contractProductsRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/invoices", invoicesRouter);
app.use("/api/chat", chatRouter);
app.use("/api/admin", adminRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/push", pushRouter);
app.use("/api", supportRouter);

// Existing CRUD & alias routes
app.use("/api/user", userRouter);
app.use("/api/product", productRouter);
app.use("/api/trans", transRouter);
app.use("/api/alias", aliasRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
