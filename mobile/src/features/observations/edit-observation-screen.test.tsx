import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as plantingsApi from "@/features/plantings/api";
import type { PlantingDetail } from "@/features/plantings/types";
import { plantingFlashKey, takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";

import * as api from "./api";
import { EditObservationScreen } from "./edit-observation-screen";
import type { GrowthObservation, ObservationPhoto } from "./types";

jest.mock("./api");
jest.mock("@/features/plantings/api");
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
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, back: mockBack, canGoBack: () => true }),
}));

const getObservation = jest.mocked(api.getObservation);
const updateObservation = jest.mocked(api.updateObservation);
const deleteObservation = jest.mocked(api.deleteObservation);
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

function photo(overrides: Partial<ObservationPhoto> = {}): ObservationPhoto {
  return {
    id: "ph-1",
    caption: null,
    createdAt: "2026-04-14T09:30:00.000Z",
    mediaType: "image/png",
    uploadedByUserId: "u-other",
    url: "https://view/1",
    ...overrides,
  };
}

// 9:30 in the test's time zone, as the form shows it.
const OBSERVED_AT = new Date(2026, 3, 14, 9, 30).toISOString();

function observation(overrides: Partial<GrowthObservation> = {}): GrowthObservation {
  return {
    id: "o-1",
    plantingId: "p-1",
    observedAt: OBSERVED_AT,
    notes: "Healthy",
    recordedByUserId: "u-other",
    createdAt: OBSERVED_AT,
    updatedAt: OBSERVED_AT,
    measurements: [{ id: "m-1", metricName: "height", value: "18", unit: "cm" }],
    photos: [],
    ...overrides,
  };
}

const button = (name: string) => screen.getByRole("button", { name });

async function open(saved = observation(), detail = planting()) {
  getObservation.mockResolvedValue(saved);
  getPlanting.mockResolvedValue(detail);
  await render(<EditObservationScreen observationId="o-1" />);
  await act(async () => {});
}

async function save() {
  await fireEvent.press(button("Save changes"));
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("EditObservationScreen", () => {
  it("opens with the observation filled in, under its planting", async () => {
    await open();

    expect(getObservation).toHaveBeenCalledWith("o-1");
    expect(getPlanting).toHaveBeenCalledWith("p-1");
    expect(screen.getByRole("header", { name: "Tomato (Roma)" })).toBeTruthy();
    expect(screen.getByLabelText("Date").props.value).toBe("2026-04-14");
    expect(screen.getByLabelText("Time").props.value).toBe("09:30");
    expect(screen.getByLabelText("Height").props.value).toBe("18");
    expect(screen.getByLabelText("Notes").props.value).toBe("Healthy");
  });

  it("sends only what changed, then says so", async () => {
    updateObservation.mockResolvedValue(observation({ notes: "Wilting" }));
    await open();

    await fireEvent.changeText(screen.getByLabelText("Notes"), "Wilting");
    await save();

    expect(updateObservation).toHaveBeenCalledWith("o-1", { notes: "Wilting" });
    expect(screen.getByText("Changes saved.")).toBeTruthy();
  });

  it("sends every measurement when one changes", async () => {
    updateObservation.mockResolvedValue(observation());
    await open();

    await fireEvent.changeText(screen.getByLabelText("Height"), "21");
    await save();

    expect(updateObservation).toHaveBeenCalledWith("o-1", {
      measurements: [{ metricName: "height", value: "21", unit: "cm" }],
    });
  });

  it("lets an observation with a photo drop its notes and measurements", async () => {
    updateObservation.mockResolvedValue(observation());
    await open(observation({ photos: [photo()] }));

    await fireEvent.changeText(screen.getByLabelText("Notes"), "");
    await fireEvent.press(button("Remove height"));
    await save();

    expect(updateObservation).toHaveBeenCalledWith("o-1", { notes: null, measurements: [] });
  });

  it("asks for something to record when nothing would be left", async () => {
    await open();

    await fireEvent.changeText(screen.getByLabelText("Notes"), "");
    await fireEvent.press(button("Remove height"));
    await save();

    expect(screen.getByText("Add notes, a measurement, or a photo.")).toBeTruthy();
    expect(updateObservation).not.toHaveBeenCalled();
  });

  it("deletes a photo from its full-size view", async () => {
    deletePhoto.mockResolvedValue(undefined);
    await open(observation({ photos: [photo(), photo({ id: "ph-2" })] }));

    await fireEvent.press(button("Open Observation photo 1"));
    await fireEvent.press(button("Delete Observation photo 1"));
    await fireEvent.press(button("Yes, delete Observation photo 1"));
    await act(async () => {});

    expect(deletePhoto).toHaveBeenCalledWith("ph-1");
    expect(screen.getAllByRole("button", { name: /^Open Observation photo/ })).toHaveLength(1);
  });

  it("tells someone who may not change it", async () => {
    await open(observation(), planting(["view", "add_observation"]));

    expect(screen.getByText("You don't have permission to change this observation.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  });

  it("offers to try again when the observation can't be loaded", async () => {
    getObservation.mockRejectedValue(new ApiError(404, "Observation not found."));
    await render(<EditObservationScreen observationId="o-1" />);
    await act(async () => {});

    expect(screen.getByText("Observation not found.")).toBeTruthy();
  });

  describe("deleting the observation", () => {
    it("deletes it after a confirmation, then goes back to the planting saying so", async () => {
      deleteObservation.mockResolvedValue(undefined);
      await open();

      await fireEvent.press(button("Delete observation"));
      expect(deleteObservation).not.toHaveBeenCalled();
      await fireEvent.press(button("Yes, delete observation"));
      await act(async () => {});

      expect(deleteObservation).toHaveBeenCalledWith("o-1");
      expect(takeFlash(plantingFlashKey("p-1"))).toBe("Observation deleted.");
      expect(mockBack).toHaveBeenCalled();
    });

    it("keeps it when cancelled", async () => {
      await open();

      await fireEvent.press(button("Delete observation"));
      await fireEvent.press(button("Don't delete observation"));

      expect(deleteObservation).not.toHaveBeenCalled();
      expect(button("Delete observation")).toBeTruthy();
    });

    it("says why when deleting fails, and stays", async () => {
      deleteObservation.mockRejectedValue(
        new ApiError(403, "You do not have permission to delete this observation."),
      );
      await open();

      await fireEvent.press(button("Delete observation"));
      await fireEvent.press(button("Yes, delete observation"));
      await act(async () => {});

      expect(
        screen.getByText("You do not have permission to delete this observation."),
      ).toBeTruthy();
      expect(mockBack).not.toHaveBeenCalled();
    });
  });
});
