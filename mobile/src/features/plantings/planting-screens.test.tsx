import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { showToast } from "@/components/ui/toast";
import { bedFlashKey, takeFlash } from "@/hooks/use-flash";

import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { EditPlantingScreen } from "./edit-planting-screen";
import { NewPlantingScreen } from "./new-planting-screen";
import { choosePhoto, takePhoto, type PickedPhoto } from "./photo-picker";
import { BedPlantings } from "./bed-plantings";
import type { PlantingDetail, PlantingPhoto } from "./types";
import * as unitsApi from "./units-api";

jest.mock("./api");
jest.mock("./units-api");
jest.mock("@/components/ui/toast", () => ({ showToast: jest.fn() }));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("./photo-picker");
jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return { Image: View };
});
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockPush = jest.fn();
const mockDismissTo = jest.fn();
let mockCanGoBack = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    back: mockBack,
    push: mockPush,
    dismissTo: mockDismissTo,
    canGoBack: () => mockCanGoBack,
  }),
  useFocusEffect: jest.fn(),
}));

const createPlanting = jest.mocked(api.createPlanting);
const getPlanting = jest.mocked(api.getPlanting);
const updatePlanting = jest.mocked(api.updatePlanting);
const uploadPlantingPhoto = jest.mocked(api.uploadPlantingPhoto);
const listPlantings = jest.mocked(api.listPlantings);
const movePlantings = jest.mocked(api.movePlantings);
const deletePlanting = jest.mocked(api.deletePlanting);
const listPlantingPhotos = jest.mocked(api.listPlantingPhotos);
const deletePlantingPhoto = jest.mocked(api.deletePlantingPhoto);
const choose = jest.mocked(choosePhoto);
jest.mocked(unitsApi.listUsedUnits).mockResolvedValue({ thisGarden: [], elsewhere: [] });
const take = jest.mocked(takePhoto);

const PHOTO: PickedPhoto = {
  uri: "file:///tomato.png",
  filename: "tomato.png",
  mediaType: "image/png",
  byteSize: 1024,
};

function planting(overrides: Partial<PlantingDetail> = {}): PlantingDetail {
  return {
    id: "p-1",
    gardenBedId: "b-1",
    cropName: "Tomato",
    variety: "Roma",
    cropCategory: "fruiting" as const,
    plantingMethod: "seed" as const,
    plantedAt: "2026-03-15T12:00:00.000Z",
    initialQuantity: "6",
    initialQuantityUnit: "plants",
    notes: null,
    gridRow: 1,
    gridColumn: 1,
    status: "active",
    endedAt: null,
    createdByUserId: "u-1",
    createdAt: "2026-03-15T12:00:00.000Z",
    updatedAt: "2026-03-15T12:00:00.000Z",
    capabilities: ["view", "edit_planting", "upload_photo"],
    ...overrides,
  };
}

function savedPhoto(overrides: Partial<PlantingPhoto> = {}): PlantingPhoto {
  return {
    id: "ph-1",
    plantingId: "p-1",
    caption: null,
    mediaType: "image/png",
    uploadedByUserId: "u-1",
    createdAt: "2026-03-16T12:00:00.000Z",
    url: "https://view/1",
    ...overrides,
  };
}

async function fillRequired() {
  await fireEvent.changeText(screen.getByLabelText("Crop"), " Tomato ");
  await fireEvent.press(screen.getByRole("radio", { name: "Fruiting crops" }));
  await fireEvent.press(screen.getByRole("radio", { name: "Seed" }));
  await fireEvent.changeText(screen.getByLabelText("Date planted"), "2026-03-15");
  await fireEvent.changeText(screen.getByLabelText("Quantity"), "6");
  await fireEvent.press(screen.getByRole("button", { name: "Unit, not chosen" }));
  await fireEvent.press(screen.getByRole("button", { name: "plants" }));
}

const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  createPlanting.mockResolvedValue(planting());
  uploadPlantingPhoto.mockResolvedValue(undefined);
  listPlantingPhotos.mockResolvedValue({ items: [], nextCursor: null });
  listPlantings.mockResolvedValue({ items: [], nextCursor: null });
  getPlanting.mockResolvedValue(planting());
});

