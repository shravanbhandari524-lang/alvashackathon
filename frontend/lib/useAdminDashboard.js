"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { computePresetRange } from "@/components/DateRangeFilter";
import {
  bulkAdminProducts,
  createAdminProduct,
  deleteAdminProduct,
  generateAdminSummary,
  getAdminAlerts,
  getAdminAnalytics,
  getAdminComplaints,
  getAdminMetrics,
  getAdminOrders,
  getAdminProducts,
  getAdminReturns,
  getAdminSummary,
  replyToComplaint,
  restoreAdminProduct,
  restockProduct,
  subscribeAdminEvents,
  updateAdminOrderStatus,
  updateAdminProduct,
} from "@/lib/api";

export function getTodayIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const INITIAL_SECTION = { loading: true, items: [], error: null };
const INITIAL_OVERVIEW = {
  loading: true,
  summary: null,
  metrics: null,
  analytics: null,
  error: null,
};

export function useAdminDashboard({ role, userId }) {
  const [selectedDate, setSelectedDate] = useState("");
  const [dateRange, setDateRange] = useState(() => computePresetRange("last7"));
  const [overviewState, setOverviewState] = useState(INITIAL_OVERVIEW);
  const [productsState, setProductsState] = useState(INITIAL_SECTION);
  const [deletedProductsState, setDeletedProductsState] = useState(INITIAL_SECTION);
  const [ordersState, setOrdersState] = useState(INITIAL_SECTION);
  const [alertsState, setAlertsState] = useState(INITIAL_SECTION);
  const [complaintsState, setComplaintsState] = useState(INITIAL_SECTION);
  const [returnsState, setReturnsState] = useState(INITIAL_SECTION);
  const [ticks, setTicks] = useState({
    overview: 0,
    orders: 0,
    products: 0,
    deletedProducts: 0,
    alerts: 0,
    complaints: 0,
    returns: 0,
  });
  const liveTimerRef = useRef(null);

  const triggerSilentReloadAll = useCallback(() => {
    setTicks((prev) => ({
      overview: prev.overview + 1,
      orders: prev.orders + 1,
      products: prev.products + 1,
      deletedProducts: prev.deletedProducts + 1,
      alerts: prev.alerts + 1,
      complaints: prev.complaints + 1,
      returns: prev.returns + 1,
    }));
  }, []);

  const scheduleSilentReloadAll = useCallback(() => {
    if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
    liveTimerRef.current = setTimeout(() => {
      triggerSilentReloadAll();
    }, 450);
  }, [triggerSilentReloadAll]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let sseOpenedOnce = false;
    let lastFocusRefreshAt = 0;

    const unsubscribe = subscribeAdminEvents({
      onOpen: () => {
        if (sseOpenedOnce) scheduleSilentReloadAll();
        sseOpenedOnce = true;
      },
      onDbChange: () => scheduleSilentReloadAll(),
      onNotification: () => scheduleSilentReloadAll(),
      onEvent: (ev) => {
        if (
          ev?.action &&
          /^(order|payment|complaint|return|approval|product|restock|tool:|admin:|auth:signup|alert:|daily_summary:|invoice:|db:)/.test(
            String(ev.action),
          )
        ) {
          scheduleSilentReloadAll();
        }
      },
    });

    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      scheduleSilentReloadAll();
    }, 10_000);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastFocusRefreshAt < 3000) return;
      lastFocusRefreshAt = now;
      scheduleSilentReloadAll();
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleVisibilityOrFocus);
    }

    return () => {
      unsubscribe();
      clearInterval(pollTimer);
      if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleVisibilityOrFocus);
      }
    };
  }, [role, scheduleSilentReloadAll]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    const queryDate = selectedDate || getTodayIST();
    Promise.allSettled([
      getAdminSummary(queryDate),
      getAdminMetrics(),
      getAdminAnalytics({ from: dateRange.from, to: dateRange.to, groupBy: "day" }),
    ]).then(([summaryRes, metricsRes, analyticsRes]) => {
      if (!active) return;
      const summary =
        summaryRes.status === "fulfilled" ? summaryRes.value || null : null;
      const metrics =
        metricsRes.status === "fulfilled" ? metricsRes.value || null : null;
      const analytics =
        analyticsRes.status === "fulfilled" ? analyticsRes.value || null : null;
      const error =
        summaryRes.status === "rejected"
          ? summaryRes.reason
          : metricsRes.status === "rejected"
          ? metricsRes.reason
          : analyticsRes.status === "rejected"
          ? analyticsRes.reason
          : null;
      setOverviewState({
        loading: false,
        summary,
        metrics,
        analytics,
        error,
      });
    });
    return () => {
      active = false;
    };
  }, [role, userId, selectedDate, dateRange.from, dateRange.to, ticks.overview]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    getAdminProducts({ deleted: false })
      .then((data) => {
        if (!active) return;
        setProductsState({
          loading: false,
          items: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setProductsState({ loading: false, items: [], error: err });
      });
    return () => {
      active = false;
    };
  }, [role, userId, ticks.products]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    getAdminProducts({ deleted: true })
      .then((data) => {
        if (!active) return;
        setDeletedProductsState({
          loading: false,
          items: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setDeletedProductsState({ loading: false, items: [], error: err });
      });
    return () => {
      active = false;
    };
  }, [role, userId, ticks.deletedProducts]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    getAdminAlerts()
      .then((data) => {
        if (!active) return;
        setAlertsState({
          loading: false,
          items: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setAlertsState({ loading: false, items: [], error: err });
      });
    return () => {
      active = false;
    };
  }, [role, userId, ticks.alerts]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    getAdminOrders({ from: dateRange.from, to: dateRange.to })
      .then((data) => {
        if (!active) return;
        setOrdersState({
          loading: false,
          items: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setOrdersState({ loading: false, items: [], error: err });
      });
    return () => {
      active = false;
    };
  }, [role, userId, dateRange.from, dateRange.to, ticks.orders]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    getAdminComplaints({ from: dateRange.from, to: dateRange.to })
      .then((data) => {
        if (!active) return;
        setComplaintsState({
          loading: false,
          items: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setComplaintsState({ loading: false, items: [], error: err });
      });
    return () => {
      active = false;
    };
  }, [role, userId, dateRange.from, dateRange.to, ticks.complaints]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    getAdminReturns({ from: dateRange.from, to: dateRange.to })
      .then((data) => {
        if (!active) return;
        setReturnsState({
          loading: false,
          items: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setReturnsState({ loading: false, items: [], error: err });
      });
    return () => {
      active = false;
    };
  }, [role, userId, dateRange.from, dateRange.to, ticks.returns]);

  const changeSummaryDate = useCallback((nextDate) => {
    setOverviewState((prev) => ({ ...prev, loading: true, error: null }));
    setSelectedDate(nextDate || getTodayIST());
  }, []);

  const changeDateRange = useCallback((nextRange) => {
    setDateRange({
      from: nextRange?.from || "",
      to: nextRange?.to || "",
    });
  }, []);

  const reloadSection = useCallback((section) => {
    if (section === "overview") {
      setOverviewState((prev) => ({ ...prev, loading: true, error: null }));
      setTicks((prev) => ({ ...prev, overview: prev.overview + 1 }));
      return;
    }
    const setters = {
      orders: setOrdersState,
      products: setProductsState,
      deletedProducts: setDeletedProductsState,
      alerts: setAlertsState,
      complaints: setComplaintsState,
      returns: setReturnsState,
    };
    const setter = setters[section];
    if (setter) {
      setter((prev) => ({ ...prev, loading: true, error: null }));
    }
    setTicks((prev) => ({ ...prev, [section]: prev[section] + 1 }));
  }, []);

  const refreshInventoryAndAlerts = useCallback(async () => {
    const [products, deletedProducts, alerts] = await Promise.all([
      getAdminProducts({ deleted: false }),
      getAdminProducts({ deleted: true }),
      getAdminAlerts(),
    ]);
    setProductsState({
      loading: false,
      items: Array.isArray(products) ? products : [],
      error: null,
    });
    setDeletedProductsState({
      loading: false,
      items: Array.isArray(deletedProducts) ? deletedProducts : [],
      error: null,
    });
    setAlertsState({
      loading: false,
      items: Array.isArray(alerts) ? alerts : [],
      error: null,
    });
  }, []);

  const addProduct = useCallback(
    async (payload) => {
      const created = await createAdminProduct(payload);
      await refreshInventoryAndAlerts();
      return created;
    },
    [refreshInventoryAndAlerts],
  );

  const editProduct = useCallback(
    async (id, patch) => {
      const updated = await updateAdminProduct(id, patch);
      await refreshInventoryAndAlerts();
      return updated;
    },
    [refreshInventoryAndAlerts],
  );

  const softDeleteProduct = useCallback(
    async (id) => {
      const result = await deleteAdminProduct(id);
      await refreshInventoryAndAlerts();
      return result;
    },
    [refreshInventoryAndAlerts],
  );

  const restoreDeletedProduct = useCallback(
    async (id) => {
      const result = await restoreAdminProduct(id);
      await refreshInventoryAndAlerts();
      return result;
    },
    [refreshInventoryAndAlerts],
  );

  const runBulkProducts = useCallback(
    async ({ ids, action, value, confirmed = true }) => {
      const result = await bulkAdminProducts({ ids, action, value, confirmed });
      await refreshInventoryAndAlerts();
      return result;
    },
    [refreshInventoryAndAlerts],
  );

  const restockItem = useCallback(
    async ({ productId, quantity }) => {
      const updated = await restockProduct({ productId, quantity });
      await refreshInventoryAndAlerts();
      return updated;
    },
    [refreshInventoryAndAlerts],
  );

  const sendComplaintReply = useCallback(async (complaintId, message) => {
    const updated = await replyToComplaint(complaintId, { message });
    setComplaintsState((prev) => ({
      ...prev,
      items: prev.items.map((c) => (c.id === complaintId ? updated : c)),
    }));
    return updated;
  }, []);

  const generateSummaryNow = useCallback(async () => {
    const generated = await generateAdminSummary(selectedDate || getTodayIST());
    setOverviewState((prev) => ({ ...prev, summary: generated }));
    return generated;
  }, [selectedDate]);

  const setOrderFulfillmentStatus = useCallback(async (orderId, nextStatus, note = "") => {
    const updated = await updateAdminOrderStatus(orderId, { status: nextStatus, note });
    setOrdersState((prev) => ({
      ...prev,
      items: prev.items.map((o) => (o.id === orderId ? updated : o)),
    }));
    return updated;
  }, []);

  const simulateDeliveryFlow = useCallback(
    async (order) => {
      const stages = ["processing", "dispatched", "delivered"];
      const currentIdx = stages.indexOf(String(order.status || "").toLowerCase());
      const remaining = stages.slice(currentIdx + 1);
      let latest = order;
      for (let i = 0; i < remaining.length; i++) {
        const nextStatus = remaining[i];
        latest = await setOrderFulfillmentStatus(
          order.id,
          nextStatus,
          `Simulated ${nextStatus} step`,
        );
        if (i < remaining.length - 1) {
          await new Promise((r) => setTimeout(r, 850));
        }
      }
      return latest;
    },
    [setOrderFulfillmentStatus],
  );

  return {
    selectedDate,
    changeSummaryDate,
    dateRange,
    changeDateRange,
    overviewState,
    ordersState,
    productsState,
    deletedProductsState,
    alertsState,
    complaintsState,
    returnsState,
    reloadSection,
    addProduct,
    editProduct,
    softDeleteProduct,
    restoreDeletedProduct,
    runBulkProducts,
    restockItem,
    sendComplaintReply,
    generateSummaryNow,
    setOrderFulfillmentStatus,
    simulateDeliveryFlow,
  };
}
