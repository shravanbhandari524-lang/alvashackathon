import { Router } from "express";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { getLangSmithConfig } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";

const healthRouter = Router();

healthRouter.get("/", async (_req, res, next) => {
  try {
    const { error } = await runExternal(
      () => supabase.from("users").select("id").limit(1),
      { label: "supabase:health", retries: 0 },
    );
    if (error) {
      return next(
        new AppError(
          503,
          "SUPABASE_UNAVAILABLE",
          `Database connectivity check failed: ${error.message}`,
        ),
      );
    }

    return res.json({
      status: "ok",
      supabase: "connected",
      langsmith: getLangSmithConfig(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return next(
      err instanceof AppError
        ? new AppError(503, "SUPABASE_UNAVAILABLE", err.message)
        : err,
    );
  }
});

export default healthRouter;
