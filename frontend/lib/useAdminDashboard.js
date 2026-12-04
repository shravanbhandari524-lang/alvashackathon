"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createAdminProduct,
  deleteAdminProduct,
  getAdminAlerts,
  getAdminComplaints,
  getAdminProducts,
  getAdminReturns,
  replyToComplaint,
  restockProduct,
  updateAdminProduct,
} from "@/lib/api";

const INITIAL_SECTION = { loading: true, items: [], error: null };

export function useAdminDashboard({ role, userId }) {
  const [productsState, setProductsState] = useState(INITIAL_SECTION);
  const [alertsState, setAlertsState] = useState(INITIAL_SECTION);
  const [complaintsState, setComplaintsState] = useState(INITIAL_SECTION);
  const [returnsState, setReturnsState] = useState(INITIAL_SECTION);
  const [ticks, setTicks] = useState({
    products: 0,
    alerts: 0,
    complaints: 0,
    returns: 0,
  });

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    getAdminProducts()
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
    getAdminComplaints()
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
  }, [role, userId, ticks.complaints]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let active = true;
    getAdminReturns()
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
  }, [role, userId, ticks.returns]);

  const reloadSection = useCallback((section) => {
    const setters = {
      products: setProductsState,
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
    const [products, alerts] = await Promise.all([
      getAdminProducts(),
      getAdminAlerts(),
    ]);
    setProductsState({
      loading: false,
      items: Array.isArray(products) ? products : [],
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
    [refreshInventoryAndAlerts]
  );

  const editProduct = useCallback(
    async (id, patch) => {
      const updated = await updateAdminProduct(id, patch);
      await refreshInventoryAndAlerts();
      return updated;
    },
    [refreshInventoryAndAlerts]
  );

  const softDeleteProduct = useCallback(
    async (id) => {
      const result = await deleteAdminProduct(id);
      await refreshInventoryAndAlerts();
      return result;
    },
    [refreshInventoryAndAlerts]
  );

  const restockItem = useCallback(
    async ({ productId, quantity }) => {
      const updated = await restockProduct({ productId, quantity });
      await refreshInventoryAndAlerts();
      return updated;
    },
    [refreshInventoryAndAlerts]
  );

  const sendComplaintReply = useCallback(async (complaintId, message) => {
    const updated = await replyToComplaint(complaintId, { message });
    setComplaintsState((prev) => ({
      ...prev,
      items: prev.items.map((c) => (c.id === complaintId ? updated : c)),
    }));
    return updated;
  }, []);

  return {
    productsState,
    alertsState,
    complaintsState,
    returnsState,
    reloadSection,
    addProduct,
    editProduct,
    softDeleteProduct,
    restockItem,
    sendComplaintReply,
  };
}
