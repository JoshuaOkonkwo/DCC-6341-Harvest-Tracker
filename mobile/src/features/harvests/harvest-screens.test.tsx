import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as plantingsApi from "@/features/plantings/api";
import { choosePhotos, type PickedPhoto } from "@/features/plantings/photo-picker";
import type { PlantingDetail } from "@/features/plantings/types";
import { plantingFlashKey, takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";
import { toDateText } from "@/lib/date-text";

import * as api from "./api";
import { NewHarvestScreen } from "./new-harvest-screen";

jest.mock("./api");
jest.mock("@/features/plantings/api");
jest.mock("@/features/plantings/photo-picker");
jest.mock("@/features/plantings/units-api");
jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return { Image: View };
});
const mockReplace = jest.fn();
const mockBack = jest.fn();
let mockCanGoBack = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, back: mockBack, canGoBack: () => mockCanGoBack }),
}));

const getPlanting = jest.mocked(plantingsApi.getPlanting);
const sendPhotoFile = jest.mocked(plantingsApi.sendPhotoFile);
const createHarvest = jest.mocked(api.createHarvest);
const listHarvests = jest.mocked(api.listHarvests);
const choose = jest.mocked(choosePhotos);

const RECORDER = ["view", "add_harvest", "upload_photo"];

function planting(overrides: Partial<PlantingDetail> = {}): PlantingDetail {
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
    capabilities: RECORDER,
    ...overrides,
  };
}

function photo(name: string): PickedPhoto {
  return { uri: `file:///${name}`, filename: name, mediaType: "image/png", byteSize: 1024 };
}

const button = (name: string) => screen.getByRole("button", { name });
const today = () => toDateText(new Date());

async function open(detail = planting()) {
  getPlanting.mockResolvedValue(detail);
  await render(<NewHarvestScreen plantingId="p-1" />);
  await act(async () => {});
}

async function fillRequired(amount = "3", unit = "lb") {
  await fireEvent.changeText(screen.getByLabelText("Amount"), amount);
  await fireEvent.press(screen.getByRole("button", { name: /^Unit,/ }));
  await fireEvent.press(button(unit));
}

async function save() {
  await fireEvent.press(button("Save harvest"));
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  takeFlash(plantingFlashKey("p-1"));
  createHarvest.mockResolvedValue({} as never);
  listHarvests.mockResolvedValue({ items: [], nextCursor: null });
  let sent = 0;
  sendPhotoFile.mockImplementation(async () => `f${++sent}`);
});

