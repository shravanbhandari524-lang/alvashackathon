import { AppError } from "../middleware/error.middleware.js";
import { listRows } from "../admin/opsStore.js";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { isOrdersTableMissing, mapOrderRow } from "../orders/orderService.js";
import {
  getIstDateRange,
  getIstDayRange,
  toIstDateKey,
} from "../utils/istDate.js";

function roundMoney(n) {
  return Number(Number(n || 0).toFixed(2));
}

function isMissingColumn(error, col) {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    new RegExp(col, "i").test(error.message || "")
  );
}

/**
 * Load orders + unlinked legacy transactions created in [start, end],
 * plus returns/complaints/approvals in parallel for IST metrics.
 */
async function loadSalesAndOpsWindow({ start, end }) {
  const [ordersRes, txRes, productsRes, returnsList, complaintsList, approvalsList] =
    await Promise.all([
      runExternal(
        () =>
          supabase
            .from("orders")
            .select("*")
            .gte("created_at", start)
            .lte("created_at", end),
        { label: "supabase:analytics_orders" },
      ),
      runExternal(
        () =>
          supabase
            .from("transactions")
            .select("*, products(id, name, unit)")
            .gte("created_at", start)
            .lte("created_at", end),
        { label: "supabase:analytics_transactions" },
      ),
      runExternal(
        () =>
          supabase
            .from("products")
            .select("id, name, unit, current_stock, low_stock_threshold, is_deleted")
            .eq("is_deleted", false),
        { label: "supabase:analytics_products" },
      ),
      listRows("returns", { limit: 1000 }),
      listRows("complaints", { limit: 1000 }),
      listRows("approvals", { eq: { status: "pending" }, limit: 200 }),
    ]);

  let orders = [];
  if (ordersRes.error) {
    if (!isOrdersTableMissing(ordersRes.error)) {
      throw new AppError(502, "DB_ERROR", ordersRes.error.message);
    }
  } else {
    orders = (ordersRes.data || []).map(mapOrderRow);
  }

  let legacyTransactions = [];
  if (txRes.error) {
    if (!isMissingColumn(txRes.error, "order_id")) {
      throw new AppError(502, "DB_ERROR", txRes.error.message);
    }
  } else {
    legacyTransactions = (txRes.data || []).filter((t) => !t.order_id);
  }

  const inRange = (iso) => iso && iso >= start && iso <= end;
  const activeReturns = returnsList.filter((r) => !r.archived_at && inRange(r.created_at));
  const activeComplaints = complaintsList.filter(
    (c) => !c.archived_at && inRange(c.created_at),
  );

  return {
    orders,
    legacyTransactions,
    products: productsRes.data || [],
    returns: activeReturns,
    complaints: activeComplaints,
    pendingApprovals: approvalsList,
  };
}

