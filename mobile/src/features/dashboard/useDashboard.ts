import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

import { getDashboard } from "./api";
import { millisecondsUntilMidnight } from "./midnight";
import type { DashboardSummary } from "./types";

export function useDashboard() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const controllerRef = useRef<AbortController | null>(null);

  // "pull" shows the pull-to-refresh spinner. "quiet" reloads without it, for returning to the app
  // and for midnight, so the spinner doesn't drop in when nobody pulled.
  const load = useCallback(async (kind: "first" | "quiet" | "pull" = "first") => {
    controllerRef.current?.abort();

    const controller = new AbortController();
    controllerRef.current = controller;

    setNow(new Date());
    setError(null);
    setLoading(kind === "first");
    setRefreshing(kind === "pull");

    try {
      const result = await getDashboard(controller.signal);

      if (!controller.signal.aborted) {
        setData(result);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Unable to load your dashboard.");
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();

      let timer: ReturnType<typeof setTimeout> | undefined;
      let active = AppState.currentState !== "background" && AppState.currentState !== "inactive";
      function scheduleMidnight() {
        clearTimeout(timer);
        if (!active) return;
        timer = setTimeout(() => {
          void load("quiet");
          scheduleMidnight();
        }, millisecondsUntilMidnight());
      }
      scheduleMidnight();
      const subscription = AppState.addEventListener("change", (state) => {
        active = state === "active";
        if (active) void load("quiet");
        scheduleMidnight();
      });

      return () => {
        controllerRef.current?.abort();
        subscription.remove();
        clearTimeout(timer);
      };
    }, [load]),
  );

  const refresh = useCallback(() => {
    void load("pull");
  }, [load]);

  return {
    data,
    error,
    loading,
    refreshing,
    now,
    refresh,
  };
}
