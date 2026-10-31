import { useCallback, useEffect, useMemo, useState } from "react";

type Request = { load: unknown; version: number };
type Settled<T> = { request?: Request; data?: T; error?: Error };

// Loads something from the API and keeps it, with its loading and error state. `load` must be
// stable (wrap it in useCallback with what it depends on), because a new `load` loads again.
// reload() loads again and keeps the old data on screen until the new data arrives. An answer that
// comes back after a newer request was made is dropped.
export function useResource<T>(load: () => Promise<T>) {
  const [version, setVersion] = useState(0);
  const [settled, setSettled] = useState<Settled<T>>({});
  // A new object for every load, so "loading" is simply "the last answer isn't for this one".
  const request = useMemo<Request>(() => ({ load, version }), [load, version]);

  useEffect(() => {
    let current = true;
    load().then(
      (data) => {
        if (current) setSettled({ request, data });
      },
      (error: Error) => {
        if (current) setSettled((previous) => ({ request, data: previous.data, error }));
      },
    );
    return () => {
      current = false;
    };
  }, [load, request]);

  const reload = useCallback(() => setVersion((previous) => previous + 1), []);
  const loading = settled.request !== request;

  return { data: settled.data, error: loading ? undefined : settled.error, loading, reload };
}
