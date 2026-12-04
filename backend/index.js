import express from "express";
import userRouter from "./routes/user.route.js";
import productRouter from "./routes/product.route.js";
import transRouter from "./routes/transaction.route.js";
import aliasRouter from "./routes/aliase.route.js";
const app = express();
app.use(express.json());
app.use("/api/user", userRouter);
app.use("/api/product", productRouter);
app.use("/api/trans", transRouter);
app.use("/api/alias", aliasRouter);
app.listen(8080, () => {
  console.log("server started");
});
