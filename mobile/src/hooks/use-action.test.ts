import { act, renderHook } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import { useAction } from "./use-action";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useAction", () => {
  it("is busy while the action runs, and says whether it worked", async () => {
    const pending = deferred<void>();
    const { result } = await renderHook(() => useAction());

    let outcome: Promise<boolean>;
    await act(async () => {
      outcome = result.current.run(() => pending.promise);
    });
    expect(result.current.busy).toBe(true);
    await act(async () => pending.resolve());

    expect(await outcome!).toBe(true);
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBeUndefined();
  });

  it("keeps the failure's message and says it didn't work", async () => {
    const { result } = await renderHook(() => useAction());

    let worked = true;
    await act(async () => {
      worked = await result.current.run(async () => {
        throw new ApiError(409, "An organization needs at least one manager.");
      });
    });

    expect(worked).toBe(false);
    expect(result.current.error).toBe("An organization needs at least one manager.");
    expect(result.current.busy).toBe(false);
  });

  it("clears an old error when it runs again, and on request", async () => {
    const { result } = await renderHook(() => useAction());
    await act(async () => {
      await result.current.run(async () => {
        throw new Error("First failure");
      });
    });
    expect(result.current.error).toBe("First failure");

    await act(async () => {
      await result.current.run(async () => undefined);
    });
    expect(result.current.error).toBeUndefined();

    await act(async () => {
      await result.current.run(async () => {
        throw new Error("Another failure");
      });
    });
    await act(async () => result.current.clearError());
    expect(result.current.error).toBeUndefined();
  });

  it("ignores a second call while the first is still running, so a double tap acts once", async () => {
    const pending = deferred<void>();
    const action = jest.fn(() => pending.promise);
    const { result } = await renderHook(() => useAction());

    let first: Promise<boolean>;
    let second: Promise<boolean>;
    await act(async () => {
      first = result.current.run(action);
      second = result.current.run(action);
    });
    await act(async () => pending.resolve());

    expect(action).toHaveBeenCalledTimes(1);
    expect(await first!).toBe(true);
    expect(await second!).toBe(false);
  });
});
