import AsyncStorage from "@react-native-async-storage/async-storage";

import { isStandardUnit, sameUnit } from "./units";

const KEY = "plantings.recentUnits";
const MAX = 8;

// The custom units picked on this phone, most recent first. Kept on the device only, as a
// convenience: if storage fails, there are simply no recents.
export async function getRecentUnits(): Promise<string[]> {
  try {
    const stored = await AsyncStorage.getItem(KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) ? parsed.filter((unit) => typeof unit === "string") : [];
  } catch {
    return [];
  }
}

// Puts a custom unit at the front of the recents. Standard units are always listed first in the
// unit picker, so they aren't remembered.
export async function rememberUnit(unit: string) {
  const trimmed = unit.trim();
  if (trimmed === "" || isStandardUnit(trimmed)) return;
  try {
    const recents = await getRecentUnits();
    const next = [trimmed, ...recents.filter((recent) => !sameUnit(recent, trimmed))].slice(0, MAX);
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Nothing to do: recents are only a convenience.
  }
}
