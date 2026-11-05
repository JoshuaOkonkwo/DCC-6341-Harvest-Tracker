import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

import { getDashboard } from "./api";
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

      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") {
          void load(true);
        }
      });

      // Keeps the greeting and daily/weekly reporting period current
      // if Home stays open across midnight.
      const timer = setInterval(() => {
        void load(true);
      }, 60_000);

      return () => {
        controllerRef.current?.abort();
        subscription.remove();
        clearInterval(timer);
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
