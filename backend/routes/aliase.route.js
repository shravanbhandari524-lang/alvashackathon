import { Router } from "express";
import {
  listAliases,
  getAlias,
  createAlias,
  updateAlias,
  deleteAlias,
} from "../controllers/aliase.controller.js";

const router = Router();

router.get("/", listAliases);
router.post("/", createAlias);
router.get("/:id", getAlias);
router.patch("/:id", updateAlias);
router.delete("/:id", deleteAlias);

export default router;
