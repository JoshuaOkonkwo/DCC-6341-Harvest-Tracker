import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { useDashboard } from "./useDashboard";
import { getDashboard } from "./api";

jest.mock("./api", () => ({ getDashboard: jest.fn() }));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    const React = jest.requireActual("react");
    React.useEffect(effect, [effect]);
  },
}));
let onAppState: (state: AppStateStatus) => void;
const remove = jest.fn();
const originalState = Object.getOwnPropertyDescriptor(AppState, "currentState")!;
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 0, 7, 23, 58, 0));
  jest.clearAllMocks();
  Object.defineProperty(AppState, "currentState", {
    value: "active",
    writable: true,
    configurable: true,
  });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    onAppState = listener;
    return { remove };
  });
  jest.mocked(getDashboard).mockResolvedValue({ gardenCount: 1 } as never);
});
afterEach(() => {
  Object.defineProperty(AppState, "currentState", originalState);
  jest.restoreAllMocks();
  jest.useRealTimers();
});
it("does not poll every minute and refreshes once at midnight, rescheduling for the next day", async () => {
  const { result, unmount } = await renderHook(() => useDashboard());
  expect(getDashboard).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(60000));
  expect(getDashboard).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(60000));
  expect(getDashboard).toHaveBeenCalledTimes(2);
  expect(result.current.now.getDate()).toBe(8);
  await act(async () => jest.advanceTimersByTime(24 * 60 * 60 * 1000 - 1));
  expect(getDashboard).toHaveBeenCalledTimes(2);
  await act(async () => jest.advanceTimersByTime(1));
  expect(getDashboard).toHaveBeenCalledTimes(3);
  await unmount();
});
it("clears the timer while backgrounded and refreshes and reschedules on foreground", async () => {
  await renderHook(() => useDashboard());
  await act(async () => onAppState("background"));
  await act(async () => jest.advanceTimersByTime(5 * 60 * 1000));
  expect(getDashboard).toHaveBeenCalledTimes(1);
  await act(async () => onAppState("active"));
  expect(getDashboard).toHaveBeenCalledTimes(2);
  await act(async () => jest.advanceTimersByTime(24 * 60 * 60 * 1000 - 3 * 60 * 1000));
  expect(getDashboard).toHaveBeenCalledTimes(3);
});
it("shows the pull spinner only for a pull, not for returning to the app", async () => {
  const { result } = await renderHook(() => useDashboard());
  jest.mocked(getDashboard).mockReturnValue(new Promise(() => {}));

  await act(async () => onAppState("active"));
  expect(getDashboard).toHaveBeenCalledTimes(2);
  expect(result.current.refreshing).toBe(false);

  await act(async () => result.current.refresh());
  expect(result.current.refreshing).toBe(true);
});
it("aborts in-flight requests and removes the timer and subscription on blur/unmount", async () => {
  let signal: AbortSignal | undefined;
  jest.mocked(getDashboard).mockImplementation((s) => {
    signal = s;
    return new Promise(() => {});
  });
  const { unmount } = await renderHook(() => useDashboard());
  await unmount();
  expect(signal?.aborted).toBe(true);
  expect(remove).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(2 * 24 * 60 * 60 * 1000));
  expect(getDashboard).toHaveBeenCalledTimes(1);
});
it("keeps manual refresh and ignores responses from a superseded request", async () => {
  let finish!: (value: Awaited<ReturnType<typeof getDashboard>>) => void;
  jest.mocked(getDashboard).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { result } = await renderHook(() => useDashboard());
  await act(async () => result.current.refresh());
  expect(getDashboard).toHaveBeenCalledTimes(2);
  await act(async () => finish({ gardenCount: 999 } as never));
  expect(result.current.data?.gardenCount).toBe(1);
});