export function aggregateSales({
  orders,
  legacyTransactions,
  returns,
  allDates = null,
}) {
  const paidOrRefundedOrders = orders.filter(
    (o) => o.paymentStatus === "paid" || o.paymentStatus === "refunded",
  );
  const paidLegacyTx = legacyTransactions.filter(
    (t) => t.payment_status === "paid" || t.status === "paid",
  );

  let grossRevenue = 0;
  let refunds = 0;
  let unitsSold = 0;
  let paidOrdersCount = paidOrRefundedOrders.length + paidLegacyTx.length;

  const productStats = new Map();
  const seriesByDate = new Map();
  if (Array.isArray(allDates)) {
    for (const d of allDates) {
      seriesByDate.set(d, { date: d, orders: 0, revenue: 0, unitsSold: 0 });
    }
  }

  const ensureProductStat = (productId, name) => {
    const key = productId || `name:${String(name || "unknown").toLowerCase()}`;
    if (!productStats.has(key)) {
      productStats.set(key, {
        productId: productId || null,
        name: name || "Unknown Item",
        units: 0,
        revenue: 0,
        unitsReturned: 0,
      });
    }
    return productStats.get(key);
  };

  const orderById = new Map(orders.map((o) => [o.id, o]));

  for (const order of paidOrRefundedOrders) {
    const total = Number(order.totalAmount || 0);
    grossRevenue += total;
    const isRefunded =
      order.paymentStatus === "refunded" ||
      order.status === "refunded" ||
      Number(order.refundAmount || 0) > 0;
    const refundAmt = isRefunded
      ? Number(order.refundAmount ?? total)
      : 0;
    refunds += refundAmt;

    const netOrderRev = total - refundAmt;
    let orderUnits = 0;
    for (const item of order.items || []) {
      const qty = Number(item.quantity || 0);
      const lineTotal = Number(item.lineTotal ?? qty * Number(item.unitPrice || 0));
      orderUnits += qty;
      unitsSold += qty;

      const stat = ensureProductStat(item.productId, item.name || item.productName);
      stat.units += qty;
      stat.revenue += lineTotal;
    }

    const dayKey = toIstDateKey(order.createdAt);
    if (dayKey) {
      if (!seriesByDate.has(dayKey)) {
        seriesByDate.set(dayKey, { date: dayKey, orders: 0, revenue: 0, unitsSold: 0 });
      }
      const bucket = seriesByDate.get(dayKey);
      bucket.orders += 1;
      bucket.revenue = roundMoney(bucket.revenue + netOrderRev);
      bucket.unitsSold += orderUnits;
    }
  }

  for (const tx of paidLegacyTx) {
    const qty = Number(tx.qty || 0);
    const rev = roundMoney(qty * Number(tx.rate || 0));
    grossRevenue += rev;
    unitsSold += qty;
    const stat = ensureProductStat(tx.product_id, tx.products?.name || "Item");
    stat.units += qty;
    stat.revenue += rev;

    const dayKey = toIstDateKey(tx.created_at);
    if (dayKey) {
      if (!seriesByDate.has(dayKey)) {
        seriesByDate.set(dayKey, { date: dayKey, orders: 0, revenue: 0, unitsSold: 0 });
      }
      const bucket = seriesByDate.get(dayKey);
      bucket.orders += 1;
      bucket.revenue = roundMoney(bucket.revenue + rev);
      bucket.unitsSold += qty;
    }
  }

  // Track returned units (derive quantity from return.quantity, then matched order item, else 1)
  let returnedUnits = 0;
  const orderIdsWithReturn = new Set();

  for (const ret of returns) {
    if (ret.status === "rejected") continue;
    orderIdsWithReturn.add(ret.order_id);

    const linkedOrder = orderById.get(ret.order_id);
    if (ret.kind === "cancellation" && !ret.item_name) {
      // Only attribute cancelled units to return metrics if order was paid/refunded
      if (
        linkedOrder &&
        (linkedOrder.paymentStatus === "paid" || linkedOrder.paymentStatus === "refunded")
      ) {
        for (const item of linkedOrder.items || []) {
          const qty = Number(item.quantity || 0);
          returnedUnits += qty;
          const stat = ensureProductStat(item.productId, item.name || item.productName);
          stat.unitsReturned += qty;
        }
      }
      continue;
    }

    const itemLower = String(ret.item_name || "").trim().toLowerCase();
    const matchedItem = (linkedOrder?.items || []).find((i) => {
      const n = String(i.productName || i.name || "").trim().toLowerCase();
      return n === itemLower || n.includes(itemLower) || itemLower.includes(n);
    });

    const retQty = Number(ret.quantity ?? matchedItem?.quantity ?? 1);
    const safeQty = Number.isFinite(retQty) && retQty > 0 ? retQty : 1;
    returnedUnits += safeQty;

    const stat = ensureProductStat(
      matchedItem?.productId || null,
      matchedItem?.name || matchedItem?.productName || ret.item_name || "Returned Item",
    );
    stat.unitsReturned += safeQty;
  }

  grossRevenue = roundMoney(grossRevenue);
  refunds = roundMoney(refunds);
  const netRevenue = roundMoney(grossRevenue - refunds);
  const averageOrderValue =
    paidOrdersCount > 0 ? roundMoney(grossRevenue / paidOrdersCount) : 0;
  const returnRate =
    unitsSold > 0 ? Number((returnedUnits / unitsSold).toFixed(4)) : 0;

  let paidOrdersWithReturn = 0;
  for (const order of paidOrRefundedOrders) {
    if (orderIdsWithReturn.has(order.id)) paidOrdersWithReturn++;
  }
  const ordersWithReturnRate =
    paidOrdersCount > 0
      ? Number((paidOrdersWithReturn / paidOrdersCount).toFixed(4))
      : 0;

  const topProducts = [...productStats.values()]
    .filter((p) => p.units > 0 || p.revenue > 0)
    .map((p) => ({
      productId: p.productId,
      name: p.name,
      units: p.units,
      revenue: roundMoney(p.revenue),
    }))
    .sort((a, b) => b.revenue - a.revenue || b.units - a.units)
    .slice(0, 5);

  const mostReturnedProducts = [...productStats.values()]
    .filter((p) => p.unitsReturned > 0)
    .map((p) => ({
      productId: p.productId,
      name: p.name,
      unitsReturned: p.unitsReturned,
      unitsSold: p.units,
      returnRate:
        p.units > 0 ? Number((p.unitsReturned / p.units).toFixed(4)) : 0,
    }))
    .sort((a, b) => b.unitsReturned - a.unitsReturned || b.returnRate - a.returnRate)
    .slice(0, 5);

  const series = [...seriesByDate.values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  return {
    ordersCount: paidOrdersCount,
    grossRevenue,
    refunds,
    netRevenue,
    unitsSold,
    returnedUnits,
    averageOrderValue,
    returnRate,
    ordersWithReturnRate,
    topProducts,
    mostReturnedProducts,
    series,
  };
}

/**
 * Compute extended daily summary for a single IST date, keeping all legacy fields.
 */
export async function computeDailySummary({ date } = {}) {
  const { date: istDate, start, end } = getIstDayRange(date);
  const windowData = await loadSalesAndOpsWindow({ start, end });

  const sales = aggregateSales({
    orders: windowData.orders,
    legacyTransactions: windowData.legacyTransactions,
    returns: windowData.returns,
  });

  const pendingPayments = windowData.orders.filter(
    (o) => o.paymentStatus !== "paid" && o.paymentStatus !== "refunded" && o.status !== "cancelled" && o.status !== "expired",
  );

  const allLowStock = windowData.products
    .filter((p) => Number(p.current_stock ?? 0) <= Number(p.low_stock_threshold ?? 10))
    .map((p) => ({
      id: p.id,
      productId: p.id,
      name: p.name,
      stock: Number(p.current_stock ?? 0),
      threshold: Number(p.low_stock_threshold ?? 10),
    }));

  return {
    date: istDate,
    orders: windowData.orders.length,
    ordersCount: windowData.orders.length,
    paidOrdersCount: sales.ordersCount,
    pendingPayments: pendingPayments.length,
    pendingPaymentsCount: pendingPayments.length,
    revenue: sales.netRevenue,
    grossRevenue: sales.grossRevenue,
    refunds: sales.refunds,
    netRevenue: sales.netRevenue,
    unitsSold: sales.unitsSold,
    averageOrderValue: sales.averageOrderValue,
    returnRate: sales.returnRate,
    topProducts: sales.topProducts,
    currency: "INR",
    complaints: windowData.complaints.length,
    complaintsCount: windowData.complaints.length,
    returns: windowData.returns.length,
    returnsCount: windowData.returns.length,
    pendingApprovalsCount: windowData.pendingApprovals.length,
    lowStock: allLowStock.length,
    lowStockCount: allLowStock.length,
    lowStockItems: allLowStock.slice(0, 25),
  };
}

/**
 * Compute sales analytics for an IST date range [from, to] (default last 7 days).
 */
export async function getAdminAnalytics({ from, to, groupBy = "day" } = {}) {
  if (groupBy !== "day") {
    throw new AppError(400, "VALIDATION_ERROR", "Only groupBy=day is currently supported");
  }
  const range = getIstDateRange(from, to, { defaultDays: 7, maxDays: 366 });
  const windowData = await loadSalesAndOpsWindow({
    start: range.start,
    end: range.end,
  });

  const sales = aggregateSales({
    orders: windowData.orders,
    legacyTransactions: windowData.legacyTransactions,
    returns: windowData.returns,
    allDates: range.dates,
  });

  return {
    range: {
      from: range.from,
      to: range.to,
      days: range.days,
      groupBy: "day",
      timezone: "Asia/Kolkata",
    },
    orders: sales.ordersCount,
    grossRevenue: sales.grossRevenue,
    refunds: sales.refunds,
    netRevenue: sales.netRevenue,
    unitsSold: sales.unitsSold,
    averageOrderValue: sales.averageOrderValue,
    returnRate: sales.returnRate,
    ordersWithReturnRate: sales.ordersWithReturnRate,
    topProducts: sales.topProducts,
    mostReturnedProducts: sales.mostReturnedProducts,
    series: sales.series,
    currency: "INR",
  };
}
