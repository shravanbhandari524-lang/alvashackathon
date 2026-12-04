import express from "express";
import {
  getTrans,
  create,
  update,
  delet,
} from "../controllers/trans.controller.js";
const userRouter = express.Router();
userRouter.get("/:id", getTrans);
userRouter.post("/:id", create);
userRouter.put("/:id", update);
userRouter.delete("/:id", delet);
export default userRouter;
