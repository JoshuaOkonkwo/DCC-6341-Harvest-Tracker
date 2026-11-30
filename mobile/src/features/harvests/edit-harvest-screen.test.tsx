import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as plantingsApi from "@/features/plantings/api";
import type { PlantingDetail } from "@/features/plantings/types";
import { plantingFlashKey, takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";

import * as api from "./api";
import { EditHarvestScreen } from "./edit-harvest-screen";
import type { Harvest, HarvestPhoto } from "./types";

jest.mock("./api");
jest.mock("@/features/plantings/api");
jest.mock("@/features/plantings/units-api");
jest.mock("@/features/plantings/photo-picker");
jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return { Image: View };
});
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { user: { id: "u-me" } } }),
}));
const mockReplace = jest.fn();
const mockBack = jest.fn();
let mockCanGoBack = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, back: mockBack, canGoBack: () => mockCanGoBack }),
}));

const getHarvest = jest.mocked(api.getHarvest);
const updateHarvest = jest.mocked(api.updateHarvest);
const deleteHarvest = jest.mocked(api.deleteHarvest);
const getPlanting = jest.mocked(plantingsApi.getPlanting);
const deletePhoto = jest.mocked(plantingsApi.deletePlantingPhoto);

function planting(capabilities = ["view", "edit_planting"]): PlantingDetail {
  return {
    id: "p-1",
    gardenBedId: "b-1",
    cropName: "Tomato",
    variety: "Roma",
    plantedAt: "2026-03-15T12:00:00.000Z",
    initialQuantity: "6",
    initialQuantityUnit: "plants",
    cropCategory: "fruiting",
    plantingMethod: "seed",
    notes: null,
    gridRow: 1,
    gridColumn: 1,
    status: "active",
    endedAt: null,
    createdByUserId: "u-1",
    createdAt: "2026-03-15T12:00:00.000Z",
    updatedAt: "2026-03-15T12:00:00.000Z",
    capabilities,
  };
}

function photo(overrides: Partial<HarvestPhoto> = {}): HarvestPhoto {
  return {
    id: "ph-1",
    caption: null,
    createdAt: "2026-06-10T15:00:00.000Z",
    mediaType: "image/png",
    uploadedByUserId: "u-other",
    url: "https://view/1",
    ...overrides,
  };
}

function harvest(overrides: Partial<Harvest> = {}): Harvest {
  return {
    id: "h-1",
    plantingId: "p-1",
    harvestedAt: "2026-06-10T12:00:00.000Z",
    yieldQuantity: "3",
    yieldUnit: "lb",
    destination: "Cafeteria",
    notes: "First pick",
    recordedByUserId: "u-other",
    createdAt: "2026-06-10T15:00:00.000Z",
    updatedAt: "2026-06-10T15:00:00.000Z",
    photos: [],
    ...overrides,
  };
}

const button = (name: string) => screen.getByRole("button", { name });

async function open(saved = harvest(), detail = planting()) {
  getHarvest.mockResolvedValue(saved);
  getPlanting.mockResolvedValue(detail);
  await render(<EditHarvestScreen harvestId="h-1" />);
  await act(async () => {});
}

async function save() {
  await fireEvent.press(button("Save changes"));
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
});

