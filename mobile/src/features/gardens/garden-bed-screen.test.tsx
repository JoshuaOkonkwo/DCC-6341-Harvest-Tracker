import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { bedFlashKey, leaveFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";

import * as api from "./api";
import { GardenBedScreen } from "./garden-bed-screen";
import type { GardenBedDetail } from "./types";

jest.mock("./api");
// The plantings have their own tests. Only what the screen passes them is checked here.
const mockBedPlantings = jest.fn((_props: BedPlantingsProps) => null);
jest.mock("@/features/plantings/bed-plantings", () => ({
  BedPlantings: (props: BedPlantingsProps) => mockBedPlantings(props),
}));
type BedPlantingsProps = {
  editing?: boolean;
  onEditingDone?: (message?: string) => void;
  onEditDetails?: () => void;
};
const plantingsProps = () => mockBedPlantings.mock.lastCall![0];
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
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));
let runFocusEffect: () => void;

const getGardenBed = jest.mocked(api.getGardenBed);
const updateGardenBed = jest.mocked(api.updateGardenBed);
const deleteGardenBed = jest.mocked(api.deleteGardenBed);

function bed(overrides: Partial<GardenBedDetail> = {}): GardenBedDetail {
  return {
    id: "b-1",
    gardenId: "g-1",
    name: "Bed A",
    description: "Sunny",
    qrIdentifier: "qr-1",
    gridRows: 3,
    gridColumns: 4,
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    capabilities: ["view", "create_bed", "edit_bed"],
    ...overrides,
  };
}

async function showScreen() {
  await render(<GardenBedScreen gardenBedId="b-1" />);
  await screen.findByText("Bed A");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  getGardenBed.mockResolvedValue(bed());
  updateGardenBed.mockResolvedValue(bed());
  deleteGardenBed.mockResolvedValue(undefined);
});

describe("GardenBedScreen: messages from the planting screens", () => {
  it("says a planting was added when the person comes back from adding one", async () => {
    await showScreen();

    leaveFlash(bedFlashKey("b-1"), "Planting added.");
    await act(async () => runFocusEffect());

    expect(screen.getByText("Planting added.")).toBeTruthy();
  });
});

describe("GardenBedScreen: its grid", () => {
  it("says the size of the bed's grid", async () => {
    await showScreen();

    expect(screen.getByText("3 × 4 grid")).toBeTruthy();
  });

  it("can resize the grid from the edit form, and says which planting is in the way", async () => {
    updateGardenBed.mockRejectedValue(new ApiError(409, "Move or delete Tomato first."));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.changeText(screen.getByLabelText("Rows"), "1");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGardenBed).toHaveBeenCalledWith("b-1", { gridRows: 1 });
    expect(await screen.findByText("Move or delete Tomato first.")).toBeTruthy();
  });
});

describe("GardenBedScreen: viewing", () => {
  it("shows the bed's name and description", async () => {
    await showScreen();

    expect(screen.getByText("Sunny")).toBeTruthy();
    expect(getGardenBed).toHaveBeenCalledWith("b-1");
  });

  it("offers editing to someone who can edit the garden's beds, with Delete inside it", async () => {
    await showScreen();
    expect(screen.queryByRole("button", { name: "Delete bed" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));

    expect(screen.getByRole("button", { name: "Delete bed" })).toBeTruthy();
  });

  it("opens the bed's QR code, also for someone who can only view", async () => {
    getGardenBed.mockResolvedValue(bed({ capabilities: ["view"] }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "QR code" }));

    expect(mockPush).toHaveBeenCalledWith("/garden-beds/b-1/qr");
  });

  it("offers neither to someone who can only view", async () => {
    getGardenBed.mockResolvedValue(bed({ capabilities: ["view"] }));

    await showScreen();

    expect(screen.queryByRole("button", { name: "Edit bed" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete bed" })).toBeNull();
  });

  it("shows a loading message first", async () => {
    let finish!: (loaded: GardenBedDetail) => void;
    getGardenBed.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    await render(<GardenBedScreen gardenBedId="b-1" />);

    expect(screen.getByText("Loading bed…")).toBeTruthy();
    await act(async () => finish(bed()));

    expect(screen.queryByText("Loading bed…")).toBeNull();
  });

  it("says when the bed is gone or out of reach, with a way back", async () => {
    getGardenBed.mockRejectedValueOnce(new ApiError(404, "Garden bed not found."));
    await render(<GardenBedScreen gardenBedId="b-1" />);

    expect(await screen.findByText("Garden bed not found.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go back" })).toBeTruthy();
  });

  it("gives the reason when the bed can't be loaded, and lets the person try again", async () => {
    getGardenBed.mockRejectedValueOnce(new ApiError(0, "Can't reach the server."));
    await render(<GardenBedScreen gardenBedId="b-1" />);

    expect(await screen.findByText("Can't reach the server.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit bed" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Bed A")).toBeTruthy();
  });
});

describe("GardenBedScreen: editing", () => {
  it("turns into a form with the bed's details, and goes back on Cancel without saving", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    expect(screen.getByLabelText("Name").props.value).toBe("Bed A");
    expect(screen.getByLabelText("Description").props.value).toBe("Sunny");
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByText("Bed A")).toBeTruthy();
    expect(updateGardenBed).not.toHaveBeenCalled();
  });

  it("saves the changes, shows the new details, and says it saved", async () => {
    updateGardenBed.mockResolvedValue(bed({ name: "Raised bed", description: "Shady" }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "  Raised bed ");
    await fireEvent.changeText(screen.getByLabelText("Description"), "Shady");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGardenBed).toHaveBeenCalledWith("b-1", {
      name: "Raised bed",
      description: "Shady",
    });
    expect(await screen.findByText("Raised bed")).toBeTruthy();
    expect(screen.getByText("Shady")).toBeTruthy();
    expect(screen.getByText("Changes saved.")).toBeTruthy();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("clears the description when it is emptied", async () => {
    updateGardenBed.mockResolvedValue(bed({ description: null }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.changeText(screen.getByLabelText("Description"), "   ");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGardenBed).toHaveBeenCalledWith("b-1", { description: null });
  });

  it("explains a problem with the form and stays in it", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(screen.getByText("Enter a name for the bed.")).toBeTruthy();
    expect(updateGardenBed).not.toHaveBeenCalled();
  });

  it("shows the server's reason when it refuses, keeping what was typed", async () => {
    updateGardenBed.mockRejectedValue(
      new ApiError(403, "You do not have permission to update this garden bed."),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Hijacked");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("You do not have permission to update this garden bed."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Name").props.value).toBe("Hijacked");
  });
});

describe("GardenBedScreen: saving only what changed", () => {
  it("sends only the name when only the name was changed", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Raised bed");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGardenBed).toHaveBeenCalledWith("b-1", { name: "Raised bed" });
  });

  it("sends only the description when only the description was changed", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.changeText(screen.getByLabelText("Description"), "Shady");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGardenBed).toHaveBeenCalledWith("b-1", { description: "Shady" });
  });

  it("doesn't call the server, or claim to have saved, when nothing changed", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "  Bed A  ");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGardenBed).not.toHaveBeenCalled();
    expect(screen.queryByText("Changes saved.")).toBeNull();
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByText("Bed A")).toBeTruthy();
  });
});

