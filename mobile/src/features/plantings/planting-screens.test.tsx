import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { bedFlashKey, takeFlash } from "@/hooks/use-flash";

import * as api from "./api";
import { EditPlantingScreen } from "./edit-planting-screen";
import { NewPlantingScreen } from "./new-planting-screen";
import { choosePhoto, takePhoto, type PickedPhoto } from "./photo-picker";
import { PlantingList } from "./planting-list";
import type { PlantingDetail, PlantingPhoto } from "./types";

jest.mock("./api");
jest.mock("./photo-picker");
jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return { Image: View };
});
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

const createPlanting = jest.mocked(api.createPlanting);
const getPlanting = jest.mocked(api.getPlanting);
const updatePlanting = jest.mocked(api.updatePlanting);
const uploadPlantingPhoto = jest.mocked(api.uploadPlantingPhoto);
const listPlantings = jest.mocked(api.listPlantings);
const listPlantingPhotos = jest.mocked(api.listPlantingPhotos);
const deletePlantingPhoto = jest.mocked(api.deletePlantingPhoto);
const choose = jest.mocked(choosePhoto);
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
    plantedAt: "2026-03-15T12:00:00.000Z",
    initialQuantity: "6",
    initialQuantityUnit: "plants",
    notes: null,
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
  await fireEvent.changeText(screen.getByLabelText("Date planted"), "2026-03-15");
  await fireEvent.changeText(screen.getByLabelText("Quantity"), "6");
  await fireEvent.press(screen.getByRole("radio", { name: "plants" }));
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
    await render(<NewPlantingScreen gardenBedId="b-1" />);
    await fillRequired();

    await fireEvent.press(button("Add planting"));

    expect(takeFlash(bedFlashKey("b-1"))).toBe("Planting added.");
  });

  it("adds a planting and goes back to the bed", async () => {
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    await fillRequired();
    await fireEvent.changeText(screen.getByLabelText("Variety"), "Roma");
    await fireEvent.changeText(screen.getByLabelText("Notes"), "South end");
    await fireEvent.press(button("Add planting"));

    expect(createPlanting).toHaveBeenCalledWith("b-1", {
      cropName: "Tomato",
      variety: "Roma",
      plantedAt: "2026-03-15T12:00:00.000Z",
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      notes: "South end",
    });
    expect(uploadPlantingPhoto).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("opens the bed when there is nothing to go back to", async () => {
    mockCanGoBack = false;
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    await fillRequired();
    await fireEvent.press(button("Add planting"));

    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-1");
  });

  it("explains missing fields instead of calling the server", async () => {
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    await fireEvent.press(button("Add planting"));

    expect(screen.getByText("Enter the crop.")).toBeTruthy();
    expect(screen.getByText("Enter the date it was planted.")).toBeTruthy();
    expect(screen.getByText("Enter how much was planted.")).toBeTruthy();
    expect(screen.getByText("Choose a unit, such as seeds or plants.")).toBeTruthy();
    expect(createPlanting).not.toHaveBeenCalled();
  });

  it("stays on the form, with the reason and what was typed, when the server refuses", async () => {
    createPlanting.mockRejectedValue(new Error("You do not have permission."));
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    await fillRequired();
    await fireEvent.press(button("Add planting"));

    expect(await screen.findByText("You do not have permission.")).toBeTruthy();
    expect(screen.getByLabelText("Crop").props.value).toBe(" Tomato ");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("uploads a chosen photo after saving the planting", async () => {
    choose.mockResolvedValue(PHOTO);
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    await fillRequired();
    await fireEvent.press(button("Choose photo"));
    expect(await screen.findByLabelText("Chosen photo")).toBeTruthy();
    await fireEvent.press(button("Add planting"));

    expect(uploadPlantingPhoto).toHaveBeenCalledWith("p-1", PHOTO);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("keeps the planting and opens it when only the photo fails", async () => {
    choose.mockResolvedValue(PHOTO);
    uploadPlantingPhoto.mockRejectedValue(new Error("offline"));
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    await fillRequired();
    await fireEvent.press(button("Choose photo"));
    await screen.findByLabelText("Chosen photo");
    await fireEvent.press(button("Add planting"));

    expect(mockReplace).toHaveBeenCalledWith("/plantings/p-1/edit?photoFailed=1");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("doesn't upload a photo that was removed", async () => {
    take.mockResolvedValue(PHOTO);
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    await fillRequired();
    await fireEvent.press(button("Take photo"));
    await screen.findByLabelText("Chosen photo");
    await fireEvent.press(button("Remove photo"));
    await fireEvent.press(button("Add planting"));

    expect(uploadPlantingPhoto).not.toHaveBeenCalled();
  });

  it("explains a photo that can't be used, and stays usable", async () => {
    choose.mockRejectedValue(new Error("Choose a JPEG or PNG photo."));
    await render(<NewPlantingScreen gardenBedId="b-1" />);

    await fireEvent.press(button("Choose photo"));

    expect(await screen.findByText("Choose a JPEG or PNG photo.")).toBeTruthy();
    expect(button("Choose photo")).toBeTruthy();
  });

  it("stays put when the person changes their mind about a photo", async () => {
    choose.mockResolvedValue(undefined);
    await render(<NewPlantingScreen gardenBedId="b-1" />);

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

  it("shows what is saved", async () => {
    await showScreen();

    expect(screen.getByLabelText("Crop").props.value).toBe("Tomato");
    expect(screen.getByLabelText("Variety").props.value).toBe("Roma");
    expect(screen.getByLabelText("Date planted").props.value).toBe("2026-03-15");
    expect(screen.getByLabelText("Quantity").props.value).toBe("6");
  });

  it("sends only what changed", async () => {
    updatePlanting.mockResolvedValue(planting({ cropName: "Pepper" }));
    await showScreen();

    await fireEvent.changeText(screen.getByLabelText("Crop"), "Pepper");
    await fireEvent.press(button("Save changes"));

    expect(updatePlanting).toHaveBeenCalledWith("p-1", { cropName: "Pepper" });
    expect(await screen.findByText("Changes saved.")).toBeTruthy();
    expect(screen.getByLabelText("Crop").props.value).toBe("Pepper");
  });

  it("doesn't call the server when nothing changed", async () => {
    await showScreen();

    await fireEvent.press(button("Save changes"));

    expect(updatePlanting).not.toHaveBeenCalled();
  });

  it("checks the fields before saving", async () => {
    await showScreen();

    await fireEvent.changeText(screen.getByLabelText("Quantity"), "0");
    await fireEvent.press(button("Save changes"));

    expect(screen.getByText("Enter a number greater than 0, for example 6 or 2.5.")).toBeTruthy();
    expect(updatePlanting).not.toHaveBeenCalled();
  });

  it("adds a photo, then shows it", async () => {
    choose.mockResolvedValue(PHOTO);
    await showScreen();
    listPlantingPhotos.mockResolvedValue({ items: [savedPhoto()], nextCursor: null });

    await fireEvent.press(button("Choose photo"));
    await screen.findByLabelText("Chosen photo");
    await fireEvent.press(button("Save changes"));

    expect(uploadPlantingPhoto).toHaveBeenCalledWith("p-1", PHOTO);
    expect(await screen.findByLabelText("Photo 1")).toBeTruthy();
    expect(screen.queryByLabelText("Chosen photo")).toBeNull();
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
    expect(screen.queryByText("Changes saved.")).toBeNull();
  });

  it("explains a photo that failed while the planting was being created", async () => {
    await showScreen({ photoFailed: true });

    expect(screen.getByText(/The planting was saved, but its photo wasn't added/)).toBeTruthy();
  });

  it("gives the reason when the planting can't be loaded", async () => {
    getPlanting.mockRejectedValue(new Error("Planting not found."));

    await render(<EditPlantingScreen plantingId="p-1" />);

    expect(await screen.findByText("Planting not found.")).toBeTruthy();
  });

  it("deletes a photo only after confirming", async () => {
    listPlantingPhotos.mockResolvedValue({ items: [savedPhoto()], nextCursor: null });
    deletePlantingPhoto.mockResolvedValue(undefined);
    await render(<EditPlantingScreen plantingId="p-1" />);
    await screen.findByLabelText("Photo 1");

    await fireEvent.press(button("Delete photo 1"));
    expect(deletePlantingPhoto).not.toHaveBeenCalled();
    listPlantingPhotos.mockResolvedValue({ items: [], nextCursor: null });
    await fireEvent.press(button("Yes, delete photo 1"));

    expect(deletePlantingPhoto).toHaveBeenCalledWith("ph-1");
    expect(await screen.findByText("No photos yet.")).toBeTruthy();
  });

  it("keeps a photo, with the reason, when deleting it fails", async () => {
    listPlantingPhotos.mockResolvedValue({ items: [savedPhoto()], nextCursor: null });
    deletePlantingPhoto.mockRejectedValue(new Error("You do not have permission."));
    await render(<EditPlantingScreen plantingId="p-1" />);
    await screen.findByLabelText("Photo 1");

    await fireEvent.press(button("Delete photo 1"));
    await fireEvent.press(button("Yes, delete photo 1"));

    expect(await screen.findByText("You do not have permission.")).toBeTruthy();
    expect(screen.getByLabelText("Photo 1")).toBeTruthy();
  });

  it("says so when a photo's file can't be found", async () => {
    listPlantingPhotos.mockResolvedValue({ items: [savedPhoto({ url: null })], nextCursor: null });
    await render(<EditPlantingScreen plantingId="p-1" />);

    expect(await screen.findByText("This photo isn't available right now.")).toBeTruthy();
  });
});

describe("PlantingList", () => {
  async function showList(capabilities: string[]) {
    await render(<PlantingList gardenBedId="b-1" capabilities={capabilities} />);
    await act(async () => {});
  }

  it("shows each planting's crop, variety, quantity and date", async () => {
    listPlantings.mockResolvedValue({ items: [planting()], nextCursor: null });

    await showList(["view"]);

    expect(screen.getByText("Tomato (Roma)")).toBeTruthy();
    expect(screen.getByText("6 plants · planted Mar 15, 2026")).toBeTruthy();
  });

  it("lets anyone who can see the bed open a planting, including people who can only view", async () => {
    listPlantings.mockResolvedValue({ items: [planting()], nextCursor: null });
    await showList(["view"]);

    await fireEvent.press(button("Open Tomato (Roma)"));

    expect(mockPush).toHaveBeenLastCalledWith("/plantings/p-1");
  });

  it("offers adding to someone who can", async () => {
    listPlantings.mockResolvedValue({ items: [planting()], nextCursor: null });
    await showList(["view", "create_planting"]);

    await fireEvent.press(button("Add planting"));

    expect(mockPush).toHaveBeenLastCalledWith("/garden-beds/b-1/plantings/new");
  });

  it("leaves adding out for someone who can only view", async () => {
    listPlantings.mockResolvedValue({ items: [planting()], nextCursor: null });

    await showList(["view"]);

    expect(screen.queryByRole("button", { name: "Add planting" })).toBeNull();
  });

  it("says when there are none yet, with adding as the one thing to do", async () => {
    await showList(["view", "create_planting"]);

    expect(
      screen.getByText("No plantings yet. Add one to start recording what grows here."),
    ).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Add planting" })).toHaveLength(1);
  });

  it("gives the reason when they can't be loaded, and lets the person try again", async () => {
    listPlantings.mockRejectedValueOnce(new Error("Can't reach the server."));

    await showList(["view"]);
    expect(screen.getByText("Can't reach the server.")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("No plantings yet.")).toBeTruthy();
  });
});
