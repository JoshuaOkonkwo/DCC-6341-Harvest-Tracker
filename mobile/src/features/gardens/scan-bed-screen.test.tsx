import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { Linking } from "react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { bedQrLink } from "./qr-link";
import { ScanBedScreen } from "./scan-bed-screen";
import type { GardenBedDetail } from "./types";

jest.mock("./api");
const mockReplace = jest.fn();
let mockFocused = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  useIsFocused: () => mockFocused,
}));
// The camera is a native view. Here it only records what it was handed, so tests can "scan".
jest.mock("expo-camera", () => {
  const { View } = jest.requireActual("react-native");
  return {
    CameraView: jest.fn((props: object) => <View testID="qr-camera" {...props} />),
    useCameraPermissions: jest.fn(),
  };
});

const permissions = jest.mocked(useCameraPermissions);
const requestPermission = jest.fn();
const lookUp = jest.mocked(api.getGardenBedByQrIdentifier);

function allow(granted: boolean, canAskAgain = true) {
  permissions.mockReturnValue([
    { granted, canAskAgain, status: granted ? "granted" : "denied", expires: "never" },
    requestPermission,
    jest.fn(),
  ] as unknown as ReturnType<typeof useCameraPermissions>);
}

const bed: GardenBedDetail = {
  id: "b-7",
  gardenId: "g-1",
  name: "Bed A",
  description: null,
  qrIdentifier: "7f3c2a10-1b2c-4d5e-8f90-123456789abc",
  gridRows: 3,
  gridColumns: 4,
  createdByUserId: "u-1",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  capabilities: ["view"],
};

async function scan(data: string) {
  const camera = screen.getByTestId("qr-camera");
  await act(async () => {
    await camera.props.onBarcodeScanned({ data, type: "qr" } as BarcodeScanningResult);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  allow(true);
  lookUp.mockResolvedValue(bed);
});

describe("ScanBedScreen", () => {
  it("waits while the camera permission is being checked", async () => {
    permissions.mockReturnValue([null, requestPermission, jest.fn()] as unknown as ReturnType<
      typeof useCameraPermissions
    >);

    await render(<ScanBedScreen />);

    expect(screen.getByText("Starting the camera…")).toBeTruthy();
    expect(screen.queryByTestId("qr-camera")).toBeNull();
  });

  it("asks for the camera before opening it", async () => {
    allow(false);

    await render(<ScanBedScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Allow camera access" }));

    expect(requestPermission).toHaveBeenCalled();
    expect(screen.queryByTestId("qr-camera")).toBeNull();
  });

  it("sends the person to Settings once they can't be asked again", async () => {
    allow(false, false);
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);

    await render(<ScanBedScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Open Settings" }));

    expect(openSettings).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Allow camera access" })).toBeNull();
  });

  it("scans only QR codes, with the back camera", async () => {
    await render(<ScanBedScreen />);

    expect(screen.getByTestId("qr-camera").props).toMatchObject({
      facing: "back",
      barcodeScannerSettings: { barcodeTypes: ["qr"] },
    });
  });

  it("turns the camera off while another screen is in front", async () => {
    mockFocused = false;

    await render(<ScanBedScreen />);

    expect(screen.queryByTestId("qr-camera")).toBeNull();
  });

  it("opens the bed a label names", async () => {
    await render(<ScanBedScreen />);

    await scan(bedQrLink(bed.qrIdentifier));

    expect(lookUp).toHaveBeenCalledWith(bed.qrIdentifier);
    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-7");
  });

  it("looks a code up once, though the camera reports it many times", async () => {
    let finish!: (found: GardenBedDetail) => void;
    lookUp.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await render(<ScanBedScreen />);
    const camera = screen.getByTestId("qr-camera");
    const result = { data: bedQrLink(bed.qrIdentifier), type: "qr" } as BarcodeScanningResult;

    await act(async () => {
      void camera.props.onBarcodeScanned(result);
      void camera.props.onBarcodeScanned(result);
    });
    expect(screen.getByText("Opening the bed…")).toBeTruthy();
    await act(async () => finish(bed));

    expect(lookUp).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it("explains a code that isn't a bed label, without asking the server", async () => {
    await render(<ScanBedScreen />);

    await scan("https://example.com/menu");

    expect(screen.getByText(/isn't a Harvest Tracker bed code/)).toBeTruthy();
    expect(lookUp).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each([
    ["missing or hidden", 404],
    ["unreadable", 400],
  ])("says the same thing for a bed that's %s", async (_name, status) => {
    lookUp.mockRejectedValue(new ApiError(status, "Garden bed not found."));
    await render(<ScanBedScreen />);

    await scan(bedQrLink(bed.qrIdentifier));

    expect(
      screen.getByText("We couldn't find this bed, or you don't have access to it."),
    ).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("doesn't look a failed code up again until the person scans again", async () => {
    lookUp.mockRejectedValueOnce(new ApiError(0, "Can't reach the server."));
    await render(<ScanBedScreen />);

    await scan(bedQrLink(bed.qrIdentifier));
    await scan(bedQrLink(bed.qrIdentifier));
    expect(screen.getByText("Can't reach the server.")).toBeTruthy();
    expect(lookUp).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole("button", { name: "Scan again" }));
    await scan(bedQrLink(bed.qrIdentifier));

    expect(lookUp).toHaveBeenCalledTimes(2);
    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-7");
  });

  it("tries a different code straight away after a failed one", async () => {
    await render(<ScanBedScreen />);

    await scan("not ours");
    await scan(bedQrLink(bed.qrIdentifier));

    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-7");
  });
});
