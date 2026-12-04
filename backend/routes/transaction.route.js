import express from "express";
import {
  getTrans,
  create,
  update,
  delet,
} from "../controllers/trans.controller.js";
const transRouter = express.Router();
transRouter.post("/", create);

transRouter.get("/:id", getTrans);
transRouter.put("/:id", update);
transRouter.delete("/:id", delet);
export default transRouter;
