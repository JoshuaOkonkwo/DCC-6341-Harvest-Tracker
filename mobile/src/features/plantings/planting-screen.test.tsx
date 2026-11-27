import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as harvestsApi from "@/features/harvests/api";
import type { Harvest } from "@/features/harvests/types";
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
jest.mock("@/features/harvests/api");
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
const deletePlantingPhoto = jest.mocked(api.deletePlantingPhoto);
const uploadPlantingPhoto = jest.mocked(api.uploadPlantingPhoto);
const choose = jest.mocked(choosePhoto);
const listObservations = jest.mocked(observationsApi.listObservations);
const listHarvests = jest.mocked(harvestsApi.listHarvests);
const deleteHarvest = jest.mocked(harvestsApi.deleteHarvest);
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

function harvest(overrides: Partial<Harvest> = {}): Harvest {
  return {
    id: "h-1",
    plantingId: "p-1",
    harvestedAt: "2025-06-10T12:00:00.000Z",
    yieldQuantity: "3",
    yieldUnit: "lb",
    destination: "Cafeteria",
    notes: "First pick",
    recordedByUserId: "u-other",
    createdAt: "2025-06-10T15:00:00.000Z",
    updatedAt: "2025-06-10T15:00:00.000Z",
    photos: [],
    ...overrides,
  };
}

const editor = ["view", "edit_planting", "upload_photo"];

