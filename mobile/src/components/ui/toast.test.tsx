import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { showToast, TOAST_SHOWN_MS, ToastHost } from "./toast";

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function waitMs(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

describe("ToastHost", () => {
  it("shows nothing until a toast is shown", async () => {
    await render(<ToastHost />);

    expect(screen.queryByTestId("toast")).toBeNull();
  });

  it("shows a toast, announces it, and takes it away by itself", async () => {
    await render(<ToastHost />);

    await act(async () => showToast("Changes saved."));

    expect(screen.getByText("Changes saved.")).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith("Changes saved.");

    await waitMs(TOAST_SHOWN_MS);
    expect(screen.getByText("Changes saved.")).toBeTruthy();

    await waitMs(1000);
    expect(screen.queryByText("Changes saved.")).toBeNull();
  });

  it("replaces a toast with a newer one, which gets its full time", async () => {
    await render(<ToastHost />);

    await act(async () => showToast("Changes saved."));
    await waitMs(TOAST_SHOWN_MS);
    await act(async () => showToast("Harvest recorded."));

    expect(screen.queryByText("Changes saved.")).toBeNull();
    await waitMs(TOAST_SHOWN_MS);
    expect(screen.getByText("Harvest recorded.")).toBeTruthy();
  });

  it("never takes taps from the screen under it", async () => {
    await render(<ToastHost />);

    await act(async () => showToast("Changes saved."));

    expect(screen.getByTestId("toast").parent?.props.pointerEvents).toBe("none");
  });
});
