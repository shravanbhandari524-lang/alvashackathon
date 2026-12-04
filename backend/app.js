import express from "express";
import { corsMiddleware } from "./middleware/cors.middleware.js";
import { requestTimeout } from "./middleware/timeout.middleware.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import healthRouter from "./routes/health.route.js";
import contractProductsRouter from "./routes/contractProducts.route.js";
import ordersRouter from "./routes/orders.route.js";
import paymentsRouter from "./routes/payments.route.js";
import invoicesRouter from "./routes/invoices.route.js";
import chatRouter from "./routes/chat.route.js";
import adminRouter from "./routes/admin.route.js";
import userRouter from "./routes/user.route.js";
import productRouter from "./routes/product.route.js";
import transRouter from "./routes/transaction.route.js";
import aliasRouter from "./routes/aliase.route.js";

const app = express();

app.use(corsMiddleware);
app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  }),
);
app.use(requestTimeout());

// Contract routes (AGENTS.md section 7)
app.use("/api/health", healthRouter);
app.use("/api/products", contractProductsRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/invoices", invoicesRouter);
app.use("/api/chat", chatRouter);
app.use("/api/admin", adminRouter);

// Existing CRUD & alias routes
app.use("/api/user", userRouter);
app.use("/api/product", productRouter);
app.use("/api/trans", transRouter);
app.use("/api/alias", aliasRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
