import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as milestonesApi from "@/features/milestones/api";
import * as observationsApi from "@/features/observations/api";
import type { GrowthObservation } from "@/features/observations/types";
import { bedFlashKey, takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";

import * as api from "./api";
import { choosePhoto } from "./photo-picker";
import { PlantingScreen } from "./planting-screen";
import type { PlantingDetail, PlantingPhoto } from "./types";

jest.mock("./api");
jest.mock("@/features/observations/api");
jest.mock("@/features/milestones/api");
jest.mock("./photo-picker");
jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return { Image: View };
});
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { user: { id: "u-me" } } }),
}));
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockPush = jest.fn();
let mockCanGoBack = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    back: mockBack,
    push: mockPush,
    canGoBack: () => mockCanGoBack,
  }),
  useFocusEffect: jest.fn(),
}));

const getPlanting = jest.mocked(api.getPlanting);
const deletePlanting = jest.mocked(api.deletePlanting);
const updatePlanting = jest.mocked(api.updatePlanting);
const listPlantingPhotos = jest.mocked(api.listPlantingPhotos);
const uploadPlantingPhoto = jest.mocked(api.uploadPlantingPhoto);
const choose = jest.mocked(choosePhoto);
const listObservations = jest.mocked(observationsApi.listObservations);
const listMilestones = jest.mocked(milestonesApi.listMilestones);

function planting(overrides: Partial<PlantingDetail> = {}): PlantingDetail {
  return {
    id: "p-1",
    gardenBedId: "b-1",
    cropName: "Tomato",
    variety: "Cherokee Purple",
    cropCategory: "fruiting" as const,
    plantingMethod: "seed" as const,
    plantedAt: "2025-03-15T12:00:00.000Z",
    initialQuantity: "30",
    initialQuantityUnit: "seeds",
    notes: "Late blight mid-season.",
    gridRow: 1,
    gridColumn: 1,
    status: "active",
    endedAt: null,
    createdByUserId: "u-1",
    createdAt: "2025-03-15T12:00:00.000Z",
    updatedAt: "2025-03-15T12:00:00.000Z",
    capabilities: ["view"],
    ...overrides,
  };
}

function photo(overrides: Partial<PlantingPhoto> = {}): PlantingPhoto {
  return {
    id: "ph-1",
    plantingId: "p-1",
    caption: "First fruit",
    mediaType: "image/jpeg",
    uploadedByUserId: "u-other",
    createdAt: "2025-04-01T12:00:00.000Z",
    url: "https://view/1",
    ...overrides,
  };
}

function observation(overrides: Partial<GrowthObservation> = {}): GrowthObservation {
  return {
    id: "o-1",
    plantingId: "p-1",
    observedAt: "2025-04-14T09:30:00.000Z",
    notes: "Healthy growth",
    recordedByUserId: "u-other",
    createdAt: "2025-04-14T09:31:00.000Z",
    updatedAt: "2025-04-14T09:31:00.000Z",
    measurements: [
      { id: "m-1", metricName: "height", value: "18", unit: "cm" },
      { id: "m-2", metricName: "leaf count", value: "11", unit: "count" },
    ],
    photos: [],
    ...overrides,
  };
}

const editor = ["view", "edit_planting", "upload_photo"];

async function show(
  detail: PlantingDetail,
  photos: PlantingPhoto[] = [],
  observations: GrowthObservation[] = [],
) {
  getPlanting.mockResolvedValue(detail);
  listPlantingPhotos.mockResolvedValue({ items: photos, nextCursor: null });
  listObservations.mockResolvedValue({ items: observations, nextCursor: null });
  listMilestones.mockResolvedValue({
    stages: [{ stage: "planted", markedByHand: false, milestone: null }],
    celebrate: null,
  });
  await render(<PlantingScreen plantingId="p-1" />);
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  takeFlash(bedFlashKey("b-1"));
});

