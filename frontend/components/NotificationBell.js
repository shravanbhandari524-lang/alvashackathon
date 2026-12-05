"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeUserNotifications,
} from "@/lib/api";
import {
  installAudioUnlock,
  isNotificationSoundMuted,
  playNotificationChime,
  setNotificationSoundMuted,
} from "@/lib/sound";

function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NotificationBell({ role, userId }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundMuted, setSoundMuted] = useState(() => isNotificationSoundMuted());
  const [liveToast, setLiveToast] = useState(null);
  const containerRef = useRef(null);
  const seenIdsRef = useRef(new Set());
  const initializedRef = useRef(false);
  const toastTimerRef = useRef(null);

  const showLiveToast = useCallback((notif) => {
    if (!notif?.title && !notif?.body) return;
    setLiveToast(notif);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setLiveToast(null), 4500);
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await getNotifications({ limit: 200 });
      const rows = Array.isArray(data?.notifications) ? data.notifications : [];
      for (const n of rows) {
        if (n?.id) seenIdsRef.current.add(n.id);
      }
      initializedRef.current = true;
      setNotifications(rows);
      setUnreadCount(Number(data?.unreadCount || 0));
      setError(null);
    } catch (err) {
      setError(err?.message || "Failed to load notifications");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    installAudioUnlock();
    seenIdsRef.current = new Set();
    initializedRef.current = false;

    const refresh = () => {
      getNotifications({ limit: 200 })
        .then((data) => {
          if (!active) return;
          const rows = Array.isArray(data?.notifications) ? data.notifications : [];
          if (initializedRef.current) {
            const newUnread = rows.filter(
              (n) => n?.id && !n.readAt && !seenIdsRef.current.has(n.id),
            );
            if (newUnread.length > 0) {
              playNotificationChime();
              showLiveToast(newUnread[0]);
            }
          }
          for (const n of rows) {
            if (n?.id) seenIdsRef.current.add(n.id);
          }
          initializedRef.current = true;
          setNotifications(rows);
          setUnreadCount(Number(data?.unreadCount || 0));
          setError(null);
          setLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          setError(err?.message || "Failed to load notifications");
          setLoading(false);
        });
    };

    refresh();
    const timer = setInterval(refresh, 25_000);

    const unsubscribeSse = subscribeUserNotifications({
      onNotification: (notif) => {
        if (!active || !notif?.id) return;
        const isNew = !seenIdsRef.current.has(notif.id);
        seenIdsRef.current.add(notif.id);
        if (isNew && !notif.readAt) {
          playNotificationChime();
          showLiveToast(notif);
        }
        setNotifications((prev) => {
          if (prev.some((n) => n.id === notif.id)) return prev;
          return [notif, ...prev].slice(0, 200);
        });
        if (isNew) {
          setUnreadCount((c) => c + (notif.readAt ? 0 : 1));
        }
      },
    });

    return () => {
      active = false;
      clearInterval(timer);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      unsubscribeSse();
    };
  }, [role, userId, showLiveToast]);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  async function handleSelect(item) {
    setNotifications((prev) => prev.filter((n) => n.id !== item.id));
    if (!item.readAt) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      await markNotificationRead(item.id);
    } catch {
      // ignore sync error cleanly
    }
    setOpen(false);
    if (item.link) {
      router.push(item.link);
    }
  }

  async function handleDismissOne(item, e) {
    e?.stopPropagation();
    setNotifications((prev) => prev.filter((n) => n.id !== item.id));
    if (!item.readAt) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      await markNotificationRead(item.id);
    } catch {
      // ignore sync error cleanly
    }
  }

  async function handleMarkAllRead() {
    setNotifications([]);
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch {
      // ignore
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          className="h-5 w-5"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
          />
        </svg>
        {unreadCount > 0 ? (
          <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      {liveToast && !open ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-teal-700/30 bg-slate-900 px-4 py-3 text-white shadow-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const target = liveToast;
                setLiveToast(null);
                handleSelect(target);
              }}
              className="min-w-0 flex-1 text-left"
            >
              <p className="text-xs font-semibold text-teal-300">
                {liveToast.title || "New notification"}
              </p>
              {liveToast.body ? (
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-200">
                  {liveToast.body}
                </p>
              ) : null}
            </button>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setLiveToast(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}

      {open ? (
        <div
          role="dialog"
          aria-label="Notifications list"
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const nextMuted = !soundMuted;
                  setSoundMuted(nextMuted);
                  setNotificationSoundMuted(nextMuted);
                  if (!nextMuted) {
                    playNotificationChime({ force: true });
                  }
                }}
                title={soundMuted ? "Unmute notification chime" : "Mute notification chime"}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                {soundMuted ? "Muted" : "Sound On"}
              </button>
              {notifications.length > 0 ? (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  Mark all read
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {loading ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">
                Loading notifications...
              </p>
            ) : error ? (
              <div className="px-4 py-4 text-center text-xs text-red-700">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={loadNotifications}
                  className="mt-2 font-medium underline"
                >
                  Retry
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">
                No notifications yet.
              </p>
            ) : (
              notifications.map((item) => {
                const isUnread = !item.readAt;
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-1 pr-2 transition-colors hover:bg-slate-50 ${
                      isUnread ? "bg-teal-50/45" : "bg-white"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelect(item)}
                      className="min-w-0 flex-1 px-4 py-3 text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {item.title}
                        </span>
                        {isUnread ? (
                          <span
                            aria-label="Unread"
                            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-teal-600"
                          />
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                        {item.body}
                      </p>
                      <p className="mt-1 text-[11px] tabular-nums text-slate-400">
                        {formatTime(item.createdAt)} IST
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label={`Mark read and delete notification ${item.title || ""}`}
                      title="Mark read & delete"
                      onClick={(e) => handleDismissOne(item, e)}
                      className="mt-2.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      ✕
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
