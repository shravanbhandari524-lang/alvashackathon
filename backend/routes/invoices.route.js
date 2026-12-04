import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/role.middleware.js";
import { getInvoicePdf } from "../invoices/invoiceService.js";

const invoicesRouter = Router();

invoicesRouter.get(
  "/:orderId",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const orderId = z
        .string()
        .uuid("orderId must be a valid UUID")
        .parse(req.params.orderId);
      const { buffer, filename } = await getInvoicePdf(orderId, req.auth);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(buffer);
    } catch (err) {
      return next(err);
    }
  },
);

export default invoicesRouter;