describe("NewPlantingScreen", () => {
  it("leaves a message for the bed saying the planting was added", async () => {
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);
    await fillRequired();

    await fireEvent.press(button("Add planting to B3"));

    expect(takeFlash(bedFlashKey("b-1"))).toBe("Planting added.");
  });

  it("adds a planting and goes back to the bed", async () => {
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fillRequired();
    await fireEvent.changeText(screen.getByLabelText("Variety"), "Roma");
    await fireEvent.changeText(screen.getByLabelText("Notes"), "South end");
    await fireEvent.press(button("Add planting to B3"));

    expect(createPlanting).toHaveBeenCalledWith("b-1", {
      cropName: "Tomato",
      variety: "Roma",
      cropCategory: "fruiting",
      plantingMethod: "seed",
      plantedAt: "2026-03-15T12:00:00.000Z",
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      notes: "South end",
      gridRow: 2,
      gridColumn: 3,
    });
    expect(uploadPlantingPhoto).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("opens the bed when there is nothing to go back to", async () => {
    mockCanGoBack = false;
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fillRequired();
    await fireEvent.press(button("Add planting to B3"));

    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-1");
  });

  it("explains missing fields instead of calling the server", async () => {
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fireEvent.press(button("Add planting to B3"));

    expect(screen.getByText("Enter the crop.")).toBeTruthy();
    expect(screen.getByText("Enter the date it was planted.")).toBeTruthy();
    expect(screen.getByText("Enter how much was planted.")).toBeTruthy();
    expect(screen.getByText("Choose a unit, such as seeds or plants.")).toBeTruthy();
    expect(createPlanting).not.toHaveBeenCalled();
  });

  it("stays on the form, with the reason and what was typed, when the server refuses", async () => {
    createPlanting.mockRejectedValue(new Error("You do not have permission."));
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fillRequired();
    await fireEvent.press(button("Add planting to B3"));

    expect(await screen.findByText("You do not have permission.")).toBeTruthy();
    expect(screen.getByLabelText("Crop").props.value).toBe(" Tomato ");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("uploads a chosen photo after saving the planting", async () => {
    choose.mockResolvedValue(PHOTO);
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fillRequired();
    await fireEvent.press(button("Choose photo"));
    expect(await screen.findByLabelText("Chosen photo")).toBeTruthy();
    await fireEvent.press(button("Add planting to B3"));

    expect(uploadPlantingPhoto).toHaveBeenCalledWith("p-1", PHOTO);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("keeps the planting and opens it when only the photo fails", async () => {
    choose.mockResolvedValue(PHOTO);
    uploadPlantingPhoto.mockRejectedValue(new Error("offline"));
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fillRequired();
    await fireEvent.press(button("Choose photo"));
    await screen.findByLabelText("Chosen photo");
    await fireEvent.press(button("Add planting to B3"));

    expect(mockReplace).toHaveBeenCalledWith("/plantings/p-1/edit?photoFailed=1");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("doesn't upload a photo that was removed", async () => {
    take.mockResolvedValue(PHOTO);
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fillRequired();
    await fireEvent.press(button("Take photo"));
    await screen.findByLabelText("Chosen photo");
    await fireEvent.press(button("Remove photo"));
    await fireEvent.press(button("Add planting to B3"));

    expect(uploadPlantingPhoto).not.toHaveBeenCalled();
  });

  it("explains a photo that can't be used, and stays usable", async () => {
    choose.mockRejectedValue(new Error("Choose a JPEG or PNG photo."));
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fireEvent.press(button("Choose photo"));

    expect(await screen.findByText("Choose a JPEG or PNG photo.")).toBeTruthy();
    expect(button("Choose photo")).toBeTruthy();
  });

  it("stays put when the person changes their mind about a photo", async () => {
    choose.mockResolvedValue(undefined);
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    await fireEvent.press(button("Choose photo"));

    expect(screen.queryByLabelText("Chosen photo")).toBeNull();
  });
});

describe("EditPlantingScreen", () => {
  async function showScreen(props: { photoFailed?: boolean } = {}) {
    await render(<EditPlantingScreen plantingId="p-1" {...props} />);
    await screen.findByLabelText("Crop");
    await screen.findByText("No photos yet.");
  }

  describe("deleting the planting", () => {
    it("deletes it after confirming, then goes back past it to the bed with a message", async () => {
      deletePlanting.mockResolvedValue(undefined);
      await showScreen();

      await fireEvent.press(button("Delete planting"));
      expect(deletePlanting).not.toHaveBeenCalled();
      await fireEvent.press(button("Yes, delete planting"));
      await act(async () => {});

      expect(deletePlanting).toHaveBeenCalledWith("p-1");
      expect(takeFlash(bedFlashKey("b-1"))).toBe("Planting deleted.");
      expect(mockDismissTo).toHaveBeenCalledWith("/garden-beds/b-1");
    });

    it("keeps it, with the reason, when deleting fails", async () => {
      deletePlanting.mockRejectedValue(new ApiError(403, "You can't delete this planting."));
      await showScreen();

      await fireEvent.press(button("Delete planting"));
      await fireEvent.press(button("Yes, delete planting"));

      expect(await screen.findByText("You can't delete this planting.")).toBeTruthy();
      expect(mockDismissTo).not.toHaveBeenCalled();
      expect(takeFlash(bedFlashKey("b-1"))).toBeUndefined();
    });

    it("isn't offered to someone who can't edit the planting", async () => {
      getPlanting.mockResolvedValue(planting({ capabilities: ["view", "upload_photo"] }));
      await showScreen();

      expect(screen.queryByRole("button", { name: "Delete planting" })).toBeNull();
    });
  });

  it("shows what is saved", async () => {
    await showScreen();

    expect(screen.getByLabelText("Crop").props.value).toBe("Tomato");
    expect(screen.getByLabelText("Variety").props.value).toBe("Roma");
    expect(screen.getByLabelText("Date planted").props.value).toBe("2026-03-15");
    expect(screen.getByLabelText("Quantity").props.value).toBe("6");
  });

  it("sends only what changed, then goes back to the planting and says so", async () => {
    updatePlanting.mockResolvedValue(planting({ cropName: "Pepper" }));
    await showScreen();

    await fireEvent.changeText(screen.getByLabelText("Crop"), "Pepper");
    await fireEvent.press(button("Save changes"));

    expect(updatePlanting).toHaveBeenCalledWith("p-1", { cropName: "Pepper" });
    expect(mockBack).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith("Changes saved.");
  });

  it("opens the planting when there is nothing to go back to", async () => {
    mockCanGoBack = false;
    updatePlanting.mockResolvedValue(planting({ cropName: "Pepper" }));
    await showScreen();

    await fireEvent.changeText(screen.getByLabelText("Crop"), "Pepper");
    await fireEvent.press(button("Save changes"));

    expect(mockReplace).toHaveBeenCalledWith("/plantings/p-1");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("doesn't call the server when nothing changed, and still goes back", async () => {
    await showScreen();

    await fireEvent.press(button("Save changes"));

    expect(updatePlanting).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
  });

  it("stays, with the reason, when saving fails", async () => {
    updatePlanting.mockRejectedValue(
      new ApiError(409, "A harvest was recorded on 2026-06-10, before that planting date."),
    );
    await showScreen();

    await fireEvent.changeText(screen.getByLabelText("Date planted"), "2026-06-11");
    await fireEvent.press(button("Save changes"));

    expect(
      await screen.findByText("A harvest was recorded on 2026-06-10, before that planting date."),
    ).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it("checks the fields before saving", async () => {
    await showScreen();

    await fireEvent.changeText(screen.getByLabelText("Quantity"), "0");
    await fireEvent.press(button("Save changes"));

    expect(screen.getByText("Enter a number greater than 0, for example 6 or 2.5.")).toBeTruthy();
    expect(updatePlanting).not.toHaveBeenCalled();
  });

  it("adds a photo, then goes back to the planting", async () => {
    choose.mockResolvedValue(PHOTO);
    await showScreen();

    await fireEvent.press(button("Choose photo"));
    await screen.findByLabelText("Chosen photo");
    await fireEvent.press(button("Save changes"));

    expect(uploadPlantingPhoto).toHaveBeenCalledWith("p-1", PHOTO);
    expect(mockBack).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith("Changes saved.");
  });

  it("says the other changes are saved when only the photo fails, and keeps the photo", async () => {
    choose.mockResolvedValue(PHOTO);
    updatePlanting.mockResolvedValue(planting({ cropName: "Pepper" }));
    uploadPlantingPhoto.mockRejectedValue(new Error("Check your connection."));
    await showScreen();

    await fireEvent.changeText(screen.getByLabelText("Crop"), "Pepper");
    await fireEvent.press(button("Choose photo"));
    await screen.findByLabelText("Chosen photo");
    await fireEvent.press(button("Save changes"));

    expect(
      await screen.findByText(
        "Your other changes are saved, but the photo wasn't added. Check your connection.",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Chosen photo")).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("explains a photo that failed while the planting was being created, then opens the planting", async () => {
    choose.mockResolvedValue(PHOTO);
    await showScreen({ photoFailed: true });

    expect(screen.getByText(/The planting was saved, but its photo wasn't added/)).toBeTruthy();

    await fireEvent.press(button("Choose photo"));
    await screen.findByLabelText("Chosen photo");
    await fireEvent.press(button("Save changes"));

    // It replaced the new planting screen, so going back would skip the planting.
    expect(mockReplace).toHaveBeenCalledWith("/plantings/p-1");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("gives the reason when the planting can't be loaded", async () => {
    getPlanting.mockRejectedValue(new Error("Planting not found."));

    await render(<EditPlantingScreen plantingId="p-1" />);

    expect(await screen.findByText("Planting not found.")).toBeTruthy();
  });

  it("deletes a photo from its full-size view, only after confirming", async () => {
    listPlantingPhotos.mockResolvedValue({ items: [savedPhoto()], nextCursor: null });
    deletePlantingPhoto.mockResolvedValue(undefined);
    await render(<EditPlantingScreen plantingId="p-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Open Photo 1" }));

    await fireEvent.press(button("Delete Photo 1"));
    expect(deletePlantingPhoto).not.toHaveBeenCalled();
    listPlantingPhotos.mockResolvedValue({ items: [], nextCursor: null });
    await fireEvent.press(button("Yes, delete Photo 1"));

    expect(deletePlantingPhoto).toHaveBeenCalledWith("ph-1");
    expect(await screen.findByText("No photos yet.")).toBeTruthy();
  });

  it("keeps a photo, with the reason, when deleting it fails", async () => {
    listPlantingPhotos.mockResolvedValue({ items: [savedPhoto()], nextCursor: null });
    deletePlantingPhoto.mockRejectedValue(new Error("You do not have permission."));
    await render(<EditPlantingScreen plantingId="p-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Open Photo 1" }));

    await fireEvent.press(button("Delete Photo 1"));
    await fireEvent.press(button("Yes, delete Photo 1"));

    expect(await screen.findByText("You do not have permission.")).toBeTruthy();
    expect(button("Open Photo 1")).toBeTruthy();
  });

  it("says so when a photo's file can't be found", async () => {
    listPlantingPhotos.mockResolvedValue({ items: [savedPhoto({ url: null })], nextCursor: null });
    await render(<EditPlantingScreen plantingId="p-1" />);

    expect(await screen.findByText("Not available")).toBeTruthy();
    await fireEvent.press(button("Open Photo 1"));
    expect(screen.getByText("This photo isn't available right now.")).toBeTruthy();
  });
});

describe("NewPlantingScreen without a cell", () => {
  it("asks for a cell instead of showing a form, and leads to the bed", async () => {
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    expect(screen.getByText(/Choose an empty square on the bed/)).toBeTruthy();
    await fireEvent.press(button("Go to the bed"));

    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-1");
  });

  it("names the cell the planting will go in on its button", async () => {
    await render(<NewPlantingScreen gardenBedId="b-1" row={2} column={3} />);

    expect(button("Add planting to B3")).toBeTruthy();
  });
});

describe("BedPlantings", () => {
  async function showPlantings(capabilities: string[], rows = 2, columns = 3) {
    await render(
      <BedPlantings gardenBedId="b-1" rows={rows} columns={columns} capabilities={capabilities} />,
    );
    await act(async () => {});
  }

  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("shows the unfinished plantings in their cells, and opens one", async () => {
    listPlantings.mockResolvedValue({
      items: [planting({ gridRow: 2, gridColumn: 3 })],
      nextCursor: null,
    });
    await showPlantings(["view"]);

    await fireEvent.press(button("Open Tomato (Roma), B3"));

    expect(mockPush).toHaveBeenLastCalledWith("/plantings/p-1");
  });

  it("adds a planting at an empty cell for someone who can, asking for every planting at once", async () => {
    listPlantings.mockResolvedValue({ items: [planting()], nextCursor: null });
    await showPlantings(["view", "create_planting"]);

    expect(screen.getAllByRole("button", { name: /^Add planting at / })).toHaveLength(5);
    await fireEvent.press(button("Add planting at B1"));

    expect(mockPush).toHaveBeenLastCalledWith("/garden-beds/b-1/plantings/new?row=2&column=1");
    expect(listPlantings).toHaveBeenCalledWith("b-1", { cursor: undefined, limit: 100 });
  });

  it("offers no way to add for someone who can only view", async () => {
    listPlantings.mockResolvedValue({ items: [], nextCursor: null });
    await showPlantings(["view"]);

    expect(screen.queryByRole("button", { name: /^Add planting/ })).toBeNull();
    expect(screen.getByText("No plantings yet.")).toBeTruthy();
  });

  it("leaves a finished planting's cell free on the grid, but lists it", async () => {
    listPlantings.mockResolvedValue({
      items: [planting({ status: "completed", endedAt: "2026-06-01T00:00:00.000Z" })],
      nextCursor: null,
    });
    await showPlantings(["view", "create_planting"]);

    expect(screen.getAllByRole("button", { name: /^Add planting at / })).toHaveLength(6);
    await fireEvent.press(screen.getByRole("radio", { name: "List" }));

    expect(screen.getByText("Finished")).toBeTruthy();
    expect(screen.getByText("A1")).toBeTruthy();
  });

  it("remembers the list view on this device", async () => {
    listPlantings.mockResolvedValue({ items: [planting()], nextCursor: null });
    await showPlantings(["view"]);

    await fireEvent.press(screen.getByRole("radio", { name: "List" }));

    expect(await AsyncStorage.getItem("bed.plantingsView")).toBe("list");
  });

  it("gives the reason when they can't be loaded, and lets the person try again", async () => {
    listPlantings.mockRejectedValueOnce(new Error("Can't reach the server."));
    listPlantings.mockResolvedValueOnce({ items: [], nextCursor: null });

    await showPlantings(["view"]);
    expect(screen.getByText("Can't reach the server.")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("No plantings yet.")).toBeTruthy();
  });
});

describe("BedPlantings while editing", () => {
  const onEditingDone = jest.fn();
  const tomato = planting({
    id: "p-1",
    cropName: "Tomato",
    variety: null,
    gridRow: 1,
    gridColumn: 1,
  });
  const basil = planting({
    id: "p-2",
    cropName: "Basil",
    variety: null,
    gridRow: 1,
    gridColumn: 2,
  });

  async function arrange(capabilities = ["view", "edit_planting"], load = true) {
    if (load) listPlantings.mockResolvedValue({ items: [tomato, basil], nextCursor: null });
    // The app's root layout provides this; dragging needs it.
    await render(
      <GestureHandlerRootView>
        <BedPlantings
          gardenBedId="b-1"
          rows={2}
          columns={3}
          capabilities={capabilities}
          editing
          onEditingDone={onEditingDone}
        />
      </GestureHandlerRootView>,
    );
    await act(async () => {});
  }

  beforeEach(() => {
    onEditingDone.mockReset();
  });

  it("says how many spaces are planted once every planting has loaded", async () => {
    const onPlantedCount = jest.fn();
    listPlantings.mockResolvedValue({
      items: [tomato, basil, planting({ id: "p-3", status: "completed" })],
      nextCursor: null,
    });
    await render(
      <BedPlantings
        gardenBedId="b-1"
        rows={2}
        columns={3}
        capabilities={["view"]}
        onPlantedCount={onPlantedCount}
      />,
    );
    await act(async () => {});

    // Finished plantings no longer hold a space.
    expect(onPlantedCount).toHaveBeenLastCalledWith(2);
  });

  it("lets the plantings be loaded again when they couldn't be", async () => {
    listPlantings.mockRejectedValueOnce(new Error("Network down"));
    await arrange(undefined, false);

    expect(screen.getByText("Network down")).toBeTruthy();
    listPlantings.mockResolvedValue({ items: [tomato, basil], nextCursor: null });
    await fireEvent.press(button("Try again"));

    expect(await screen.findByRole("button", { name: "Tomato, A1" })).toBeTruthy();
  });

  it("waits for every page of plantings before any can move", async () => {
    listPlantings
      .mockResolvedValueOnce({ items: [tomato], nextCursor: "c-2" })
      .mockReturnValueOnce(new Promise(() => {}));
    await arrange(undefined, false);

    expect(screen.queryByRole("button", { name: "Tomato, A1" })).toBeNull();
    expect(screen.getByText("Loading plantings…")).toBeTruthy();
  });

  it("explains how to move plantings, and that moves wait for Save changes", async () => {
    await arrange();

    expect(screen.getByText(/Moves are saved when you tap Save changes/)).toBeTruthy();
  });

  it("moves a planting to an empty cell by tapping it and then the cell, and saves it", async () => {
    movePlantings.mockResolvedValue({ items: [], nextCursor: null });
    await arrange();

    await fireEvent.press(button("Tomato, A1"));
    await fireEvent.press(button("Move Tomato to B3"));
    expect(movePlantings).not.toHaveBeenCalled();
    await fireEvent.press(button("Save changes"));

    expect(movePlantings).toHaveBeenCalledWith(
      "b-1",
      [{ plantingId: "p-1", gridRow: 2, gridColumn: 3 }],
      [
        { plantingId: "p-1", gridRow: 1, gridColumn: 1 },
        { plantingId: "p-2", gridRow: 1, gridColumn: 2 },
      ],
    );
    expect(onEditingDone).toHaveBeenCalledWith("Planting moved.");
  });

  it("swaps two plantings when one is put on the other", async () => {
    movePlantings.mockResolvedValue({ items: [], nextCursor: null });
    await arrange();

    await fireEvent.press(button("Tomato, A1"));
    await fireEvent.press(button("Basil, A2"));
    expect(button("Basil, A1")).toBeTruthy();
    await fireEvent.press(button("Save changes"));

    expect(movePlantings).toHaveBeenCalledWith(
      "b-1",
      [
        { plantingId: "p-1", gridRow: 1, gridColumn: 2 },
        { plantingId: "p-2", gridRow: 1, gridColumn: 1 },
      ],
      [
        { plantingId: "p-1", gridRow: 1, gridColumn: 1 },
        { plantingId: "p-2", gridRow: 1, gridColumn: 2 },
      ],
    );
    expect(onEditingDone).toHaveBeenCalledWith("Plantings moved.");
  });

  it("can put a chosen planting back down by tapping it again", async () => {
    await arrange();

    await fireEvent.press(button("Tomato, A1"));
    await fireEvent.press(button("Tomato, A1, chosen"));

    expect(screen.getByLabelText("B1, empty")).toBeTruthy();
  });

  it("undoes every move on Cancel, without asking the server", async () => {
    await arrange();

    await fireEvent.press(button("Tomato, A1"));
    await fireEvent.press(button("Move Tomato to B3"));
    await fireEvent.press(button("Cancel"));

    expect(movePlantings).not.toHaveBeenCalled();
    expect(onEditingDone).toHaveBeenCalledWith(undefined);
  });

  it("just finishes when nothing moved", async () => {
    await arrange();

    await fireEvent.press(button("Save changes"));

    expect(movePlantings).not.toHaveBeenCalled();
    expect(onEditingDone).toHaveBeenCalled();
  });

  it("says the bed changed when the moves no longer fit, and starts again from the server", async () => {
    movePlantings.mockRejectedValue(new ApiError(409, "Two plantings would share a spot."));
    await arrange();

    await fireEvent.press(button("Tomato, A1"));
    await fireEvent.press(button("Move Tomato to B3"));
    await fireEvent.press(button("Save changes"));

    expect(
      await screen.findByText(
        "This bed changed while you were arranging it. Check the plantings and try again.",
      ),
    ).toBeTruthy();
    expect(onEditingDone).not.toHaveBeenCalled();
    expect(listPlantings.mock.calls.length).toBeGreaterThan(1);
  });

  it("deletes a planting straight away, after a confirmation", async () => {
    deletePlanting.mockResolvedValue(undefined);
    await arrange();

    await fireEvent.press(button("Delete Basil"));
    expect(screen.getByText(/Delete Basil\? This also deletes its photos/)).toBeTruthy();
    expect(deletePlanting).not.toHaveBeenCalled();
    await fireEvent.press(button("Yes, delete Basil"));

    expect(deletePlanting).toHaveBeenCalledWith("p-2");
  });

  it("keeps a planting when its deletion is cancelled", async () => {
    await arrange();

    await fireEvent.press(button("Delete Basil"));
    await fireEvent.press(button("Cancel deleting Basil"));

    expect(deletePlanting).not.toHaveBeenCalled();
  });

  it("shows the plain grid to someone who can't move plantings", async () => {
    await arrange(["view"]);

    expect(screen.queryByText("Arrange plantings")).toBeNull();
    expect(button("Open Tomato, A1")).toBeTruthy();
  });
});
