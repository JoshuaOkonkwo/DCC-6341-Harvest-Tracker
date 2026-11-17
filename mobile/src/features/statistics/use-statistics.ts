import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { errorMessage } from "@/lib/api";

// Data is tagged with its request key. Old filters can never label a newly selected dataset.
export function useStatisticsResource<T>(
  key: string,
  request: (signal: AbortSignal) => Promise<T>,
  enabled = true,
) {
  const [result, setResult] = useState<{
    key: string;
    data: T | null;
    error: string | null;
    loading: boolean;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  useFocusEffect(
    useCallback(() => {
      void revision;
      if (!enabled) return;
      const controller = new AbortController();
      setResult((current) => ({
        key,
        data: current?.key === key ? current.data : null,
        error: null,
        loading: true,
      }));
      void request(controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setResult({ key, data, error: null, loading: false });
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setResult((current) => ({
              key,
              data: current?.key === key ? current.data : null,
              error: errorMessage(error),
              loading: false,
            }));
        });
      return () => controller.abort();
    }, [key, request, enabled, revision]),
  );
  const refresh = () => setRevision((value) => value + 1);
  return result?.key === key
    ? { ...result, refresh }
    : { data: null, error: null, loading: enabled, refresh };
}
