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

export function useLiveAudit({ role, userId, limit = 50, from = "", to = "" }) {
  const identityKey = `${role}:${userId}`;
  const [historyState, setHistoryState] = useState({
    key: identityKey,
    loading: role === "admin",
    events: [],
    error: null,
  });
  const [streamError, setStreamError] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState(
    role === "admin" ? "connecting" : "offline"
  );
  const [isPollingFallback, setIsPollingFallback] = useState(false);
  const [reconnectTick, setReconnectTick] = useState(0);

  const isIdentityMatched = historyState.key === identityKey;
  const loading = role === "admin" ? !isIdentityMatched || historyState.loading : false;
  const events = role === "admin" && isIdentityMatched ? historyState.events : [];
  const error = role === "admin" && isIdentityMatched ? historyState.error : null;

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
    const data = await getAdminAudit(limit, { from, to });
    const list = Array.isArray(data) ? data : [];
    setHistoryState((prev) => ({
      key: identityKey,
      loading: false,
      events: mergeDedupedEvents(list, prev.key === identityKey ? prev.events : []),
      error: null,
    }));
    return list;
  }, [identityKey, limit, from, to]);

  const reload = useCallback(async () => {
    if (role !== "admin") return;
    setHistoryState((prev) => ({
      key: identityKey,
      loading: true,
      events: prev.key === identityKey ? prev.events : [],
      error: null,
    }));
    try {
      const data = await getAdminAudit(limit, { from, to });
      const list = Array.isArray(data) ? data : [];
      setHistoryState({
        key: identityKey,
        loading: false,
        events: list.slice(0, MAX_AUDIT_EVENTS),
        error: null,
      });
    } catch (err) {
      setHistoryState({
        key: identityKey,
        loading: false,
        events: [],
        error: err,
      });
    }
  }, [identityKey, limit, role, from, to]);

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
    getAdminAudit(limit, { from, to })
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : [];
        setHistoryState({
          key: identityKey,
          loading: false,
          events: list.slice(0, MAX_AUDIT_EVENTS),
          error: null,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setHistoryState({
          key: identityKey,
          loading: false,
          events: [],
          error: err,
        });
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
          setHistoryState((prev) => ({
            key: identityKey,
            loading: false,
            events: mergeDedupedEvents(
              [event],
              prev.key === identityKey ? prev.events : []
            ),
            error: prev.key === identityKey ? prev.error : null,
          }));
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
  }, [clearTimersAndStream, fetchHistory, from, identityKey, limit, reconnectTick, role, to, userId]);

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
