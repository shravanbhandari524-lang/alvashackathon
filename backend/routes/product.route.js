import express from "express";
import {
  getProduct,
  create,
  update,
  delet,
} from "../controllers/product.controller.js";
const productRouter = express.Router();
productRouter.post("/", create);

productRouter.get("/:id", getProduct);
productRouter.put("/:id", update);
productRouter.delete("/:id", delet);
export default productRouter;
