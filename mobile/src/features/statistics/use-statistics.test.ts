import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useStatisticsResource } from "./use-statistics";
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    const React = jest.requireActual("react");
    React.useEffect(effect, [effect]);
  },
}));
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
it("aborts stale requests and never labels previous data with new filters", async () => {
  const slow = deferred<string>();
  const first = jest.fn().mockReturnValue(slow.promise);
  const second = jest.fn().mockResolvedValue("new");
  const { result, rerender } = await renderHook(
    ({ key, load }: { key: string; load: (signal: AbortSignal) => Promise<string> }) =>
      useStatisticsResource<string>(key, load),
    { initialProps: { key: "old", load: first } },
  );
  const signal = first.mock.calls[0]![0] as AbortSignal;
  await rerender({ key: "new", load: second });
  expect(signal.aborted).toBe(true);
  await waitFor(() => expect(result.current.data).toBe("new"));
  await act(async () => slow.resolve("old"));
  expect(result.current.data).toBe("new");
});
it("retains data on same-filter refresh failure and retries", async () => {
  const load = jest
    .fn()
    .mockResolvedValueOnce("saved")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce("updated");
  const { result } = await renderHook(() => useStatisticsResource("same", load));
  await waitFor(() => expect(result.current.data).toBe("saved"));
  await act(async () => result.current.refresh());
  await waitFor(() => expect(result.current.error).toBe("offline"));
  expect(result.current.data).toBe("saved");
  await act(async () => result.current.refresh());
  await waitFor(() => expect(result.current.data).toBe("updated"));
});
it("does not fetch disabled resources and cancels work on unmount", async () => {
  const pending = deferred<string>();
  const load = jest.fn().mockReturnValue(pending.promise);
  const { rerender, unmount } = await renderHook(
    ({ enabled }: { enabled: boolean }) => useStatisticsResource("same", load, enabled),
    { initialProps: { enabled: false } },
  );
  expect(load).not.toHaveBeenCalled();
  await rerender({ enabled: true });
  const signal = load.mock.calls[0]![0] as AbortSignal;
  await unmount();
  expect(signal.aborted).toBe(true);
});
