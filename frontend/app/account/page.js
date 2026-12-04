"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import ErrorState from "@/components/ErrorState";
import { getPushPublicKey, subscribePush, unsubscribePush } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { useAuth } from "@/lib/role-context";

const emptySubscribe = () => () => {};
function getClientPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function AccountPage() {
  const { user, role, updatePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [successNotice, setSuccessNotice] = useState("");

  const pushSupported = useSyncExternalStore(
    emptySubscribe,
    getClientPushSupported,
    () => false,
  );
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState("");
  const [pushError, setPushError] = useState(null);

  useEffect(() => {
    if (!pushSupported) return undefined;
    let active = true;
    navigator.serviceWorker
      .getRegistration("/sw.js")
      .then((reg) => (reg ? reg.pushManager.getSubscription() : null))
      .then((sub) => {
        if (active) setPushEnabled(Boolean(sub));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pushSupported]);

  async function handleTogglePush() {
    if (!pushSupported || pushBusy) return;
    setPushBusy(true);
    setPushError(null);
    setPushMessage("");

    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      if (pushEnabled) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await unsubscribePush(sub.endpoint);
          await sub.unsubscribe();
        }
        setPushEnabled(false);
        setPushMessage("Push notifications disabled on this device.");
      } else {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          throw new ApiError(
            "PUSH_PERMISSION_DENIED",
            "Browser notification permission was denied.",
            403,
          );
        }
        const keyInfo = await getPushPublicKey();
        if (!keyInfo?.configured || !keyInfo?.publicKey) {
          throw new ApiError(
            "VAPID_NOT_CONFIGURED",
            "Server VAPID keys are not configured yet; in-app notifications remain active.",
            503,
          );
        }
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyInfo.publicKey),
        });
        const json = sub.toJSON();
        await subscribePush({
          endpoint: json.endpoint,
          keys: json.keys,
        });
        setPushEnabled(true);
        setPushMessage("Push notifications enabled on this browser.");
      }
    } catch (err) {
      setPushError(err);
    } finally {
      setPushBusy(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccessNotice("");

    if (newPassword.length < 6) {
      setError(
        new ApiError(
          "VALIDATION_ERROR",
          "New password must be at least 6 characters long.",
          400
        )
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(
        new ApiError(
          "PASSWORD_MISMATCH",
          "New password and confirmation do not match.",
          400
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await updatePassword({
        currentPassword: user?.hasPassword ? currentPassword : "",
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccessNotice(res?.message || "Password updated successfully.");
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Account &amp; Password
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your profile details and update your login password.
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">Profile</h2>
        <dl className="mt-3 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">Name</dt>
            <dd className="font-medium text-slate-900">{user?.name || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Business Name</dt>
            <dd className="font-medium text-slate-900">
              {user?.businessName || "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Email</dt>
            <dd className="font-medium text-slate-900">{user?.email || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Role</dt>
            <dd className="font-medium uppercase text-slate-900">
              {role || "customer"}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          {user?.hasPassword ? "Update Password" : "Set Account Password"}
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          {user?.hasPassword
            ? "Enter your current password followed by a new password (minimum 6 characters)."
            : "Your account was created via Google Sign-In. Set a password if you also want email/password login."}
        </p>

        {successNotice ? (
          <div
            role="status"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
          >
            {successNotice}
          </div>
        ) : null}

        {error ? (
          <div className="mt-4">
            <ErrorState error={error} />
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {user?.hasPassword ? (
            <div>
              <label
                htmlFor="current-password"
                className="block text-xs font-medium text-slate-700"
              >
                Current Password
              </label>
              <input
                id="current-password"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
              />
            </div>
          ) : null}

          <div>
            <label
              htmlFor="new-password"
              className="block text-xs font-medium text-slate-700"
            >
              New Password
            </label>
            <input
              id="new-password"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="block text-xs font-medium text-slate-700"
            >
              Confirm New Password
            </label>
            <input
              id="confirm-password"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Updating..." : "Update Password"}
          </button>
        </form>
      </section>

      {pushSupported ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Push Notifications
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Receive instant browser alerts for orders, refunds, approvals, and low stock.
              </p>
            </div>
            <button
              type="button"
              disabled={pushBusy}
              onClick={handleTogglePush}
              className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                pushEnabled
                  ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                  : "bg-teal-700 text-white hover:bg-teal-800"
              }`}
            >
              {pushBusy
                ? "Updating..."
                : pushEnabled
                ? "Disable push notifications"
                : "Enable push notifications"}
            </button>
          </div>
          {pushMessage ? (
            <p className="mt-3 text-xs font-medium text-emerald-700">{pushMessage}</p>
          ) : null}
          {pushError ? (
            <div className="mt-3">
              <ErrorState error={pushError} />
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
