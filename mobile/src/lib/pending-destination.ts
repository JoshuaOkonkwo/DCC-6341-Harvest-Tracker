import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "auth.pendingDestination";
const LIFETIME_MS = 24 * 60 * 60 * 1000;

// The pages a link from outside the app can open while signed out, and what to tell the person they
// will be able to do after signing in. It says nothing specific, such as a bed's or organization's
// name, because those are private until the API has checked who is asking. Only these can be
// remembered, so a saved destination can never send someone elsewhere in the app.
const LINK_PAGES = [
  { path: /^\/beds\/qr\/[^/?#]+$/, reason: "open this garden bed" },
  { path: /^\/invites\/[^/?#]+$/, reason: "accept this invite" },
];

function linkPage(destination: string) {
  return LINK_PAGES.find((page) => page.path.test(destination));
}

// What signing in will let the person do, or undefined for a destination that can't be remembered.
export function destinationReason(destination: string) {
  return linkPage(destination)?.reason;
}

// Remembering is a convenience: if storage fails, the person simply lands on Home after signing in.
export async function savePendingDestination(destination: string, now = Date.now()) {
  if (!linkPage(destination)) return;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({ destination, savedAt: now }));
  } catch {
    // Nothing to do.
  }
}

export async function loadPendingDestination(now = Date.now()) {
  try {
    const stored = await AsyncStorage.getItem(KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    if (typeof parsed !== "object" || parsed === null) return null;
    const { destination, savedAt } = parsed as { destination?: unknown; savedAt?: unknown };
    if (typeof destination !== "string" || typeof savedAt !== "number") return null;
    if (now - savedAt > LIFETIME_MS || !linkPage(destination)) return null;
    return destination;
  } catch {
    return null;
  }
}

export async function clearPendingDestination() {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // Nothing to do: it expires on its own.
  }
}
