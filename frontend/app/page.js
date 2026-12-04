"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import { getProducts } from "@/lib/api";
import { useRole } from "@/lib/role-context";

export default function HomePage() {
  const { role, currentUser } = useRole();
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    loading: true,
    products: [],
    error: null,
  });

  useEffect(() => {
    let active = true;
    getProducts(submittedQuery)
      .then((data) => {
        if (!active) return;
        setState({
          loading: false,
          products: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          loading: false,
          products: [],
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [submittedQuery, refreshTick, role, currentUser?.id]);

  function handleSearch(e) {
    e.preventDefault();
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setSubmittedQuery(query);
    setRefreshTick((n) => n + 1);
  }

  function handleRetry() {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setRefreshTick((n) => n + 1);
  }

  return (
    <div className="space-y-6">
      <section className="rounded border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-semibold text-slate-900">
          Operations Copilot Foundation
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Active role: <span className="font-medium text-slate-900">{role}</span>{" "}
          {currentUser ? `(${currentUser.name})` : ""}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {role === "customer" ? (
            <>
              <Link
                href="/chat"
                className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Open Customer Chat
              </Link>
              <Link
                href="/orders"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
              >
                View My Orders
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/dashboard"
                className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Open Admin Dashboard
              </Link>
              <Link
                href="/chat"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
              >
                Admin Chat
              </Link>
              <Link
                href="/approvals"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
              >
                Approvals
              </Link>
              <Link
                href="/audit"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
              >
                Audit Stream
              </Link>
            </>
          )}
        </div>
      </section>

      <section className="rounded border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Product Catalog Preview
            </h2>
            <p className="text-xs text-slate-500">
              Search via GET /api/products?q= (type &quot;error&quot; in mock mode to test ErrorState).
            </p>
          </div>
          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search rice, pencils, oil..."
              className="rounded border border-slate-300 px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              className="rounded border border-slate-300 bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-200"
            >
              Search
            </button>
          </form>
        </div>

        <div className="mt-4">
          {state.loading ? (
            <Loading label="Loading product catalog..." />
          ) : state.error ? (
            <ErrorState error={state.error} onRetry={handleRetry} />
          ) : state.products.length === 0 ? (
            <Empty
              title="No matching products"
              description="Try clearing the search query to see all wholesale items."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pr-4">Item</th>
                    <th className="py-2 pr-4">Unit Price</th>
                    <th className="py-2 pr-4">Stock</th>
                    <th className="py-2">Availability</th>
                  </tr>
                </thead>
                <tbody>
                  {state.products.map((item) => (
                    <tr key={item.id} className="border-b border-slate-100">
                      <td className="py-2 pr-4 font-medium text-slate-800">{item.name}</td>
                      <td className="py-2 pr-4">INR {item.unitPrice}</td>
                      <td className="py-2 pr-4">{item.stock}</td>
                      <td className="py-2">
                        {item.inStock ? (
                          <span className="text-emerald-700">In Stock</span>
                        ) : (
                          <span className="text-red-700">Out of Stock</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
