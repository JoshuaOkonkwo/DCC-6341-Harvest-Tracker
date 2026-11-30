import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as plantingsApi from "@/features/plantings/api";
import { choosePhotos, takePhoto, type PickedPhoto } from "@/features/plantings/photo-picker";
import type { PlantingDetail } from "@/features/plantings/types";
import { plantingFlashKey, takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";
import { toDateText } from "@/lib/date-text";

import * as api from "./api";
import { NewObservationScreen } from "./new-observation-screen";

jest.mock("./api");
jest.mock("@/features/plantings/api");
jest.mock("@/features/plantings/photo-picker");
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
const createObservation = jest.mocked(api.createObservation);
const choose = jest.mocked(choosePhotos);
const take = jest.mocked(takePhoto);

const RECORDER = ["view", "add_observation", "upload_photo"];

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
    capabilities: RECORDER,
    ...overrides,
  };
}

function photo(name: string): PickedPhoto {
  return { uri: `file:///${name}`, filename: name, mediaType: "image/png", byteSize: 1024 };
}

const button = (name: string) => screen.getByRole("button", { name });

async function open(detail = planting()) {
  getPlanting.mockResolvedValue(detail);
  await render(<NewObservationScreen plantingId="p-1" />);
  await act(async () => {});
}

async function save() {
  await fireEvent.press(button("Save observation"));
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  takeFlash(plantingFlashKey("p-1"));
  createObservation.mockResolvedValue({} as never);
  let sent = 0;
  sendPhotoFile.mockImplementation(async () => `f${++sent}`);
});

