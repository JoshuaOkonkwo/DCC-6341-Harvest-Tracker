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

  const load = useCallback(async (refresh = false) => {
    controllerRef.current?.abort();

    const controller = new AbortController();
    controllerRef.current = controller;

    setNow(new Date());
    setError(null);
    setLoading(!refresh);
    setRefreshing(refresh);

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
          void load(true);
          scheduleMidnight();
        }, millisecondsUntilMidnight());
      }
      scheduleMidnight();
      const subscription = AppState.addEventListener("change", (state) => {
        active = state === "active";
        if (active) void load(true);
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
    void load(true);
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
