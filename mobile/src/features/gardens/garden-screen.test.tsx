import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { GardenScreen } from "./garden-screen";
import type { Garden, GardenBed } from "./types";

jest.mock("./api");
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
let runFocusEffect: () => void;
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => mockCanGoBack,
  }),
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));

const getGarden = jest.mocked(api.getGarden);
const listGardenBeds = jest.mocked(api.listGardenBeds);
const updateGarden = jest.mocked(api.updateGarden);
const deleteGarden = jest.mocked(api.deleteGarden);

function garden(overrides: Partial<Garden> = {}): Garden {
  return {
    id: "g-1",
    name: "Back yard",
    description: "By the shed",
    ownerUserId: "u-1",
    organizationId: null,
    isPublic: false,
    gridRows: 3,
    gridColumns: 4,
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    capabilities: ["view", "create_bed", "edit_bed", "edit_garden"],
    ...overrides,
  };
}

function bed(overrides: Partial<GardenBed> = {}): GardenBed {
  return {
    id: "b-1",
    gardenId: "g-1",
    name: "Bed A",
    description: "Sunny",
    qrIdentifier: "qr-1",
    gridRow: 1,
    gridColumn: 1,
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

function page(items: GardenBed[], nextCursor: string | null = null) {
  return { items, nextCursor };
}

async function showScreen() {
  await render(<GardenScreen gardenId="g-1" />);
  await screen.findByText("Back yard");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  getGarden.mockResolvedValue(garden());
  listGardenBeds.mockResolvedValue(
    page([bed(), bed({ id: "b-2", name: "Bed B", description: null, gridRow: 2, gridColumn: 2 })]),
  );
});

describe("GardenScreen", () => {
  it("shows the garden, who it belongs to, and the size of its grid", async () => {
    await showScreen();

    expect(screen.getByText("By the shed")).toBeTruthy();
    expect(screen.getByText("Personal")).toBeTruthy();
    expect(screen.getByText("3 × 4 grid")).toBeTruthy();
  });

  it("lays the beds out on the grid, each in its cell, loading as many as the API allows at once", async () => {
    await showScreen();

    expect(screen.getByRole("button", { name: "Open Bed A, row 1, column 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Bed B, row 2, column 2" })).toBeTruthy();
    expect(listGardenBeds).toHaveBeenCalledWith("g-1", { cursor: undefined, limit: 100 });
  });

  it("opens a bed when its cell is pressed", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Open Bed B, row 2, column 2" }));

    expect(mockPush).toHaveBeenCalledWith("/garden-beds/b-2");
  });

  it("adds a bed at an empty cell when it is pressed, to someone who can create beds", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Add bed at row 3, column 4" }));

    expect(mockPush).toHaveBeenCalledWith("/gardens/g-1/garden-beds/new?row=3&column=4");
  });

  it("shows empty cells but offers no way to add a bed to someone who can only view", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view"] }));

    await showScreen();

    expect(screen.queryByRole("button", { name: /^Add bed/ })).toBeNull();
    expect(screen.getByLabelText("Row 3, column 4, empty")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Bed A, row 1, column 1" })).toBeTruthy();
  });

  it("has no way to add a bed except through an empty cell", async () => {
    await showScreen();

    expect(screen.queryByRole("button", { name: "Add bed" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add bed without a spot" })).toBeNull();
    expect(screen.queryByText("Not on the grid")).toBeNull();
  });

  it("says when there are no beds yet, and how to add one", async () => {
    listGardenBeds.mockResolvedValue(page([]));

    await showScreen();

    expect(await screen.findByText("No beds yet. Tap a + to add one.")).toBeTruthy();
  });

  it("says only that there are no beds to someone who can't add them", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view"] }));
    listGardenBeds.mockResolvedValue(page([]));

    await showScreen();

    expect(await screen.findByText("No beds yet.")).toBeTruthy();
  });

  it("links an organization garden to who can access it, passing the organization along", async () => {
    getGarden.mockResolvedValue(
      garden({
        ownerUserId: null,
        organizationId: "org-1",
        name: "School garden",
        capabilities: ["view", "manage_permissions"],
      }),
    );
    await render(<GardenScreen gardenId="g-1" />);
    await screen.findByText("School garden");

    expect(screen.getByText("Organization")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Who can access this garden" }));

    expect(mockPush).toHaveBeenCalledWith("/gardens/g-1/access?organizationId=org-1");
  });

  it("has no access link on a personal garden", async () => {
    await showScreen();

    expect(screen.queryByRole("button", { name: "Who can access this garden" })).toBeNull();
  });

  it("gives the reason when the garden can't be shown, and lets the person try again", async () => {
    getGarden.mockRejectedValueOnce(new ApiError(404, "Garden not found."));
    await render(<GardenScreen gardenId="g-1" />);

    expect(await screen.findByText("Garden not found.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Add bed/ })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Back yard")).toBeTruthy();
  });

  it("gives the reason when the beds can't be loaded, while still showing the garden", async () => {
    listGardenBeds.mockRejectedValueOnce(
      new ApiError(0, "Can't reach the server. Check your connection and try again."),
    );

    await showScreen();

    expect(
      await screen.findByText("Can't reach the server. Check your connection and try again."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Open Bed A, row 1, column 1" })).toBeTruthy();
  });

  it("keeps loading pages until every bed is on the grid, without being asked", async () => {
    listGardenBeds.mockImplementation(async (_garden, options) =>
      options?.cursor === "next"
        ? page([bed({ id: "b-3", name: "Bed C", gridRow: 3, gridColumn: 3 })])
        : page([bed()], "next"),
    );

    await showScreen();

    expect(await screen.findByRole("button", { name: "Open Bed C, row 3, column 3" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Bed A, row 1, column 1" })).toBeTruthy();
    expect(listGardenBeds).toHaveBeenCalledWith("g-1", { cursor: "next", limit: 100 });
    expect(screen.queryByRole("button", { name: "Show more beds" })).toBeNull();
  });

  it("offers to try again when a later page can't be loaded", async () => {
    listGardenBeds.mockImplementation(async (_garden, options) => {
      if (options?.cursor !== "next") return page([bed()], "next");
      throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
    });
    await showScreen();

    expect(
      await screen.findByText("Can't reach the server. Check your connection and try again."),
    ).toBeTruthy();
    // Some beds haven't arrived, so any empty-looking cell might not be empty: none offers "+".
    expect(screen.queryByRole("button", { name: /^Add bed at row/ })).toBeNull();
    listGardenBeds.mockImplementation(async (_garden, options) =>
      options?.cursor === "next"
        ? page([bed({ id: "b-3", name: "Bed C", gridRow: 3, gridColumn: 3 })])
        : page([bed()], "next"),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Show more beds" }));

    expect(await screen.findByRole("button", { name: "Open Bed C, row 3, column 3" })).toBeTruthy();
    // Every bed is here now, so empty cells can add beds again.
    expect(screen.getByRole("button", { name: "Add bed at row 1, column 2" })).toBeTruthy();
  });

  it("refreshes the garden and its beds when the person comes back to it", async () => {
    await showScreen();
    await act(async () => runFocusEffect());
    expect(listGardenBeds).toHaveBeenCalledTimes(1);
    getGarden.mockResolvedValue(garden({ name: "Back garden" }));
    listGardenBeds.mockResolvedValue(page([bed({ id: "b-9", name: "Just added" })]));

    await act(async () => runFocusEffect());

    expect(
      await screen.findByRole("button", { name: "Open Just added, row 1, column 1" }),
    ).toBeTruthy();
    expect(screen.getByText("Back garden")).toBeTruthy();
    expect(screen.queryByText("Bed A")).toBeNull();
  });
});

describe("editing a garden", () => {
  it("offers Edit and Delete only to someone who can manage the garden", async () => {
    await showScreen();
    expect(screen.getByRole("button", { name: "Edit garden" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete garden" })).toBeTruthy();
  });

  it("leaves Edit and Delete out for someone who can't, even if they can edit its beds", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view", "create_bed", "edit_bed"] }));

    await showScreen();

    expect(screen.queryByRole("button", { name: "Edit garden" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete garden" })).toBeNull();
  });

  it("opens a form with the garden's name, description and size", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));

    expect(screen.getByLabelText("Name").props.value).toBe("Back yard");
    expect(screen.getByLabelText("Description").props.value).toBe("By the shed");
    expect(screen.getByLabelText("Rows").props.value).toBe("3");
    expect(screen.getByLabelText("Columns").props.value).toBe("4");
  });

  it("sends only what changed, and shows the garden as it is now", async () => {
    updateGarden.mockResolvedValue(garden({ name: "Front yard", gridRows: 6 }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Front yard");
    await fireEvent.changeText(screen.getByLabelText("Rows"), "6");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGarden).toHaveBeenCalledWith("g-1", { name: "Front yard", gridRows: 6 });
    expect(await screen.findByText("Front yard")).toBeTruthy();
    expect(screen.getByText("6 × 4 grid")).toBeTruthy();
    expect(screen.getByText("Changes saved.")).toBeTruthy();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("just closes the form when nothing changed", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGarden).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByText("Back yard")).toBeTruthy();
  });

  it("explains a size that doesn't fit without asking the server", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
    await fireEvent.changeText(screen.getByLabelText("Columns"), "20");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(screen.getByText("Enter a number of columns from 1 to 13.")).toBeTruthy();
    expect(updateGarden).not.toHaveBeenCalled();
  });

  it("says which bed is in the way when the garden can't shrink, and keeps what was typed", async () => {
    updateGarden.mockRejectedValue(new ApiError(409, "Move or delete Bed B first."));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
    await fireEvent.changeText(screen.getByLabelText("Rows"), "1");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Move or delete Bed B first.")).toBeTruthy();
    expect(screen.getByLabelText("Rows").props.value).toBe("1");
  });

  it("closes the form on Cancel without saving", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Something else");
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(updateGarden).not.toHaveBeenCalled();
    expect(screen.getByText("Back yard")).toBeTruthy();
  });
});

describe("deleting a garden", () => {
  async function askToDelete() {
    await showScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Delete garden" }));
  }

  it("asks first, saying what else goes with it", async () => {
    await askToDelete();

    expect(
      screen.getByText(
        "Delete Back yard? This also deletes all its beds and everything recorded in them, and it can't be undone.",
      ),
    ).toBeTruthy();
    expect(deleteGarden).not.toHaveBeenCalled();
  });

  it("deletes the garden once confirmed, and goes back to where it was opened from", async () => {
    deleteGarden.mockResolvedValue(undefined);
    await askToDelete();

    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete Back yard" }));

    expect(deleteGarden).toHaveBeenCalledWith("g-1");
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("opens the list of gardens instead when there is nowhere to go back to", async () => {
    mockCanGoBack = false;
    deleteGarden.mockResolvedValue(undefined);
    await askToDelete();

    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete Back yard" }));

    expect(mockReplace).toHaveBeenCalledWith("/gardens");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("changes nothing on Cancel", async () => {
    await askToDelete();

    await fireEvent.press(screen.getByRole("button", { name: "Cancel deleting Back yard" }));

    expect(deleteGarden).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete garden" })).toBeTruthy();
  });

  it("stays on the garden, with the reason, when it can't be deleted", async () => {
    deleteGarden.mockRejectedValue(
      new ApiError(403, "You do not have permission to delete this garden."),
    );
    await askToDelete();

    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete Back yard" }));

    expect(
      await screen.findByText("You do not have permission to delete this garden."),
    ).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("GardenScreen access and public", () => {
  it("leaves out who can access the garden for someone who can't manage it", async () => {
    getGarden.mockResolvedValue(garden({ ownerUserId: null, organizationId: "org-1" }));

    await showScreen();

    expect(screen.queryByRole("button", { name: "Who can access this garden" })).toBeNull();
  });

  it("marks a public garden", async () => {
    getGarden.mockResolvedValue(garden({ isPublic: true }));

    await showScreen();

    expect(screen.getByText("Public")).toBeTruthy();
  });

  it("can make a garden public from the edit form", async () => {
    getGarden.mockResolvedValue(garden());
    updateGarden.mockResolvedValue(garden({ isPublic: true }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
    await fireEvent.press(screen.getByRole("switch", { name: "Public" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGarden).toHaveBeenCalledWith("g-1", { isPublic: true });
  });
});