describe("NewHarvestScreen", () => {
  it("opens on the planting, at today's date", async () => {
    await open();

    expect(getPlanting).toHaveBeenCalledWith("p-1");
    expect(screen.getByRole("header", { name: "Tomato (Roma)" })).toBeTruthy();
    expect(screen.getByLabelText("Date harvested").props.value).toBe(today());
  });

  it("offers weight and count units for the yield", async () => {
    await open();

    await fireEvent.press(button("Unit, not chosen"));

    for (const unit of ["g", "kg", "oz", "lb", "items", "bunches", "heads"]) {
      expect(button(unit)).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "seeds" })).toBeNull();
  });

  it("starts on the unit of the planting's latest harvest", async () => {
    listHarvests.mockResolvedValue({
      items: [{ yieldUnit: "bunches" }, { yieldUnit: "lb" }] as never,
      nextCursor: null,
    });
    await open();

    expect(listHarvests).toHaveBeenCalledWith("p-1");
    expect(button("Unit, bunches")).toBeTruthy();
  });

  it("starts with no unit on a planting's first harvest", async () => {
    await open();

    expect(button("Unit, not chosen")).toBeTruthy();
  });

  it("still opens, with no unit, when earlier harvests can't be loaded", async () => {
    listHarvests.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    await open();

    expect(button("Unit, not chosen")).toBeTruthy();
  });

  it("saves the harvest, then goes back saying it was recorded", async () => {
    await open();

    await fillRequired("3.5", "kg");
    await fireEvent.changeText(screen.getByLabelText("Notes"), " First pick ");
    await save();

    expect(createHarvest).toHaveBeenCalledWith(
      "p-1",
      {
        harvestedAt: `${today()}T12:00:00.000Z`,
        yieldQuantity: "3.5",
        yieldUnit: "kg",
        destination: undefined,
        notes: "First pick",
      },
      [],
    );
    expect(takeFlash(plantingFlashKey("p-1"))).toBe("Harvest recorded.");
    expect(mockBack).toHaveBeenCalled();
  });

  it("fills where it went from a suggestion, or from what was typed", async () => {
    await open();

    await fillRequired();
    await fireEvent.press(screen.getByRole("radio", { name: "Donated" }));
    expect(screen.getByRole("radio", { name: "Donated" })).toBeChecked();
    expect(screen.getByLabelText("Where it went").props.value).toBe("Donated");
    await save();
    expect(createHarvest.mock.calls[0][1].destination).toBe("Donated");

    await fireEvent.changeText(screen.getByLabelText("Where it went"), "Food bank");
    expect(screen.getByRole("radio", { name: "Donated" })).not.toBeChecked();
  });

  it("opens the planting instead when there's nothing to go back to", async () => {
    mockCanGoBack = false;
    await open();

    await fillRequired();
    await save();

    expect(mockReplace).toHaveBeenCalledWith("/plantings/p-1");
  });

  it("explains each mistake next to its field, keeps what was entered, and sends nothing", async () => {
    await open();

    await fireEvent.changeText(screen.getByLabelText("Date harvested"), "2026-03-01");
    await fireEvent.changeText(screen.getByLabelText("Amount"), "0");
    await save();

    expect(
      screen.getByText("Choose a date on or after the planting date, Mar 15, 2026."),
    ).toBeTruthy();
    expect(screen.getByText("Enter a number greater than 0, for example 3 or 2.5.")).toBeTruthy();
    expect(screen.getByText("Choose a unit, such as lb or bunches.")).toBeTruthy();
    expect(screen.getByLabelText("Amount").props.value).toBe("0");
    expect(createHarvest).not.toHaveBeenCalled();
  });

  it("shows what the server refused, and keeps what was entered", async () => {
    createHarvest.mockRejectedValueOnce(
      new ApiError(403, "You do not have permission to record harvests for this planting."),
    );
    await open();

    await fillRequired("4");
    await save();

    expect(
      screen.getByText("You do not have permission to record harvests for this planting."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Amount").props.value).toBe("4");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("can record a harvest of a finished planting", async () => {
    await open(planting({ status: "completed", endedAt: "2026-06-01T12:00:00.000Z" }));

    await fillRequired();
    await save();

    expect(createHarvest).toHaveBeenCalled();
  });

  describe("photos", () => {
    it("sends each chosen photo, then saves them with the harvest in order", async () => {
      choose.mockResolvedValue([photo("a.png"), photo("b.png")]);
      await open();

      await fillRequired();
      await fireEvent.press(button("Choose photos"));
      await act(async () => {});
      await save();

      expect(choose).toHaveBeenCalledWith(10);
      expect(sendPhotoFile.mock.calls.map(([, sent]) => sent.filename)).toEqual(["a.png", "b.png"]);
      expect(createHarvest).toHaveBeenCalledWith("p-1", expect.anything(), ["f1", "f2"]);
    });

    it("doesn't send a photo again when saving is tried again", async () => {
      choose.mockResolvedValue([photo("a.png")]);
      createHarvest.mockRejectedValueOnce(new ApiError(0, "Can't reach the server."));
      await open();

      await fillRequired();
      await fireEvent.press(button("Choose photos"));
      await act(async () => {});
      await save();
      expect(screen.getByText("Can't reach the server.")).toBeTruthy();
      await save();

      expect(sendPhotoFile).toHaveBeenCalledTimes(1);
      expect(createHarvest).toHaveBeenLastCalledWith("p-1", expect.anything(), ["f1"]);
      expect(mockBack).toHaveBeenCalled();
    });

    it("sends nothing when the form has a mistake", async () => {
      choose.mockResolvedValue([photo("a.png")]);
      await open();

      await fireEvent.press(button("Choose photos"));
      await act(async () => {});
      await save();

      expect(sendPhotoFile).not.toHaveBeenCalled();
      expect(createHarvest).not.toHaveBeenCalled();
    });

    it("leaves photos out for someone without upload_photo", async () => {
      await open(planting({ capabilities: ["view", "add_harvest"] }));

      expect(screen.queryByRole("button", { name: "Choose photos" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
    });
  });

  it("tells someone without add_harvest they can't record one", async () => {
    await open(planting({ capabilities: ["view", "add_observation"] }));

    expect(
      screen.getByText("You don't have permission to record harvests for this planting."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save harvest" })).toBeNull();
  });

  it("offers to try again when the planting can't be loaded", async () => {
    getPlanting.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    await render(<NewHarvestScreen plantingId="p-1" />);
    await act(async () => {});

    expect(screen.getByText("Can't reach the server.")).toBeTruthy();
  });
});
