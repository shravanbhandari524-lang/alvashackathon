import express from "express";
import {
  getProduct,
  create,
  update,
  delet,
} from "../controllers/product.controller.js";
const userRouter = express.Router();
userRouter.get("/:id", getProduct);
userRouter.post("/:id", create);
userRouter.put("/:id", update);
userRouter.delete("/:id", delet);
export default userRouter;
