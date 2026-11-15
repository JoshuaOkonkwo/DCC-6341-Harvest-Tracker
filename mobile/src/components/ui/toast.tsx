import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SuccessNote } from "./success-note";

// How long a toast stays fully shown, and how long it takes to fade in and out.
export const TOAST_SHOWN_MS = 2500;
const FADE_MS = 250;

type Listener = (message: string) => void;
const listeners = new Set<Listener>();

// Shows a short success message at the top of the screen, over whatever screen is showing, which
// fades away by itself. Unlike a SuccessNote at the top of a page, it's seen however far down the
// person has scrolled, and it survives going back to another screen. A new one replaces the last.
export function showToast(message: string) {
  for (const listener of listeners) listener(message);
}

// Where toasts appear: once, at the root of the app, above the navigation stack, so a toast shows
// below the status bar and over the header on every screen. It never takes taps, so the page under
// it keeps working. Screen readers announce it, since it goes away before they could reach it.
export function ToastHost() {
  const insets = useSafeAreaInsets();
  // A count with the message, so the same message twice in a row shows again.
  const [toast, setToast] = useState<{ message: string; count: number }>();
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const listener: Listener = (message) => {
      setToast((last) => ({ message, count: (last?.count ?? 0) + 1 }));
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    AccessibilityInfo.announceForAccessibility(toast.message);
    opacity.setValue(0);
    const showing = Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: FADE_MS, useNativeDriver: true }),
      Animated.delay(TOAST_SHOWN_MS),
      Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true }),
    ]);
    showing.start(({ finished }) => {
      if (finished) setToast(undefined);
    });
    return () => showing.stop();
  }, [toast, opacity]);

  if (!toast) return null;

  return (
    <View pointerEvents="none" style={[styles.host, { top: insets.top + 8 }]}>
      <Animated.View testID="toast" style={[styles.toast, { opacity }]}>
        <SuccessNote message={toast.message} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  toast: {
    width: "100%",
    maxWidth: 480,
    borderRadius: 12,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});
