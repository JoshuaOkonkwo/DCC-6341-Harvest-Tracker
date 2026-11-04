import { act, renderHook } from "@testing-library/react-native";

import { bedFlashKey, leaveFlash, takeFlash, useFlash } from "./use-flash";

let runFocusEffect: () => void;
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));

describe("flash messages", () => {
  it("hands a message over once", () => {
    leaveFlash("k1", "Planting added.");

    expect(takeFlash("k1")).toBe("Planting added.");
    expect(takeFlash("k1")).toBeUndefined();
  });

  it("shows the message left for a screen when it comes into focus, and can clear it", async () => {
    const { result } = await renderHook(() => useFlash(bedFlashKey("b-1")));
    expect(result.current.message).toBeUndefined();

    leaveFlash(bedFlashKey("b-1"), "Planting added.");
    await act(async () => runFocusEffect());
    expect(result.current.message).toBe("Planting added.");

    await act(async () => result.current.clear());
    expect(result.current.message).toBeUndefined();
  });

  it("doesn't show a message again after the person leaves and comes back", async () => {
    const { result } = await renderHook(() => useFlash(bedFlashKey("b-3")));
    leaveFlash(bedFlashKey("b-3"), "Planting added.");
    await act(async () => runFocusEffect());
    expect(result.current.message).toBe("Planting added.");

    await act(async () => runFocusEffect());

    expect(result.current.message).toBeUndefined();
  });

  it("ignores messages left for other screens", async () => {
    leaveFlash(bedFlashKey("b-2"), "Planting added.");
    const { result } = await renderHook(() => useFlash(bedFlashKey("b-1")));

    await act(async () => runFocusEffect());

    expect(result.current.message).toBeUndefined();
    expect(takeFlash(bedFlashKey("b-2"))).toBe("Planting added.");
  });
});