describe("GardenBedScreen: deleting", () => {
  it("asks first, and can be cancelled", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.press(screen.getByRole("button", { name: "Delete bed" }));
    expect(screen.getByText(/Delete Bed A\?/)).toBeTruthy();
    expect(deleteGardenBed).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Don't delete bed" }));

    expect(screen.queryByText(/Delete Bed A\?/)).toBeNull();
    expect(deleteGardenBed).not.toHaveBeenCalled();
  });

  it("deletes the bed once confirmed, and goes back to the garden it came from", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.press(screen.getByRole("button", { name: "Delete bed" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete bed" }));

    expect(deleteGardenBed).toHaveBeenCalledWith("b-1");
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("opens the garden instead when there is nowhere to go back to", async () => {
    mockCanGoBack = false;
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.press(screen.getByRole("button", { name: "Delete bed" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete bed" }));

    expect(mockReplace).toHaveBeenCalledWith("/gardens/g-1");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("shows the server's reason when it refuses, and stays on the bed", async () => {
    deleteGardenBed.mockRejectedValue(
      new ApiError(403, "You do not have permission to delete this garden bed."),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await fireEvent.press(screen.getByRole("button", { name: "Delete bed" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete bed" }));

    expect(
      await screen.findByText("You do not have permission to delete this garden bed."),
    ).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });
});

describe("GardenBedScreen: editing", () => {
  it("opens arranging for someone who can move plantings, with a way to the details", async () => {
    getGardenBed.mockResolvedValue(bed({ capabilities: ["view", "edit_bed", "edit_planting"] }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    expect(plantingsProps().editing).toBe(true);
    await act(async () => plantingsProps().onEditDetails!());

    expect(screen.getByLabelText("Name").props.value).toBe("Bed A");
  });

  it("goes back to viewing, with the message, when arranging is done", async () => {
    getGardenBed.mockResolvedValue(bed({ capabilities: ["view", "edit_planting"] }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));
    await act(async () => plantingsProps().onEditingDone!("Plantings moved."));

    expect(screen.getByText("Plantings moved.")).toBeTruthy();
    expect(plantingsProps().editing).toBe(false);
  });

  it("goes straight to the details for someone who can edit the bed but not move plantings", async () => {
    getGardenBed.mockResolvedValue(bed({ capabilities: ["view", "edit_bed"] }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));

    expect(screen.getByLabelText("Name")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit details" })).toBeNull();
  });

  it("lets someone who can only move plantings arrange them, without the details or deleting the bed", async () => {
    getGardenBed.mockResolvedValue(bed({ capabilities: ["view", "edit_planting"] }));
    await showScreen();

    expect(screen.queryByRole("button", { name: "Delete bed" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Edit bed" }));

    expect(plantingsProps().editing).toBe(true);
    expect(plantingsProps().onEditDetails).toBeUndefined();
  });
});
