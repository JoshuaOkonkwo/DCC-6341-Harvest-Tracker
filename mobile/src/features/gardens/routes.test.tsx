import { render } from "@testing-library/react-native";

import GardensTab from "@/app/(tabs)/gardens";
import NewGardenRoute from "@/app/gardens/new";
import GardenRoute from "@/app/gardens/[gardenId]/index";
import NewGardenBedRoute from "@/app/gardens/[gardenId]/garden-beds/new";
import GardenBedRoute from "@/app/garden-beds/[gardenBedId]/index";
import GardenBedQrRoute from "@/app/garden-beds/[gardenBedId]/qr";
import ScanRoute from "@/app/scan";

import { GardenBedQrScreen } from "./garden-bed-qr-screen";
import { GardenBedScreen } from "./garden-bed-screen";
import { GardenScreen } from "./garden-screen";
import { GardensScreen } from "./gardens-screen";
import { NewGardenBedScreen } from "./new-garden-bed-screen";
import { NewGardenScreen } from "./new-garden-screen";
import { ScanBedScreen } from "./scan-bed-screen";

const mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));

// The screens have their own tests. Here they only record what the routes pass them.
jest.mock("./gardens-screen", () => ({ GardensScreen: jest.fn(() => null) }));
jest.mock("./new-garden-screen", () => ({ NewGardenScreen: jest.fn(() => null) }));
jest.mock("./garden-screen", () => ({ GardenScreen: jest.fn(() => null) }));
jest.mock("./new-garden-bed-screen", () => ({ NewGardenBedScreen: jest.fn(() => null) }));
jest.mock("./garden-bed-screen", () => ({ GardenBedScreen: jest.fn(() => null) }));
jest.mock("./garden-bed-qr-screen", () => ({ GardenBedQrScreen: jest.fn(() => null) }));
jest.mock("./scan-bed-screen", () => ({ ScanBedScreen: jest.fn(() => null) }));

function lastProps(screenComponent: unknown) {
  const calls = jest.mocked(screenComponent as jest.Mock).mock.calls;
  return calls[calls.length - 1][0];
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockParams)) delete mockParams[key];
});

describe("garden routes", () => {
  it("lists the person's gardens in the Gardens tab", async () => {
    await render(<GardensTab />);

    expect(GardensScreen).toHaveBeenCalled();
  });

  it("starts a new personal garden at /gardens/new", async () => {
    await render(<NewGardenRoute />);

    expect(lastProps(NewGardenScreen)).toEqual({ organizationId: undefined });
  });

  it("starts an organization's garden at /gardens/new?organizationId=", async () => {
    mockParams.organizationId = "org-9";

    await render(<NewGardenRoute />);

    expect(lastProps(NewGardenScreen)).toEqual({ organizationId: "org-9" });
  });

  it("shows a garden at /gardens/:gardenId", async () => {
    mockParams.gardenId = "g-4";

    await render(<GardenRoute />);

    expect(lastProps(GardenScreen)).toEqual({ gardenId: "g-4" });
  });

  it("adds a bed to a garden at /gardens/:gardenId/garden-beds/new", async () => {
    mockParams.gardenId = "g-4";

    await render(<NewGardenBedRoute />);

    expect(lastProps(NewGardenBedScreen)).toEqual({ gardenId: "g-4" });
  });

  it("shows a bed at /garden-beds/:gardenBedId", async () => {
    mockParams.gardenBedId = "b-7";

    await render(<GardenBedRoute />);

    expect(lastProps(GardenBedScreen)).toEqual({ gardenBedId: "b-7" });
  });

  it("shows a bed's QR code at /garden-beds/:gardenBedId/qr", async () => {
    mockParams.gardenBedId = "b-7";

    await render(<GardenBedQrRoute />);

    expect(lastProps(GardenBedQrScreen)).toEqual({ gardenBedId: "b-7" });
  });

  it("scans a bed's QR code at /scan", async () => {
    await render(<ScanRoute />);

    expect(ScanBedScreen).toHaveBeenCalled();
  });
});
