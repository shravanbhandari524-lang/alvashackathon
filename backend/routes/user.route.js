import express from "express";
import {
  getUser,
  create,
  update,
  delet,
} from "../controllers/user.controller.js";
const userRouter = express.Router();
userRouter.get("/:id", getUser);
userRouter.post("/:id", create);
userRouter.put("/:id", update);
userRouter.delete("/:id", delet);
export default userRouter;