async function show(
  detail: PlantingDetail,
  photos: PlantingPhoto[] = [],
  observations: GrowthObservation[] = [],
  harvests: Harvest[] = [],
) {
  getPlanting.mockResolvedValue(detail);
  listPlantingPhotos.mockResolvedValue({ items: photos, nextCursor: null });
  listObservations.mockResolvedValue({ items: observations, nextCursor: null });
  listHarvests.mockResolvedValue({ items: harvests, nextCursor: null });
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
    expect(screen.getByText("Added with the planting")).toBeTruthy();
    expect(listMilestones).toHaveBeenCalledWith("p-1");
    expect(getPlanting).toHaveBeenCalledWith("p-1");

    await fireEvent.press(screen.getByRole("button", { name: "Open First fruit" }));
    expect(screen.getByText("First fruit")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete First fruit" })).toBeNull();
  });

  it("previews three rows of photos, the last saying how many more, which opens them all", async () => {
    await show(
      planting(),
      Array.from({ length: 11 }, (_, i) => photo({ id: `ph-${i}`, caption: null })),
    );

    expect(screen.getAllByRole("button", { name: /^Open Photo/ })).toHaveLength(8);
    expect(screen.getByText("+3")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Show all 11 photos" }));

    expect(mockPush).toHaveBeenCalledWith("/plantings/p-1/photos");
  });

  it("shows every photo when they fit in the preview", async () => {
    await show(
      planting(),
      Array.from({ length: 9 }, (_, i) => photo({ id: `ph-${i}`, caption: null })),
    );

    expect(screen.getAllByRole("button", { name: /^Open Photo/ })).toHaveLength(9);
    expect(screen.queryByText(/^\+\d/)).toBeNull();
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
    await fireEvent.press(screen.getByRole("button", { name: "Open First fruit" }));
    expect(screen.getByRole("button", { name: "Delete First fruit" })).toBeTruthy();
  });

  it("lets someone delete a photo they added, even without editing the planting", async () => {
    await show(planting({ capabilities: ["view", "upload_photo"] }), [
      photo({ id: "mine", uploadedByUserId: "u-me" }),
      photo({ id: "theirs", caption: "Theirs" }),
    ]);

    await fireEvent.press(screen.getByRole("button", { name: "Open First fruit" }));
    expect(screen.getByRole("button", { name: "Delete First fruit" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));

    await fireEvent.press(screen.getByRole("button", { name: "Open Theirs" }));
    expect(screen.queryByRole("button", { name: "Delete Theirs" })).toBeNull();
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

    expect(screen.getByText("B3")).toBeTruthy();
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
    expect(screen.getByText("Height")).toBeTruthy();
    expect(screen.getByText("18 cm")).toBeTruthy();
    expect(screen.getByText("Leaf count")).toBeTruthy();
    expect(screen.getByText("11")).toBeTruthy();
    expect(screen.getByText("Healthy growth")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("shows up to three measurements, and folds more behind a button", async () => {
    const measurements = ["height", "width", "stem width", "leaf count", "fruit count"].map(
      (metricName, i) => ({ id: `m-${i}`, metricName, value: `${i + 1}`, unit: "cm" }),
    );
    await show(planting(), [], [observation({ measurements })]);

    expect(screen.getByText("Stem width")).toBeTruthy();
    expect(screen.queryByText("Leaf count")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Show all 5 measurements" }));

    expect(screen.getByText("Fruit count")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Show less" }));
    expect(screen.queryByText("Fruit count")).toBeNull();
  });

  it("shows three measurements whole", async () => {
    const measurements = ["height", "width", "stem width"].map((metricName, i) => ({
      id: `m-${i}`,
      metricName,
      value: `${i + 1}`,
      unit: "cm",
    }));
    await show(planting(), [], [observation({ measurements })]);

    expect(screen.getByText("Stem width")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Show all .* measurements$/ })).toBeNull();
  });

  it("cuts long notes short, with More to read the rest", async () => {
    const notes = "Leaves yellowing at the base. ".repeat(8).trim();
    await show(planting(), [], [observation({ notes })]);

    expect(screen.getByText(notes).props.numberOfLines).toBe(3);
    await fireEvent.press(screen.getByRole("button", { name: "Show more" }));

    expect(screen.getByText(notes).props.numberOfLines).toBeUndefined();
    expect(screen.getByRole("button", { name: "Show less" })).toBeTruthy();
  });

  it("shows photos on one line, the last place saying how many more", async () => {
    const shared = { caption: null, createdAt: "", mediaType: "image/png", uploadedByUserId: "u" };
    await show(
      planting(),
      [],
      [
        observation({
          photos: Array.from({ length: 6 }, (_, i) => ({
            id: `ph-${i}`,
            ...shared,
            url: `https://view/${i}`,
          })),
        }),
      ],
    );

    expect(screen.getAllByRole("button", { name: /^Open Observation photo/ })).toHaveLength(3);
    await fireEvent.press(screen.getByRole("button", { name: "Show all 6 photos" }));

    // "+N" opens a page of them all; only a photo opens the full-size view.
    expect(screen.getByRole("header", { name: "Observation photos" })).toBeTruthy();
    expect(screen.queryByText(/ of 6$/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Open Observation photo 5" }));
    expect(screen.getByText("5 of 6")).toBeTruthy();
  });

  it("lets someone delete a photo they added to an observation", async () => {
    const shared = { caption: null, createdAt: "", mediaType: "image/png", url: "https://view/a" };
    deletePlantingPhoto.mockResolvedValue(undefined);
    await show(
      planting(),
      [],
      [
        observation({
          photos: [
            { id: "ph-mine", ...shared, uploadedByUserId: "u-me" },
            { id: "ph-theirs", ...shared, uploadedByUserId: "u-other" },
          ],
        }),
      ],
    );

    await fireEvent.press(screen.getByRole("button", { name: "Open Observation photo 2" }));
    expect(screen.queryByRole("button", { name: "Delete Observation photo 2" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));

    await fireEvent.press(screen.getByRole("button", { name: "Open Observation photo 1" }));
    await fireEvent.press(screen.getByRole("button", { name: "Delete Observation photo 1" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete Observation photo 1" }));
    await act(async () => {});

    expect(deletePlantingPhoto).toHaveBeenCalledWith("ph-mine");
    expect(listObservations).toHaveBeenCalledTimes(2);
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

    expect(screen.getByRole("button", { name: "Open Observation photo 1" })).toBeTruthy();
    expect(screen.getByText("Not available")).toBeTruthy();
  });

  it("lets an editor edit or delete any observation, after a confirmation", async () => {
    const deleteObservation = jest.mocked(observationsApi.deleteObservation);
    deleteObservation.mockResolvedValue(undefined);
    await show(planting({ capabilities: editor }), [], [observation()]);
    const when = "Apr 14, 2025";

    await fireEvent.press(
      screen.getByRole("button", { name: new RegExp(`^Edit the observation from ${when}`) }),
    );
    expect(mockPush).toHaveBeenCalledWith("/observations/o-1/edit");

    await fireEvent.press(
      screen.getByRole("button", { name: new RegExp(`^Delete the observation from ${when}`) }),
    );
    expect(deleteObservation).not.toHaveBeenCalled();
    await fireEvent.press(
      screen.getByRole("button", { name: new RegExp(`^Yes, delete the observation from ${when}`) }),
    );
    await act(async () => {});

    expect(deleteObservation).toHaveBeenCalledWith("o-1");
    expect(screen.getByText("Observation deleted.")).toBeTruthy();
  });

  it("lets someone change only the observations they recorded", async () => {
    await show(
      planting({ capabilities: ["view", "add_observation"] }),
      [],
      [
        observation({ id: "o-mine", recordedByUserId: "u-me" }),
        observation({ id: "o-theirs", observedAt: "2025-04-15T09:30:00.000Z" }),
      ],
    );

    expect(screen.getAllByRole("button", { name: /^Edit the observation/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^Delete the observation/ })).toHaveLength(1);
  });

  it("offers no changes to someone who can only view", async () => {
    await show(planting(), [], [observation()]);

    expect(screen.queryByRole("button", { name: /^Edit the observation/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Delete the observation/ })).toBeNull();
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

describe("PlantingScreen harvests", () => {
  it("lists them with their date, amount, destination, and notes", async () => {
    await show(planting(), [], [], [harvest()]);

    expect(listHarvests).toHaveBeenCalledWith("p-1", { cursor: undefined });
    expect(screen.getByRole("header", { name: "Jun 10, 2025" })).toBeTruthy();
    expect(screen.getByText("3 lb")).toBeTruthy();
    expect(screen.getByText("Went to: Cafeteria")).toBeTruthy();
    expect(screen.getByText("First pick")).toBeTruthy();
  });

  it("leaves out a destination and notes that weren't given", async () => {
    await show(planting(), [], [], [harvest({ destination: null, notes: null })]);

    expect(screen.getByText("3 lb")).toBeTruthy();
    expect(screen.queryByText(/Went to/)).toBeNull();
  });

  it("says when there are none", async () => {
    await show(planting());

    expect(screen.getByText("No harvests yet.")).toBeTruthy();
  });

  it("shows a harvest's photos, and says when one can't be found", async () => {
    const shared = { caption: null, createdAt: "", mediaType: "image/png", uploadedByUserId: "u" };
    await show(
      planting(),
      [],
      [],
      [
        harvest({
          photos: [
            { id: "ph-a", ...shared, url: "https://view/a" },
            { id: "ph-b", ...shared, url: null },
          ],
        }),
      ],
    );

    expect(screen.getByRole("button", { name: "Open Harvest photo 1" })).toBeTruthy();
    expect(screen.getByText("Not available")).toBeTruthy();
  });

  it("lets someone with add_harvest record one", async () => {
    await show(planting({ capabilities: ["view", "add_harvest"] }));

    await fireEvent.press(screen.getByRole("button", { name: "Record harvest" }));

    expect(mockPush).toHaveBeenCalledWith("/plantings/p-1/harvests/new");
  });

  it("still lets them record one on a finished planting", async () => {
    await show(
      planting({
        status: "completed",
        endedAt: "2025-07-01T12:00:00.000Z",
        capabilities: ["view", "add_harvest"],
      }),
    );

    expect(screen.getByRole("button", { name: "Record harvest" })).toBeTruthy();
  });

  it("offers no way to record one to someone who can only view", async () => {
    await show(planting());

    expect(screen.queryByRole("button", { name: "Record harvest" })).toBeNull();
  });
});

describe("PlantingScreen changing harvests", () => {
  const otherPersons = harvest({ id: "h-other", recordedByUserId: "u-other" });
  const mine = harvest({
    id: "h-mine",
    harvestedAt: "2025-06-18T12:00:00.000Z",
    recordedByUserId: "u-me",
  });

  it("lets someone with edit_planting edit or delete any harvest", async () => {
    await show(planting({ capabilities: ["view", "edit_planting"] }), [], [], [otherPersons]);

    await fireEvent.press(screen.getByRole("button", { name: "Edit the harvest on Jun 10, 2025" }));

    expect(mockPush).toHaveBeenCalledWith("/harvests/h-other/edit");
    expect(screen.getByRole("button", { name: "Delete the harvest on Jun 10, 2025" })).toBeTruthy();
  });

  it("lets someone without edit_planting change only the harvests they recorded", async () => {
    await show(planting({ capabilities: ["view", "add_harvest"] }), [], [], [mine, otherPersons]);

    expect(screen.getByRole("button", { name: "Edit the harvest on Jun 18, 2025" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit the harvest on Jun 10, 2025" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete the harvest on Jun 10, 2025" })).toBeNull();
  });

  it("offers neither to someone who can only view", async () => {
    await show(planting(), [], [], [otherPersons]);

    expect(screen.queryByRole("button", { name: /Edit the harvest/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Delete the harvest/ })).toBeNull();
  });

  it("deletes a harvest after a confirmation, and says so", async () => {
    deleteHarvest.mockResolvedValue(undefined);
    await show(planting({ capabilities: ["view", "edit_planting"] }), [], [], [otherPersons]);

    await fireEvent.press(
      screen.getByRole("button", { name: "Delete the harvest on Jun 10, 2025" }),
    );
    expect(deleteHarvest).not.toHaveBeenCalled();
    expect(screen.getByText(/Delete the harvest of 3 lb on Jun 10, 2025\?/)).toBeTruthy();
    listHarvests.mockResolvedValue({ items: [], nextCursor: null });
    await fireEvent.press(
      screen.getByRole("button", { name: "Yes, delete the harvest on Jun 10, 2025" }),
    );
    await act(async () => {});

    expect(deleteHarvest).toHaveBeenCalledWith("h-other");
    expect(screen.getByText("Harvest deleted.")).toBeTruthy();
    // The harvest stages may have changed, so the growth stages load again.
    expect(listMilestones).toHaveBeenCalledTimes(2);
    expect(screen.getByText("No harvests yet.")).toBeTruthy();
  });

  it("keeps the harvest when deleting is cancelled", async () => {
    await show(planting({ capabilities: ["view", "edit_planting"] }), [], [], [otherPersons]);

    await fireEvent.press(
      screen.getByRole("button", { name: "Delete the harvest on Jun 10, 2025" }),
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Cancel deleting the harvest on Jun 10, 2025" }),
    );

    expect(deleteHarvest).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Edit the harvest on Jun 10, 2025" })).toBeTruthy();
  });

  it("says why a delete failed, and keeps the harvest", async () => {
    deleteHarvest.mockRejectedValue(
      new ApiError(403, "You do not have permission to delete this harvest."),
    );
    await show(planting({ capabilities: ["view", "edit_planting"] }), [], [], [otherPersons]);

    await fireEvent.press(
      screen.getByRole("button", { name: "Delete the harvest on Jun 10, 2025" }),
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Yes, delete the harvest on Jun 10, 2025" }),
    );
    await act(async () => {});

    expect(screen.getByText("You do not have permission to delete this harvest.")).toBeTruthy();
    expect(screen.getByText("3 lb")).toBeTruthy();
  });
});
