import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { PlantingPhotosScreen } from "./planting-photos-screen";
import type { PlantingDetail, PlantingPhoto } from "./types";

jest.mock("./api");
jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return { Image: View };
});
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { user: { id: "u-me" } } }),
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: jest.fn(),
}));

const getPlanting = jest.mocked(api.getPlanting);
const listPlantingPhotos = jest.mocked(api.listPlantingPhotos);
const deletePlantingPhoto = jest.mocked(api.deletePlantingPhoto);

function planting(capabilities = ["view"]): PlantingDetail {
  return {
    id: "p-1",
    gardenBedId: "b-1",
    cropName: "Tomato",
    variety: "Roma",
    cropCategory: "fruiting",
    plantingMethod: "seed",
    plantedAt: "2025-03-15T12:00:00.000Z",
    initialQuantity: "30",
    initialQuantityUnit: "seeds",
    notes: null,
    gridRow: 1,
    gridColumn: 1,
    status: "active",
    endedAt: null,
    createdByUserId: "u-1",
    createdAt: "2025-03-15T12:00:00.000Z",
    updatedAt: "2025-03-15T12:00:00.000Z",
    capabilities,
  };
}

function photo(id: string, overrides: Partial<PlantingPhoto> = {}): PlantingPhoto {
  return {
    id,
    plantingId: "p-1",
    caption: null,
    mediaType: "image/jpeg",
    uploadedByUserId: "u-other",
    createdAt: "2025-04-01T12:00:00.000Z",
    url: `https://view/${id}`,
    ...overrides,
  };
}

const button = (name: string) => screen.getByRole("button", { name });

async function open(detail = planting()) {
  getPlanting.mockResolvedValue(detail);
  await render(<PlantingPhotosScreen plantingId="p-1" />);
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("PlantingPhotosScreen", () => {
  it("shows every photo of the planting, under its name", async () => {
    listPlantingPhotos.mockResolvedValue({
      items: Array.from({ length: 9 }, (_, i) => photo(`ph-${i}`)),
      nextCursor: null,
    });
    await open();

    expect(screen.getByRole("header", { name: "Tomato (Roma)" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Open Photo/ })).toHaveLength(9);
    expect(screen.queryByText(/^\+\d/)).toBeNull();
  });

  it("loads more photos when asked", async () => {
    listPlantingPhotos
      .mockResolvedValueOnce({ items: [photo("ph-1")], nextCursor: "next" })
      .mockResolvedValueOnce({ items: [photo("ph-2")], nextCursor: null });
    await open();

    await fireEvent.press(button("Show more photos"));
    await act(async () => {});

    expect(listPlantingPhotos).toHaveBeenLastCalledWith("p-1", { cursor: "next" });
    expect(screen.getAllByRole("button", { name: /^Open Photo/ })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Show more photos" })).toBeNull();
  });

  it("lets an editor delete any photo from its full-size view", async () => {
    listPlantingPhotos.mockResolvedValue({ items: [photo("ph-1")], nextCursor: null });
    deletePlantingPhoto.mockResolvedValue(undefined);
    await open(planting(["view", "edit_planting"]));

    await fireEvent.press(button("Open Photo 1"));
    await fireEvent.press(button("Delete Photo 1"));
    listPlantingPhotos.mockResolvedValue({ items: [], nextCursor: null });
    await fireEvent.press(button("Yes, delete Photo 1"));
    await act(async () => {});

    expect(deletePlantingPhoto).toHaveBeenCalledWith("ph-1");
    expect(screen.getByText("No photos yet.")).toBeTruthy();
  });

  it("lets others delete only the photos they added", async () => {
    listPlantingPhotos.mockResolvedValue({
      items: [photo("ph-1", { uploadedByUserId: "u-me" }), photo("ph-2")],
      nextCursor: null,
    });
    await open();

    await fireEvent.press(button("Open Photo 1"));
    expect(button("Delete Photo 1")).toBeTruthy();
    await fireEvent.press(button("Close"));

    await fireEvent.press(button("Open Photo 2"));
    expect(screen.queryByRole("button", { name: "Delete Photo 2" })).toBeNull();
  });

  it("offers to try again when the planting can't be loaded", async () => {
    getPlanting.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    listPlantingPhotos.mockResolvedValue({ items: [], nextCursor: null });
    await render(<PlantingPhotosScreen plantingId="p-1" />);
    await act(async () => {});

    expect(screen.getByText("Can't reach the server.")).toBeTruthy();
  });
});