describe("EditHarvestScreen", () => {
  it("opens with the harvest filled in, under its planting", async () => {
    await open();

    expect(getHarvest).toHaveBeenCalledWith("h-1");
    expect(getPlanting).toHaveBeenCalledWith("p-1");
    expect(screen.getByRole("header", { name: "Tomato (Roma)" })).toBeTruthy();
    expect(screen.getByLabelText("Date harvested").props.value).toBe("2026-06-10");
    expect(screen.getByLabelText("Amount").props.value).toBe("3");
    expect(screen.getByRole("button", { name: "Unit, lb" })).toBeTruthy();
    expect(screen.getByLabelText("Where it went").props.value).toBe("Cafeteria");
    expect(screen.getByLabelText("Notes").props.value).toBe("First pick");
  });

  it("sends only what changed, and says the changes are saved", async () => {
    updateHarvest.mockResolvedValue(harvest({ yieldQuantity: "4", destination: null }));
    await open();

    await fireEvent.changeText(screen.getByLabelText("Amount"), "4");
    await fireEvent.changeText(screen.getByLabelText("Where it went"), "");
    await save();

    expect(updateHarvest).toHaveBeenCalledWith("h-1", { yieldQuantity: "4", destination: null });
    expect(screen.getByText("Changes saved.")).toBeTruthy();
    expect(screen.getByLabelText("Amount").props.value).toBe("4");
    expect(screen.getByLabelText("Where it went").props.value).toBe("");
  });

  it("sends nothing when nothing changed", async () => {
    await open();

    await save();

    expect(updateHarvest).not.toHaveBeenCalled();
    expect(screen.getByText("Changes saved.")).toBeTruthy();
  });

  it("explains a mistake next to its field, and sends nothing", async () => {
    await open();

    await fireEvent.changeText(screen.getByLabelText("Date harvested"), "2026-03-01");
    await save();

    expect(
      screen.getByText("Choose a date on or after the planting date, Mar 15, 2026."),
    ).toBeTruthy();
    expect(updateHarvest).not.toHaveBeenCalled();
  });

  it("shows what the server refused, and keeps what was entered", async () => {
    updateHarvest.mockRejectedValue(
      new ApiError(403, "You do not have permission to change this harvest."),
    );
    await open();

    await fireEvent.changeText(screen.getByLabelText("Amount"), "5");
    await save();

    expect(screen.getByText("You do not have permission to change this harvest.")).toBeTruthy();
    expect(screen.getByLabelText("Amount").props.value).toBe("5");
    expect(screen.queryByText("Changes saved.")).toBeNull();
  });

  it("offers no way to add photos", async () => {
    await open();

    expect(screen.queryByRole("button", { name: "Choose photos" })).toBeNull();
  });

  it("goes back on Cancel, or opens the planting when there's nothing to go back to", async () => {
    await open();
    await fireEvent.press(button("Cancel"));
    expect(mockBack).toHaveBeenCalled();

    mockCanGoBack = false;
    await fireEvent.press(button("Cancel"));
    expect(mockReplace).toHaveBeenCalledWith("/plantings/p-1");
  });

  it("lets the person who recorded it edit it without edit_planting", async () => {
    await open(harvest({ recordedByUserId: "u-me" }), planting(["view", "add_harvest"]));

    expect(button("Save changes")).toBeTruthy();
  });

  it("tells someone who may not change it so", async () => {
    await open(harvest(), planting(["view", "add_harvest"]));

    expect(screen.getByText("You don't have permission to change this harvest.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  });

  describe("photos", () => {
    it("opens a photo full size, and deletes it there after a confirmation", async () => {
      deletePhoto.mockResolvedValue(undefined);
      await open(harvest({ photos: [photo(), photo({ id: "ph-2" })] }));

      await fireEvent.press(button("Open Harvest photo 1"));
      expect(screen.getByText("1 of 2")).toBeTruthy();
      await fireEvent.press(button("Delete Harvest photo 1"));
      expect(deletePhoto).not.toHaveBeenCalled();
      await fireEvent.press(button("Yes, delete Harvest photo 1"));
      await act(async () => {});

      expect(deletePhoto).toHaveBeenCalledWith("ph-1");
      expect(screen.getByText("1 of 1")).toBeTruthy();
      expect(screen.getAllByRole("button", { name: /^Open Harvest photo/ })).toHaveLength(1);
    });

    it("keeps the photo when deleting is cancelled, or fails", async () => {
      deletePhoto.mockRejectedValue(new ApiError(0, "Can't reach the server."));
      await open(harvest({ photos: [photo()] }));
      await fireEvent.press(button("Open Harvest photo 1"));

      await fireEvent.press(button("Delete Harvest photo 1"));
      await fireEvent.press(button("Cancel deleting Harvest photo 1"));
      expect(deletePhoto).not.toHaveBeenCalled();

      await fireEvent.press(button("Delete Harvest photo 1"));
      await fireEvent.press(button("Yes, delete Harvest photo 1"));
      await act(async () => {});
      expect(screen.getByText("Can't reach the server.")).toBeTruthy();
      expect(button("Open Harvest photo 1")).toBeTruthy();
    });

    it("lets the recorder delete only the photos they added", async () => {
      await open(
        harvest({
          recordedByUserId: "u-me",
          photos: [photo({ id: "ph-mine", uploadedByUserId: "u-me" }), photo({ id: "ph-x" })],
        }),
        planting(["view", "add_harvest"]),
      );

      await fireEvent.press(button("Open Harvest photo 1"));
      expect(button("Delete Harvest photo 1")).toBeTruthy();
      await fireEvent.press(button("Close"));

      await fireEvent.press(button("Open Harvest photo 2"));
      expect(screen.getByText("2 of 2")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Delete Harvest photo 2" })).toBeNull();
    });
  });

  it("offers to try again when the harvest can't be loaded", async () => {
    getHarvest.mockRejectedValue(new ApiError(404, "Harvest not found."));
    await render(<EditHarvestScreen harvestId="h-1" />);
    await act(async () => {});

    expect(screen.getByText("Harvest not found.")).toBeTruthy();
  });

  describe("deleting the harvest", () => {
    it("deletes it after a confirmation, then goes back to the planting saying so", async () => {
      deleteHarvest.mockResolvedValue(undefined);
      await open();

      await fireEvent.press(button("Delete harvest"));
      expect(deleteHarvest).not.toHaveBeenCalled();
      await fireEvent.press(button("Yes, delete harvest"));
      await act(async () => {});

      expect(deleteHarvest).toHaveBeenCalledWith("h-1");
      expect(takeFlash(plantingFlashKey("p-1"))).toBe("Harvest deleted.");
      expect(mockBack).toHaveBeenCalled();
    });

    it("keeps it when cancelled", async () => {
      await open();

      await fireEvent.press(button("Delete harvest"));
      await fireEvent.press(button("Don't delete harvest"));

      expect(deleteHarvest).not.toHaveBeenCalled();
      expect(button("Delete harvest")).toBeTruthy();
    });

    it("says why when deleting fails, and stays", async () => {
      deleteHarvest.mockRejectedValue(
        new ApiError(403, "You do not have permission to delete this harvest."),
      );
      await open();

      await fireEvent.press(button("Delete harvest"));
      await fireEvent.press(button("Yes, delete harvest"));
      await act(async () => {});

      expect(screen.getByText("You do not have permission to delete this harvest.")).toBeTruthy();
      expect(mockBack).not.toHaveBeenCalled();
    });
  });
});
