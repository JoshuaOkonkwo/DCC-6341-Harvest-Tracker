import { useCallback, useRef, useState } from "react";

import { errorMessage } from "@/lib/api";

// Runs something the person asked for (save, remove, revoke) and keeps track of it: busy while it
// runs, the reason as words if it fails. A second call while one is running is ignored, so a double
// tap acts once. run() says whether the action worked.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const running = useRef(false);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action();
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  const clearError = useCallback(() => setError(undefined), []);

  return { run, busy, error, clearError };
}