describe("NewObservationScreen", () => {
  it("opens on the planting, at today's date", async () => {
    await open();

    expect(getPlanting).toHaveBeenCalledWith("p-1");
    expect(screen.getByRole("header", { name: "Tomato (Roma)" })).toBeTruthy();
    expect(screen.getByLabelText("Date").props.value).toBe(toDateText(new Date()));
    expect(screen.getByLabelText("Time").props.value).toMatch(/^\d{2}:\d{2}$/);
  });

  it("saves a suggested measurement and notes, then goes back saying it was added", async () => {
    await open();

    await fireEvent.press(button("Add height"));
    await fireEvent.changeText(screen.getByLabelText("Height"), "18");
    await fireEvent.changeText(screen.getByLabelText("Notes"), " Healthy growth ");
    await save();

    expect(createObservation).toHaveBeenCalledWith(
      "p-1",
      {
        observedAt: expect.any(String),
        notes: "Healthy growth",
        measurements: [{ metricName: "height", value: "18", unit: "cm" }],
      },
      [],
    );
    expect(takeFlash(plantingFlashKey("p-1"))).toBe("Observation added.");
    expect(mockBack).toHaveBeenCalled();
  });

  it("opens the planting instead when there's nothing to go back to", async () => {
    mockCanGoBack = false;
    await open();

    await fireEvent.changeText(screen.getByLabelText("Notes"), "Wilting");
    await save();

    expect(mockReplace).toHaveBeenCalledWith("/plantings/p-1");
  });

  it("saves a measurement typed from scratch", async () => {
    await open();

    await fireEvent.press(button("Add another measurement"));
    await fireEvent.changeText(screen.getByLabelText("Measurement 1 name"), "root depth");
    await fireEvent.changeText(screen.getByLabelText("Root depth"), "7.5");
    await fireEvent.press(button("Root depth unit, not chosen"));
    await fireEvent.press(button("cm"));
    await save();

    expect(createObservation.mock.calls[0][1].measurements).toEqual([
      { metricName: "root depth", value: "7.5", unit: "cm" },
    ]);
  });

  it("stops offering a suggestion once it's in the list, and offers it again once removed", async () => {
    await open();

    await fireEvent.press(button("Add height"));
    expect(screen.queryByRole("button", { name: "Add height" })).toBeNull();

    await fireEvent.press(button("Remove height"));
    expect(button("Add height")).toBeTruthy();
    expect(screen.queryByLabelText("Height")).toBeNull();
  });

  it("starts a suggested measurement with its unit, and names it on its row", async () => {
    await open();

    await fireEvent.press(button("Add stem width"));

    expect(screen.getByText("Stem width")).toBeTruthy();
    expect(button("Stem width unit, mm")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add stem width" })).toBeNull();
  });

  it("lets a size be measured only in length units", async () => {
    await open();
    await fireEvent.press(button("Add height"));

    await fireEvent.press(button("Height unit, cm"));

    for (const unit of ["mm", "cm", "m", "in", "ft"]) expect(button(unit)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "count" })).toBeNull();
    expect(screen.queryByLabelText("Search or type a new unit")).toBeNull();
    await fireEvent.press(button("in"));
    expect(button("Height unit, in")).toBeTruthy();
  });

  it("keeps a count in count, with nothing to choose", async () => {
    await open();

    await fireEvent.press(button("Add fruit count"));

    expect(screen.queryByRole("button", { name: /^Fruit count unit/ })).toBeNull();
    expect(screen.getByText("count")).toBeTruthy();
  });

  it("offers each suggestion and Other with a plus", async () => {
    await open();

    expect(screen.getByText("+ Height")).toBeTruthy();
    expect(screen.getByText("+ Leaf count")).toBeTruthy();
    expect(screen.getByText("+ Other…")).toBeTruthy();
  });

  it("offers length and count units for a measurement", async () => {
    await open();
    await fireEvent.press(button("Add another measurement"));

    await fireEvent.press(button("Measurement 1 unit, not chosen"));

    for (const unit of ["mm", "cm", "m", "in", "ft", "count"]) expect(button(unit)).toBeTruthy();
  });

  it("asks for something to record, and sends nothing", async () => {
    await open();

    await save();

    expect(screen.getByText("Add notes, a measurement, or a photo.")).toBeTruthy();
    expect(createObservation).not.toHaveBeenCalled();
  });

  it("explains each mistake next to its field and keeps what was entered", async () => {
    await open();

    await fireEvent.changeText(screen.getByLabelText("Date"), "2026-03-01");
    await fireEvent.press(button("Add leaf count"));
    await fireEvent.changeText(screen.getByLabelText("Leaf count"), "2.5");
    await save();

    expect(
      screen.getByText("Choose a date on or after the planting date, Mar 15, 2026."),
    ).toBeTruthy();
    expect(screen.getByText("A count is a whole number, for example 11.")).toBeTruthy();
    expect(screen.getByLabelText("Leaf count").props.value).toBe("2.5");
    expect(createObservation).not.toHaveBeenCalled();
  });

  it("shows what the server refused, and keeps what was entered", async () => {
    createObservation.mockRejectedValueOnce(new ApiError(400, "Can't be in the future"));
    await open();

    await fireEvent.changeText(screen.getByLabelText("Notes"), "Wilting");
    await save();

    expect(screen.getByText("Can't be in the future")).toBeTruthy();
    expect(screen.getByLabelText("Notes").props.value).toBe("Wilting");
    expect(mockBack).not.toHaveBeenCalled();
  });

  describe("photos", () => {
    it("sends each chosen photo, then saves them with the observation in order", async () => {
      choose.mockResolvedValue([photo("a.png"), photo("b.png")]);
      await open();

      await fireEvent.press(button("Choose photos"));
      await act(async () => {});
      await save();

      expect(choose).toHaveBeenCalledWith(10);
      expect(sendPhotoFile.mock.calls.map(([, sent]) => sent.filename)).toEqual(["a.png", "b.png"]);
      expect(createObservation).toHaveBeenCalledWith(
        "p-1",
        { observedAt: expect.any(String), notes: undefined, measurements: [] },
        ["f1", "f2"],
      );
    });

    it("adds a photo taken with the camera", async () => {
      take.mockResolvedValue(photo("camera.png"));
      await open();

      await fireEvent.press(button("Take photo"));
      await act(async () => {});

      expect(screen.getByLabelText("Chosen photo 1")).toBeTruthy();
    });

    it("only offers room that's left, and stops offering at the limit", async () => {
      choose.mockResolvedValueOnce(Array.from({ length: 8 }, (_, i) => photo(`${i}.png`)));
      choose.mockResolvedValueOnce([photo("8.png"), photo("9.png")]);
      await open();

      await fireEvent.press(button("Choose photos"));
      await act(async () => {});
      await fireEvent.press(button("Choose photos"));
      await act(async () => {});

      expect(choose).toHaveBeenLastCalledWith(2);
      expect(screen.getByText("10/10")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Choose photos" })).toBeNull();
    });

    it("removes a chosen photo", async () => {
      choose.mockResolvedValue([photo("a.png"), photo("b.png")]);
      await open();

      await fireEvent.press(button("Choose photos"));
      await act(async () => {});
      await fireEvent.press(button("Remove photo 1"));
      await save();

      expect(sendPhotoFile.mock.calls.map(([, sent]) => sent.filename)).toEqual(["b.png"]);
    });

    it("doesn't send a photo again when saving is tried again", async () => {
      choose.mockResolvedValue([photo("a.png")]);
      createObservation.mockRejectedValueOnce(new ApiError(0, "Can't reach the server."));
      await open();

      await fireEvent.press(button("Choose photos"));
      await act(async () => {});
      await save();
      expect(screen.getByText("Can't reach the server.")).toBeTruthy();
      await save();

      expect(sendPhotoFile).toHaveBeenCalledTimes(1);
      expect(createObservation).toHaveBeenLastCalledWith("p-1", expect.anything(), ["f1"]);
      expect(mockBack).toHaveBeenCalled();
    });

    it("says when a photo couldn't be sent, and saves nothing", async () => {
      choose.mockResolvedValue([photo("a.png")]);
      sendPhotoFile.mockRejectedValue(
        new ApiError(0, "The photo couldn't be uploaded. Check your connection."),
      );
      await open();

      await fireEvent.press(button("Choose photos"));
      await act(async () => {});
      await save();

      expect(
        screen.getByText("The photo couldn't be uploaded. Check your connection."),
      ).toBeTruthy();
      expect(createObservation).not.toHaveBeenCalled();
    });

    it("leaves photos out for someone without upload_photo", async () => {
      await open(planting({ capabilities: ["view", "add_observation"] }));

      expect(screen.queryByRole("button", { name: "Choose photos" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
    });
  });

  it("says up front when the planting is dated after today", async () => {
    await open(planting({ plantedAt: "2999-01-01T12:00:00.000Z" }));

    expect(
      screen.getByText(/This planting is dated Jan 1, 2999, which hasn't come yet/),
    ).toBeTruthy();
  });

  it("says nothing about the date for a planting that has started", async () => {
    await open();

    expect(screen.queryByText(/hasn't come yet/)).toBeNull();
  });

  it("tells someone without add_observation they can't add one", async () => {
    await open(planting({ capabilities: ["view"] }));

    expect(
      screen.getByText("You don't have permission to add observations to this planting."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save observation" })).toBeNull();
  });

  it("offers to try again when the planting can't be loaded", async () => {
    getPlanting.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    await render(<NewObservationScreen plantingId="p-1" />);
    await act(async () => {});

    expect(screen.getByText("Can't reach the server.")).toBeTruthy();
  });
});
