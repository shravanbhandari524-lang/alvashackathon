import { Router } from "express";
import { requireAuth } from "../middleware/role.middleware.js";
import { searchProductsTool } from "../tools/products.tool.js";

const contractProductsRouter = Router();

contractProductsRouter.get(
  "/",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q : "";
      const products = await searchProductsTool.invokeOrThrow(
        { query: q },
        req.auth,
      );
      return res.json(products);
    } catch (err) {
      return next(err);
    }
  },
);

export default contractProductsRouter;
