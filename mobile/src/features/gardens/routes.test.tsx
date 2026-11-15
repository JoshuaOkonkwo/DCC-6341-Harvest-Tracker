import { render } from "@testing-library/react-native";

import GardensTab from "@/app/(tabs)/gardens";
import NewGardenRoute from "@/app/gardens/new";
import GardenRoute from "@/app/gardens/[gardenId]/index";
import NewGardenBedRoute from "@/app/gardens/[gardenId]/garden-beds/new";
import GardenBedRoute from "@/app/garden-beds/[gardenBedId]/index";
import GardenBedQrRoute from "@/app/garden-beds/[gardenBedId]/qr";
import NewPlantingRoute from "@/app/garden-beds/[gardenBedId]/plantings/new";
import EditPlantingRoute from "@/app/plantings/[plantingId]/edit";
import PlantingRoute from "@/app/plantings/[plantingId]/index";
import NewObservationRoute from "@/app/plantings/[plantingId]/observations/new";
import NewHarvestRoute from "@/app/plantings/[plantingId]/harvests/new";
import EditHarvestRoute from "@/app/harvests/[harvestId]/edit";
import { EditHarvestScreen } from "@/features/harvests/edit-harvest-screen";
import { NewHarvestScreen } from "@/features/harvests/new-harvest-screen";
import { NewObservationScreen } from "@/features/observations/new-observation-screen";
import { EditPlantingScreen } from "@/features/plantings/edit-planting-screen";
import { NewPlantingScreen } from "@/features/plantings/new-planting-screen";
import { PlantingScreen } from "@/features/plantings/planting-screen";
import ScanRoute from "@/app/scan";
import { RequiresSignIn } from "@/features/auth/requires-sign-in";
import OpenBedLinkRoute from "@/app/beds/qr/[qrIdentifier]";

import { GardenBedQrScreen } from "./garden-bed-qr-screen";
import { GardenBedScreen } from "./garden-bed-screen";
import { OpenBedLinkScreen } from "./open-bed-link-screen";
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
jest.mock("@/features/plantings/new-planting-screen", () => ({
  NewPlantingScreen: jest.fn(() => null),
}));
jest.mock("@/features/plantings/edit-planting-screen", () => ({
  EditPlantingScreen: jest.fn(() => null),
}));
jest.mock("@/features/observations/new-observation-screen", () => ({
  NewObservationScreen: jest.fn(() => null),
}));
jest.mock("@/features/harvests/new-harvest-screen", () => ({
  NewHarvestScreen: jest.fn(() => null),
}));
jest.mock("@/features/harvests/edit-harvest-screen", () => ({
  EditHarvestScreen: jest.fn(() => null),
}));
jest.mock("@/features/plantings/planting-screen", () => ({
  PlantingScreen: jest.fn(() => null),
}));
jest.mock("./scan-bed-screen", () => ({ ScanBedScreen: jest.fn(() => null) }));
jest.mock("./open-bed-link-screen", () => ({ OpenBedLinkScreen: jest.fn(() => null) }));
jest.mock("@/features/auth/requires-sign-in", () => ({
  RequiresSignIn: jest.fn(({ children }) => children),
}));

function lastProps(screenComponent: unknown) {
  const calls = jest.mocked(screenComponent as jest.Mock).mock.calls;
  return calls[calls.length - 1][0];
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockParams)) delete mockParams[key];
});

describe("planting routes", () => {
  it("adds a planting to the bed in the address", async () => {
    mockParams.gardenBedId = "b-1";

    await render(<NewPlantingRoute />);

    expect(lastProps(NewPlantingScreen)).toEqual({
      gardenBedId: "b-1",
      row: undefined,
      column: undefined,
    });
  });

  it("passes the row and column of the cell the planting goes in", async () => {
    mockParams.gardenBedId = "b-1";
    mockParams.row = "2";
    mockParams.column = "10";

    await render(<NewPlantingRoute />);

    expect(lastProps(NewPlantingScreen)).toEqual({ gardenBedId: "b-1", row: 2, column: 10 });
  });

  it("shows the planting in the address", async () => {
    mockParams.plantingId = "p-1";

    await render(<PlantingRoute />);

    expect(lastProps(PlantingScreen)).toEqual({ plantingId: "p-1" });
  });

  it("edits the planting in the address", async () => {
    mockParams.plantingId = "p-1";

    await render(<EditPlantingRoute />);

    expect(lastProps(EditPlantingScreen)).toEqual({ plantingId: "p-1", photoFailed: false });
  });

  it("passes on that a photo failed", async () => {
    mockParams.plantingId = "p-1";
    mockParams.photoFailed = "1";

    await render(<EditPlantingRoute />);

    expect(lastProps(EditPlantingScreen)).toEqual({ plantingId: "p-1", photoFailed: true });
  });

  it("adds an observation to the planting in the address", async () => {
    mockParams.plantingId = "p-1";

    await render(<NewObservationRoute />);

    expect(lastProps(NewObservationScreen)).toEqual({ plantingId: "p-1" });
  });

  it("records a harvest of the planting in the address", async () => {
    mockParams.plantingId = "p-1";

    await render(<NewHarvestRoute />);

    expect(lastProps(NewHarvestScreen)).toEqual({ plantingId: "p-1" });
  });

  it("edits the harvest in the address", async () => {
    mockParams.harvestId = "h-1";

    await render(<EditHarvestRoute />);

    expect(lastProps(EditHarvestScreen)).toEqual({ harvestId: "h-1" });
  });
});

describe("garden routes", () => {
  it("opens the bed named in a label's link", async () => {
    mockParams.qrIdentifier = "qr-1";

    await render(<OpenBedLinkRoute />);

    expect(lastProps(OpenBedLinkScreen)).toEqual({ qrIdentifier: "qr-1" });
    expect(lastProps(RequiresSignIn).destination).toBe("/beds/qr/qr-1");
  });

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

  it.each([
    ["only a row", { row: "2" }],
    ["only a column", { column: "2" }],
    ["text instead of numbers", { row: "two", column: "three" }],
    ["a row of zero", { row: "0", column: "1" }],
    ["a fraction", { row: "1.5", column: "1" }],
  ])("adds the bed without a spot for %s", async (_name, params) => {
    mockParams.gardenId = "g-4";
    Object.assign(mockParams, params);

    await render(<NewGardenBedRoute />);

    expect(lastProps(NewGardenBedScreen)).toEqual({
      gardenId: "g-4",
      row: undefined,
      column: undefined,
    });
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
