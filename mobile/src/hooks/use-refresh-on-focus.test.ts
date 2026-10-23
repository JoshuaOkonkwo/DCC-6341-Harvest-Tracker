import { renderHook } from "@testing-library/react-native";

import { useRefreshOnFocus } from "./use-refresh-on-focus";

// The screen's focus effect, which a test runs by hand to stand in for the screen coming into focus.
let runFocusEffect: () => void;
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));

describe("useRefreshOnFocus", () => {
  it("leaves the first focus alone, because the screen has just loaded", async () => {
    const reload = jest.fn();
    await renderHook(() => useRefreshOnFocus(reload));

    runFocusEffect();

    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads each time the screen comes back into focus after that", async () => {
    const reload = jest.fn();
    await renderHook(() => useRefreshOnFocus(reload));

    runFocusEffect();
    runFocusEffect();
    runFocusEffect();

    expect(reload).toHaveBeenCalledTimes(2);
  });
});
