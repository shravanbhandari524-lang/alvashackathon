"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAdminAudit, subscribeAdminEvents } from "@/lib/api";

const MAX_AUDIT_EVENTS = 200;
const RECONNECT_BACKOFF_MS = [1000, 2000, 4000];
const POLL_INTERVAL_MS = 10000;

function getEventKey(event) {
  if (event?.id) return String(event.id);
  return `${event?.timestamp || ""}|${event?.actor || ""}|${event?.action || ""}|${
    event?.inputSummary || ""
  }`;
}

function mergeDedupedEvents(incoming, existing, cap = MAX_AUDIT_EVENTS) {
  const seen = new Set();
  const merged = [];

  for (const item of [...incoming, ...existing]) {
    const key = getEventKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= cap) break;
  }
  return merged;
}

export function useLiveAudit({ role, userId, limit = 50 }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(role === "admin");
  const [error, setError] = useState(null);
  const [streamError, setStreamError] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState(
    role === "admin" ? "connecting" : "offline"
  );
  const [isPollingFallback, setIsPollingFallback] = useState(false);
  const [reconnectTick, setReconnectTick] = useState(0);

  const retryCountRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const pollTimerRef = useRef(null);
  const unsubscribeRef = useRef(null);

  const clearTimersAndStream = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    const data = await getAdminAudit(limit);
    const list = Array.isArray(data) ? data : [];
    setEvents((prev) => mergeDedupedEvents(list, prev));
    return list;
  }, [limit]);

  const reload = useCallback(async () => {
    if (role !== "admin") return;
    setLoading(true);
    setError(null);
    try {
      const data = await getAdminAudit(limit);
      const list = Array.isArray(data) ? data : [];
      setEvents(list.slice(0, MAX_AUDIT_EVENTS));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [limit, role]);

  const reconnectStream = useCallback(() => {
    clearTimersAndStream();
    retryCountRef.current = 0;
    setStreamError(null);
    setIsPollingFallback(false);
    setConnectionStatus("connecting");
    setReconnectTick((n) => n + 1);
  }, [clearTimersAndStream]);

  useEffect(() => {
    if (role !== "admin") {
      clearTimersAndStream();
      return undefined;
    }

    let cancelled = false;

    // Initial history fetch
    getAdminAudit(limit)
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : [];
        setEvents((prev) => mergeDedupedEvents(list, prev));
        setLoading(false);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        setError(err);
      });

    function startPollingFallback() {
      if (cancelled || pollTimerRef.current) return;
      setIsPollingFallback(true);
      setConnectionStatus("offline");
      pollTimerRef.current = setInterval(() => {
        if (cancelled) return;
        fetchHistory().catch(() => {
          // Keep polling quietly on transient poll error.
        });
      }, POLL_INTERVAL_MS);
    }

    function connectStream() {
      if (cancelled) return;
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }

      setConnectionStatus(
        retryCountRef.current > 0 ? "reconnecting" : "connecting"
      );

      unsubscribeRef.current = subscribeAdminEvents({
        onOpen: () => {
          if (cancelled) return;
          retryCountRef.current = 0;
          setStreamError(null);
          setIsPollingFallback(false);
          setConnectionStatus("live");
        },
        onEvent: (event) => {
          if (cancelled || !event) return;
          setEvents((prev) => mergeDedupedEvents([event], prev));
        },
        onError: (err) => {
          if (cancelled) return;
          if (unsubscribeRef.current) {
            unsubscribeRef.current();
            unsubscribeRef.current = null;
          }
          setStreamError(err);

          const attempt = retryCountRef.current;
          if (attempt < RECONNECT_BACKOFF_MS.length) {
            const delayMs = RECONNECT_BACKOFF_MS[attempt];
            retryCountRef.current = attempt + 1;
            setConnectionStatus("reconnecting");
            reconnectTimerRef.current = setTimeout(() => {
              connectStream();
            }, delayMs);
          } else {
            startPollingFallback();
          }
        },
      });
    }

    connectStream();

    return () => {
      cancelled = true;
      clearTimersAndStream();
    };
  }, [clearTimersAndStream, fetchHistory, limit, reconnectTick, role, userId]);

  const effectiveStatus = role === "admin" ? connectionStatus : "offline";

  return {
    events,
    loading,
    error,
    streamError,
    connectionStatus: effectiveStatus,
    isPollingFallback: role === "admin" ? isPollingFallback : false,
    reload,
    reconnectStream,
  };
}
