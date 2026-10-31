import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";

// Reloads when the screen comes back into focus, for example after going to another screen that
// changed something. The first focus is skipped, because the screen has just loaded. Screens
// underneath others in a stack stay mounted, so without this they would show what they loaded
// before. `reload` must be stable.
export function useRefreshOnFocus(reload: () => void) {
  const firstFocus = useRef(true);

  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
    }, [reload]),
  );
}
