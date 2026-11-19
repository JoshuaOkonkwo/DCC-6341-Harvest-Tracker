import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useResource } from "./use-resource";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useResource", () => {
  it("loads the data and says when it is loading", async () => {
    const pending = deferred<string[]>();
    const load = jest.fn().mockReturnValue(pending.promise);

    const { result } = await renderHook(() => useResource(load));

    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeUndefined();
    await act(async () => pending.resolve(["a"]));
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toEqual(["a"]);
    expect(result.current.error).toBeUndefined();
  });

  it("keeps the error when loading fails", async () => {
    const failure = new Error("Can't reach the server.");
    const load = jest.fn().mockRejectedValue(failure);

    const { result } = await renderHook(() => useResource(load));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(failure);
    expect(result.current.data).toBeUndefined();
  });

  it("loads again on reload, keeping the old data on screen while it does", async () => {
    const load = jest.fn().mockResolvedValueOnce(["a"]);
    const { result } = await renderHook(() => useResource(load));
    await waitFor(() => expect(result.current.data).toEqual(["a"]));
    const second = deferred<string[]>();
    load.mockReturnValueOnce(second.promise);

    await act(async () => result.current.reload());

    expect(result.current.loading).toBe(true);
    expect(result.current.data).toEqual(["a"]);
    await act(async () => second.resolve(["a", "b"]));
    expect(result.current.data).toEqual(["a", "b"]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("ignores an answer that arrives after a newer request was made", async () => {
    const slow = deferred<string>();
    const load = jest.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce("newer");
    const { result } = await renderHook(() => useResource(load));

    await act(async () => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe("newer"));
    await act(async () => slow.resolve("older"));

    expect(result.current.data).toBe("newer");
  });

  it("says it is refreshing only for refresh, until its answer arrives", async () => {
    const load = jest.fn().mockResolvedValueOnce("first");
    const { result } = await renderHook(() => useResource(load));
    await waitFor(() => expect(result.current.data).toBe("first"));
    expect(result.current.refreshing).toBe(false);

    const pulled = deferred<string>();
    load.mockReturnValueOnce(pulled.promise);
    await act(async () => result.current.refresh());
    expect(result.current.refreshing).toBe(true);
    expect(result.current.data).toBe("first");
    await act(async () => pulled.resolve("pulled"));
    expect(result.current.refreshing).toBe(false);
    expect(result.current.data).toBe("pulled");

    const quiet = deferred<string>();
    load.mockReturnValueOnce(quiet.promise);
    await act(async () => result.current.reload());
    expect(result.current.loading).toBe(true);
    expect(result.current.refreshing).toBe(false);
    await act(async () => quiet.resolve("quiet"));
  });

  it("stops refreshing when a reload replaces the refresh", async () => {
    const load = jest.fn().mockResolvedValueOnce("first");
    const { result } = await renderHook(() => useResource(load));
    await waitFor(() => expect(result.current.data).toBe("first"));

    load.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => result.current.refresh());
    const latest = deferred<string>();
    load.mockReturnValueOnce(latest.promise);
    await act(async () => result.current.reload());

    expect(result.current.refreshing).toBe(false);
    await act(async () => latest.resolve("latest"));
  });
});
