import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  clearPendingDestination,
  destinationReason,
  loadPendingDestination,
  savePendingDestination,
} from "./pending-destination";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  jest.restoreAllMocks();
  await AsyncStorage.clear();
});

describe("pending destination", () => {
  it.each(["/invites/ABCDEFGH23", "/beds/qr/7f3c2a10"])("remembers %s", async (destination) => {
    await savePendingDestination(destination);

    expect(await loadPendingDestination()).toBe(destination);
  });

  it.each([
    "/home",
    "/organizations/o-1/settings",
    "/invites/",
    "/invites/ABC/extra",
    "/invites/ABC?next=/home",
    "https://example.com/invites/ABC",
  ])("won't remember %s", async (destination) => {
    await savePendingDestination(destination);

    expect(await loadPendingDestination()).toBeNull();
  });

  it("ignores a stored page that isn't a link page", async () => {
    await AsyncStorage.setItem(
      "auth.pendingDestination",
      JSON.stringify({ destination: "/home", savedAt: Date.now() }),
    );

    expect(await loadPendingDestination()).toBeNull();
  });

  it("forgets it after a day", async () => {
    await savePendingDestination("/invites/ABC", 1000);

    expect(await loadPendingDestination(1000 + DAY)).toBe("/invites/ABC");
    expect(await loadPendingDestination(1001 + DAY)).toBeNull();
  });

  it("can be cleared", async () => {
    await savePendingDestination("/invites/ABC");

    await clearPendingDestination();

    expect(await loadPendingDestination()).toBeNull();
  });

  it("treats damaged storage as nothing saved", async () => {
    await AsyncStorage.setItem("auth.pendingDestination", "{not json");

    expect(await loadPendingDestination()).toBeNull();
  });

  it("carries on when storage fails", async () => {
    jest.spyOn(AsyncStorage, "setItem").mockRejectedValue(new Error("full"));
    jest.spyOn(AsyncStorage, "getItem").mockRejectedValue(new Error("broken"));
    jest.spyOn(AsyncStorage, "removeItem").mockRejectedValue(new Error("broken"));

    await expect(savePendingDestination("/invites/ABC")).resolves.toBeUndefined();
    await expect(loadPendingDestination()).resolves.toBeNull();
    await expect(clearPendingDestination()).resolves.toBeUndefined();
  });
});

describe("destinationReason", () => {
  it("says what signing in is for, without naming anything private", () => {
    expect(destinationReason("/invites/ABC")).toBe("accept this invite");
    expect(destinationReason("/beds/qr/q-1")).toBe("open this garden bed");
  });

  it("has nothing to say about other pages", () => {
    expect(destinationReason("/home")).toBeUndefined();
  });
});
