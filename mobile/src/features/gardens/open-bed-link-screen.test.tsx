import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { OpenBedLinkScreen } from "./open-bed-link-screen";
import type { GardenBedDetail } from "./types";

jest.mock("./api");
const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockCanGoBack = jest.fn();
const mockRouter = { replace: mockReplace, push: mockPush, canGoBack: mockCanGoBack };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

const lookUp = jest.mocked(api.getGardenBedByQrIdentifier);
const bed = { id: "b-1" } as GardenBedDetail;
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function open() {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <OpenBedLinkScreen qrIdentifier="qr-1" />
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack.mockReturnValue(true);
});

describe("OpenBedLinkScreen", () => {
  it("looks up the bed in the link and opens it in place of this screen", async () => {
    lookUp.mockResolvedValue(bed);

    await open();

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-1"));
    expect(lookUp).toHaveBeenCalledWith("qr-1");
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("puts Gardens behind the bed when the link started the app", async () => {
    mockCanGoBack.mockReturnValue(false);
    lookUp.mockResolvedValue(bed);

    await open();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/garden-beds/b-1"));
    expect(mockReplace).toHaveBeenCalledWith("/gardens");
  });

  it.each([404, 400])("says the same thing for a bed it can't open (%i)", async (status) => {
    lookUp.mockRejectedValue(new ApiError(status, "Garden bed not found."));

    await open();

    expect(
      await screen.findByText("We couldn't find this bed, or you don't have access to it."),
    ).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("can try again after a network problem", async () => {
    lookUp.mockRejectedValueOnce(new ApiError(0, "Can't reach the server."));
    lookUp.mockResolvedValueOnce(bed);

    await open();
    expect(await screen.findByText("Can't reach the server.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-1"));
  });

  it("offers a way out when the bed can't be opened", async () => {
    lookUp.mockRejectedValue(new ApiError(404, "Garden bed not found."));

    await open();
    await fireEvent.press(await screen.findByRole("button", { name: "Go to Gardens" }));

    expect(mockReplace).toHaveBeenCalledWith("/gardens");
  });
});
