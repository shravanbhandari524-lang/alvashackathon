"use client";

import { useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import AlertsList from "@/components/admin/AlertsList";
import ComplaintsList from "@/components/admin/ComplaintsList";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import DatePicker from "@/components/admin/DatePicker";
import MetricsPanel from "@/components/admin/MetricsPanel";
import ProductForm from "@/components/admin/ProductForm";
import ProductsTable from "@/components/admin/ProductsTable";
import RestockDialog from "@/components/admin/RestockDialog";
import ReturnsList from "@/components/admin/ReturnsList";
import SummaryCards from "@/components/admin/SummaryCards";
import { formatComplaintId, formatItemName } from "@/lib/formatId";
import { formatINR } from "@/lib/money";
import { useRole } from "@/lib/role-context";
import { useAdminDashboard } from "@/lib/useAdminDashboard";

export default function DashboardPage() {
  const { role, userId } = useRole();
  const {
    selectedDate,
    changeSummaryDate,
    overviewState,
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
  } = useAdminDashboard({ role, userId });

  const [activeTab, setActiveTab] = useState("overview");
  const [productModal, setProductModal] = useState(null); // null | { mode: "add" } | { mode: "edit", product }
  const [restockTarget, setRestockTarget] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [bannerNotice, setBannerNotice] = useState("");
  const [bannerError, setBannerError] = useState(null);

  function closeAllModals() {
    if (modalLoading) return;
    setProductModal(null);
    setRestockTarget(null);
    setConfirmState(null);
    setModalError(null);
  }

  async function handleProductFormSubmit(values) {
    if (!productModal || modalLoading) return;
    setModalError(null);
    setBannerError(null);

    if (productModal.mode === "add") {
      setModalLoading(true);
      try {
        const created = await addProduct(values);
        setProductModal(null);
        setBannerNotice(`Added product "${created.name}".`);
      } catch (err) {
        setModalError(err);
      } finally {
        setModalLoading(false);
      }
      return;
    }

    const original = productModal.product;
    const priceChanged = Number(values.unitPrice) !== Number(original.unitPrice);

    if (priceChanged) {
      setProductModal(null);
      setConfirmState({
        kind: "edit_price",
        title: "Confirm Price Change",
        message: `Change price of ${formatItemName(original.name)} from ${formatINR(
          original.unitPrice
        )} to ${formatINR(values.unitPrice)}. Existing orders are not affected.`,
        confirmLabel: "Update Price",
        variant: "default",
        payload: { id: original.id, patch: values },
      });
      return;
    }

    setModalLoading(true);
    try {
      const updated = await editProduct(original.id, values);
      setProductModal(null);
      setBannerNotice(`Updated "${formatItemName(updated.name)}".`);
    } catch (err) {
      setModalError(err);
    } finally {
      setModalLoading(false);
    }
  }

  function handleOpenRestock(item) {
    setModalError(null);
    setBannerError(null);
    const matchedProduct = productsState.items.find(
      (p) => p.id === (item.id || item.productId)
    );
    setRestockTarget(
      matchedProduct || {
        id: item.productId || item.id,
        name: item.name,
        stock: item.stock ?? 0,
      }
    );
  }

  function handleRestockContinue({ productId, productName, currentStock, quantity }) {
    setModalError(null);
    setRestockTarget(null);
    setConfirmState({
      kind: "restock",
      title: "Confirm Restock",
      message: `Restock ${formatItemName(productName)} by +${quantity} (stock ${currentStock} → ${
        currentStock + quantity
      }).`,
      confirmLabel: "Confirm Restock",
      variant: "default",
      payload: { productId, quantity, productName },
    });
  }

  function handleOpenSoftDelete(product) {
    setModalError(null);
    setBannerError(null);
    setConfirmState({
      kind: "soft_delete",
      title: "Confirm Soft Delete",
      message: `Soft delete "${formatItemName(product.name)}"? This is a soft delete that hides the item from active catalog and ordering; existing orders are not affected.`,
      confirmLabel: "Soft Delete",
      variant: "danger",
      payload: { product },
    });
  }

  async function handleConfirmExecute() {
    if (!confirmState || modalLoading) return;
    setModalLoading(true);
    setModalError(null);

    try {
      if (confirmState.kind === "edit_price") {
        const { id, patch } = confirmState.payload;
        const updated = await editProduct(id, patch);
        setBannerNotice(
          `Updated price of "${formatItemName(updated.name)}" to ${formatINR(updated.unitPrice)}.`
        );
      } else if (confirmState.kind === "restock") {
        const { productId, quantity, productName } = confirmState.payload;
        const updated = await restockItem({ productId, quantity });
        setBannerNotice(
          `Restocked "${formatItemName(productName)}" (+${quantity}). Current stock: ${updated.stock}.`
        );
      } else if (confirmState.kind === "soft_delete") {
        const { product } = confirmState.payload;
        await softDeleteProduct(product.id);
        setBannerNotice(`Soft deleted "${formatItemName(product.name)}".`);
      }
      setConfirmState(null);
    } catch (err) {
      setModalError(err);
    } finally {
      setModalLoading(false);
    }
  }

  if (role !== "admin") {
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
            Operations Dashboard
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            Admin only — inventory, low-stock alerts, complaints, and returns.
          </p>
        </div>

        <Empty
          title="Admin only"
          description="Sign in with an owner/admin account to manage stock, prices, alerts, complaints, and returns."
        />
      </div>
    );
  }

  const tabs = [
    {
      id: "overview",
      label: "Overview",
      count: null,
      badgeClass: "",
    },
    {
      id: "products",
      label: "Products",
      count: productsState.items.length,
      badgeClass: "bg-secondary-container text-on-secondary-container",
    },
    {
      id: "alerts",
      label: "Low-Stock Alerts",
      count: alertsState.items.length,
      badgeClass:
        alertsState.items.length > 0
          ? "bg-tertiary-fixed text-tertiary"
          : "bg-surface-container text-on-surface-variant",
    },
    {
      id: "complaints",
      label: "Complaints",
      count: complaintsState.items.length,
      badgeClass: "bg-surface-container text-on-surface-variant",
    },
    {
      id: "returns",
      label: "Returns",
      count: returnsState.items.length,
      badgeClass: "bg-surface-container text-on-surface-variant",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
            Operations Dashboard
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            Manual inventory, low-stock alerts, customer complaints, and returns
          </p>
        </div>
        <button
          type="button"
          onClick={() => reloadSection(activeTab)}
          className="inline-flex min-h-9 items-center justify-center self-start rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container-low sm:self-auto"
        >
          Refresh Tab
        </button>
      </div>

      {bannerNotice ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-secondary-container/60 px-4 py-2.5 text-sm text-on-secondary-container"
        >
          <span>{bannerNotice}</span>
          <button
            type="button"
            onClick={() => setBannerNotice("")}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {bannerError ? (
        <ErrorState
          error={bannerError}
          onRetry={() => setBannerError(null)}
        />
      ) : null}

      <div className="border-b border-outline-variant">
        <nav aria-label="Operations sections" className="-mb-px flex flex-wrap gap-5 sm:gap-6">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-10 items-center gap-2 whitespace-nowrap border-b-2 pb-3 text-sm font-medium transition-colors ${
                  active
                    ? "border-primary-container text-primary"
                    : "border-transparent text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== null ? (
                  <span
                    className={`rounded-lg px-2 py-0.5 text-xs font-medium tabular-nums ${tab.badgeClass}`}
                  >
                    {tab.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {activeTab === "overview" ? (
        <section aria-label="Overview" className="space-y-6">
          <DatePicker
            date={selectedDate || overviewState.summary?.date || ""}
            onChange={changeSummaryDate}
            onRefresh={() => reloadSection("overview")}
            disabled={overviewState.loading}
          />

          {overviewState.loading ? (
            <Loading label="Loading daily summary and copilot metrics..." />
          ) : (
            <>
              {overviewState.error ? (
                <ErrorState
                  error={overviewState.error}
                  onRetry={() => reloadSection("overview")}
                />
              ) : null}
              <SummaryCards summary={overviewState.summary} />
              <MetricsPanel metrics={overviewState.metrics} />
            </>
          )}
        </section>
      ) : null}

      {activeTab === "products" ? (
        <ProductsTable
          products={productsState.items}
          loading={productsState.loading}
          error={productsState.error}
          onRetry={() => reloadSection("products")}
          onAddClick={() => {
            setModalError(null);
            setProductModal({ mode: "add" });
          }}
          onEditClick={(product) => {
            setModalError(null);
            setProductModal({ mode: "edit", product });
          }}
          onRestockClick={handleOpenRestock}
          onDeleteClick={handleOpenSoftDelete}
        />
      ) : null}

      {activeTab === "alerts" ? (
        <AlertsList
          alerts={alertsState.items}
          loading={alertsState.loading}
          error={alertsState.error}
          onRetry={() => reloadSection("alerts")}
          onRestockClick={handleOpenRestock}
        />
      ) : null}

      {activeTab === "complaints" ? (
        <ComplaintsList
          complaints={complaintsState.items}
          loading={complaintsState.loading}
          error={complaintsState.error}
          onRetry={() => reloadSection("complaints")}
          onSendReply={async (complaintId, message) => {
            const updated = await sendComplaintReply(complaintId, message);
            setBannerNotice(`Sent reply to complaint ${formatComplaintId(updated.id)}.`);
          }}
        />
      ) : null}

      {activeTab === "returns" ? (
        <ReturnsList
          returns={returnsState.items}
          loading={returnsState.loading}
          error={returnsState.error}
          onRetry={() => reloadSection("returns")}
        />
      ) : null}

      {productModal ? (
        <ProductForm
          mode={productModal.mode}
          initialProduct={productModal.product || null}
          loading={modalLoading}
          error={modalError}
          onSubmit={handleProductFormSubmit}
          onCancel={closeAllModals}
        />
      ) : null}

      {restockTarget ? (
        <RestockDialog
          product={restockTarget}
          loading={modalLoading}
          error={modalError}
          onContinue={handleRestockContinue}
          onCancel={closeAllModals}
        />
      ) : null}

      {confirmState ? (
        <ConfirmDialog
          open
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          variant={confirmState.variant}
          loading={modalLoading}
          error={modalError}
          onConfirm={handleConfirmExecute}
          onCancel={closeAllModals}
        />
      ) : null}
    </div>
  );
}