describe("PlantingScreen", () => {
  it("shows the planting to someone who can only view, photos included", async () => {
    await show(planting(), [photo()]);

    expect(screen.getByRole("header", { name: "Tomato (Cherokee Purple)" })).toBeTruthy();
    expect(screen.getByText("Mar 15, 2025")).toBeTruthy();
    expect(screen.getByText("30 seeds")).toBeTruthy();
    expect(screen.getByText("Fruiting crops")).toBeTruthy();
    expect(screen.getByText("Seed")).toBeTruthy();
    expect(screen.getByText("Late blight mid-season.")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Growth stages" })).toBeTruthy();
    expect(screen.getByText("To come. Reached when the planting is added.")).toBeTruthy();
    expect(listMilestones).toHaveBeenCalledWith("p-1");
    expect(screen.getByText("First fruit")).toBeTruthy();
    expect(getPlanting).toHaveBeenCalledWith("p-1");
  });

  it("offers no changes to someone who can only view", async () => {
    await show(planting(), [photo()]);

    expect(screen.queryByRole("button", { name: "Edit planting" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete planting" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Choose photo" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Delete photo/ })).toBeNull();
  });

  it("lets an editor edit the planting and delete any photo", async () => {
    await show(planting({ capabilities: editor }), [photo()]);

    await fireEvent.press(screen.getByRole("button", { name: "Edit planting" }));

    expect(mockPush).toHaveBeenCalledWith("/plantings/p-1/edit");
    expect(screen.getByRole("button", { name: "Delete photo 1" })).toBeTruthy();
  });

  it("lets someone delete a photo they added, even without editing the planting", async () => {
    await show(planting({ capabilities: ["view", "upload_photo"] }), [
      photo({ id: "mine", uploadedByUserId: "u-me" }),
      photo({ id: "theirs", caption: "Theirs" }),
    ]);

    expect(screen.getByRole("button", { name: "Delete photo 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete photo 2" })).toBeNull();
  });

  it("adds a photo for someone with upload_photo, then shows the list again", async () => {
    choose.mockResolvedValue({
      uri: "file:///a.jpg",
      filename: "a.jpg",
      mediaType: "image/jpeg",
      byteSize: 10,
    });
    await show(planting({ capabilities: ["view", "upload_photo"] }));

    await fireEvent.press(screen.getByRole("button", { name: "Choose photo" }));
    await act(async () => {});

    expect(uploadPlantingPhoto).toHaveBeenCalledWith(
      "p-1",
      expect.objectContaining({ uri: "file:///a.jpg" }),
    );
    expect(listPlantingPhotos).toHaveBeenCalledTimes(2);
  });

  it("says nothing when the person closes the photo picker without choosing", async () => {
    choose.mockResolvedValue(undefined);
    await show(planting({ capabilities: ["view", "upload_photo"] }));

    await fireEvent.press(screen.getByRole("button", { name: "Choose photo" }));
    await act(async () => {});

    expect(uploadPlantingPhoto).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains a photo that couldn't be added", async () => {
    choose.mockResolvedValue({
      uri: "file:///a.jpg",
      filename: "a.jpg",
      mediaType: "image/jpeg",
      byteSize: 10,
    });
    uploadPlantingPhoto.mockRejectedValue(new Error("The photo couldn't be uploaded."));
    await show(planting({ capabilities: ["view", "upload_photo"] }));

    await fireEvent.press(screen.getByRole("button", { name: "Choose photo" }));

    expect(await screen.findByText("The photo couldn't be uploaded.")).toBeTruthy();
  });

  it("deletes the planting only after confirming, then goes back to the bed with a message", async () => {
    deletePlanting.mockResolvedValue(undefined);
    await show(planting({ capabilities: editor }));

    await fireEvent.press(screen.getByRole("button", { name: "Delete planting" }));
    expect(deletePlanting).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete Tomato" }));

    expect(deletePlanting).toHaveBeenCalledWith("p-1");
    expect(mockBack).toHaveBeenCalled();
    expect(takeFlash(bedFlashKey("b-1"))).toBe("Planting deleted.");
  });

  it("opens the bed after deleting when there's nothing to go back to", async () => {
    mockCanGoBack = false;
    deletePlanting.mockResolvedValue(undefined);
    await show(planting({ capabilities: editor }));

    await fireEvent.press(screen.getByRole("button", { name: "Delete planting" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete Tomato" }));

    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-1");
  });

  it("keeps the planting, with the reason, when deleting fails", async () => {
    deletePlanting.mockRejectedValue(new ApiError(403, "You can't delete this planting."));
    await show(planting({ capabilities: editor }));

    await fireEvent.press(screen.getByRole("button", { name: "Delete planting" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete Tomato" }));

    expect(await screen.findByText("You can't delete this planting.")).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    expect(takeFlash(bedFlashKey("b-1"))).toBeUndefined();
  });

  it("gives the reason when the planting can't be loaded", async () => {
    getPlanting.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    await render(<PlantingScreen plantingId="p-1" />);

    expect(await screen.findByText("Can't reach the server.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("says when the planting is gone or out of reach, with a way back", async () => {
    getPlanting.mockRejectedValue(new ApiError(404, "Planting not found."));
    await render(<PlantingScreen plantingId="p-1" />);

    expect(await screen.findByText("Planting not found.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go back" })).toBeTruthy();
  });
});

describe("PlantingScreen: where it is and finishing it", () => {
  it("says which spot it's in and that it's growing", async () => {
    await show(planting({ gridRow: 2, gridColumn: 3 }));

    expect(screen.getByText("Row 2, column 3")).toBeTruthy();
    expect(screen.getByText("Growing")).toBeTruthy();
  });

  it("can be marked as finished by someone who can edit it", async () => {
    updatePlanting.mockResolvedValue(planting({ capabilities: editor, status: "completed" }));
    await show(planting({ capabilities: editor }));

    await fireEvent.press(screen.getByRole("button", { name: "Mark as finished" }));

    expect(updatePlanting).toHaveBeenCalledWith("p-1", { status: "completed" });
  });

  it("can be reopened, and says why when its spot has been taken", async () => {
    updatePlanting.mockRejectedValue(new ApiError(409, "That spot already has a planting."));
    await show(
      planting({ capabilities: editor, status: "completed", endedAt: "2026-06-01T00:00:00.000Z" }),
    );

    expect(screen.getByText("Finished")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reopen planting" }));

    expect(updatePlanting).toHaveBeenCalledWith("p-1", { status: "active" });
    expect(await screen.findByText("That spot already has a planting.")).toBeTruthy();
  });

  it("offers neither to someone who can only view", async () => {
    await show(planting());

    expect(screen.queryByRole("button", { name: "Mark as finished" })).toBeNull();
  });
});

describe("PlantingScreen observations", () => {
  it("lists them with their measurements and notes", async () => {
    await show(planting(), [], [observation()]);

    expect(listObservations).toHaveBeenCalledWith("p-1", { cursor: undefined });
    expect(screen.getByText("Height: 18 cm")).toBeTruthy();
    expect(screen.getByText("Leaf count: 11")).toBeTruthy();
    expect(screen.getByText("Healthy growth")).toBeTruthy();
  });

  it("says when there are none", async () => {
    await show(planting());

    expect(screen.getByText("No observations yet.")).toBeTruthy();
  });

  it("shows an observation's photos, and says when one can't be found", async () => {
    await show(
      planting(),
      [],
      [
        observation({
          photos: [
            {
              id: "ph-a",
              caption: null,
              createdAt: "",
              mediaType: "image/png",
              uploadedByUserId: "u",
              url: "https://view/a",
            },
            {
              id: "ph-b",
              caption: null,
              createdAt: "",
              mediaType: "image/png",
              uploadedByUserId: "u",
              url: null,
            },
          ],
        }),
      ],
    );

    expect(screen.getByLabelText("Observation photo 1")).toBeTruthy();
    expect(screen.getByText("Not available")).toBeTruthy();
  });

  it("lets someone with add_observation add one", async () => {
    await show(planting({ capabilities: ["view", "add_observation"] }));

    await fireEvent.press(screen.getByRole("button", { name: "Add observation" }));

    expect(mockPush).toHaveBeenCalledWith("/plantings/p-1/observations/new");
  });

  it("offers no way to add one to someone who can only view", async () => {
    await show(planting());

    expect(screen.queryByRole("button", { name: "Add observation" })).toBeNull();
  });
});
