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
    color: null,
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
    gridRows: 3,
    gridColumns: 4,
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
    page([bed(), bed({ id: "b-2", name: "Bed B", description: null })]),
  );
});

describe("GardenScreen", () => {
  it("shows the garden and who it belongs to", async () => {
    await showScreen();

    expect(screen.getByText("By the shed")).toBeTruthy();
    expect(screen.getByText("Personal")).toBeTruthy();
  });

  it("cuts a long description short, with More to read the rest", async () => {
    const description = "Raised beds along the south fence, watered by the drip line. "
      .repeat(4)
      .trim();
    getGarden.mockResolvedValue(garden({ description }));
    await render(<GardenScreen gardenId="g-1" />);

    expect((await screen.findByText(description)).props.numberOfLines).toBe(3);
    await fireEvent.press(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getByText(description).props.numberOfLines).toBeUndefined();
  });

  it("lists the beds, each opening its own page", async () => {
    await showScreen();

    expect(screen.getByText("Sunny")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open Bed B" }));

    expect(mockPush).toHaveBeenCalledWith("/garden-beds/b-2");
  });

  it("adds a bed for someone who can create beds", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(mockPush).toHaveBeenCalledWith("/gardens/g-1/garden-beds/new");
  });

  it("offers no way to add a bed to someone who can only view", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view"] }));

    await showScreen();

    expect(screen.queryByRole("button", { name: "Add bed" })).toBeNull();
  });

  it("says when there are no beds yet, and offers to add one", async () => {
    listGardenBeds.mockResolvedValue(page([]));

    await showScreen();

    expect(await screen.findByText(/No beds yet. Add one/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add bed" })).toBeTruthy();
  });

  it("says only that there are no beds to someone who can't add them", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view"] }));
    listGardenBeds.mockResolvedValue(page([]));

    await showScreen();

    expect(await screen.findByText("No beds yet.")).toBeTruthy();
  });

  it("loads more beds when there are more", async () => {
    listGardenBeds.mockResolvedValueOnce(page([bed()], "c-2"));
    listGardenBeds.mockResolvedValueOnce(page([bed({ id: "b-3", name: "Bed C" })]));
    await showScreen();

    await fireEvent.press(await screen.findByRole("button", { name: "Show more beds" }));

    expect(await screen.findByText("Bed C")).toBeTruthy();
    expect(listGardenBeds).toHaveBeenLastCalledWith("g-1", { cursor: "c-2" });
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

  it("says when the garden is gone or out of reach, with a way back instead of Try again", async () => {
    getGarden.mockRejectedValueOnce(new ApiError(404, "Garden not found."));
    await render(<GardenScreen gardenId="g-1" />);

    expect(await screen.findByText("Garden not found.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Go back" }));
    expect(mockBack).toHaveBeenCalled();
  });

  it("tells someone who can only look that the garden is view only", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view"] }));
    await render(<GardenScreen gardenId="g-1" />);

    expect(await screen.findByText("View only")).toBeTruthy();
  });

  it("doesn't call the garden view only for someone who can change it", async () => {
    await render(<GardenScreen gardenId="g-1" />);

    await screen.findByText("Back yard");
    expect(screen.queryByText("View only")).toBeNull();
  });

  it("gives the reason when the garden can't be loaded, and lets the person try again", async () => {
    getGarden.mockRejectedValueOnce(new ApiError(0, "Can't reach the server."));
    await render(<GardenScreen gardenId="g-1" />);

    expect(await screen.findByText("Can't reach the server.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Add bed/ })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Back yard")).toBeTruthy();
  });

  it("gives the reason when the beds can't be loaded, while still showing the garden", async () => {
    listGardenBeds.mockRejectedValue(new ApiError(0, "Can't reach the server."));

    await showScreen();

    expect(await screen.findByText("Can't reach the server.")).toBeTruthy();
    expect(screen.getByText("Back yard")).toBeTruthy();
  });

  it("refreshes the garden and its beds when the person comes back to it", async () => {
    await showScreen();
    await act(async () => runFocusEffect());
    expect(listGardenBeds).toHaveBeenCalledTimes(1);
    getGarden.mockResolvedValue(garden({ name: "Back garden" }));
    listGardenBeds.mockResolvedValue(page([bed({ id: "b-9", name: "Just added" })]));

    await act(async () => runFocusEffect());

    expect(await screen.findByRole("button", { name: "Open Just added" })).toBeTruthy();
    expect(screen.getByText("Back garden")).toBeTruthy();
    expect(screen.queryByText("Bed A")).toBeNull();
  });
});

describe("editing a garden", () => {
  it("offers Edit only to someone who can manage the garden, with Delete inside it", async () => {
    await showScreen();
    expect(screen.queryByRole("button", { name: "Delete garden" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));

    expect(screen.getByRole("button", { name: "Delete garden" })).toBeTruthy();
  });

  it("leaves Edit and Delete out for someone who can't, even if they can edit its beds", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view", "create_bed", "edit_bed"] }));

    await showScreen();

    expect(screen.queryByRole("button", { name: "Edit garden" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete garden" })).toBeNull();
  });

  it("opens a form with the garden's name and description, and no grid size", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));

    expect(screen.getByLabelText("Name").props.value).toBe("Back yard");
    expect(screen.getByLabelText("Description").props.value).toBe("By the shed");
    expect(screen.queryByLabelText("Rows")).toBeNull();
  });

  it("sends only what changed, and shows the garden as it is now", async () => {
    updateGarden.mockResolvedValue(garden({ name: "Front yard" }));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Front yard");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGarden).toHaveBeenCalledWith("g-1", { name: "Front yard" });
    expect(await screen.findByText("Front yard")).toBeTruthy();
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
    await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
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

    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete garden" }));

    expect(deleteGarden).toHaveBeenCalledWith("g-1");
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("opens the list of gardens instead when there is nowhere to go back to", async () => {
    mockCanGoBack = false;
    deleteGarden.mockResolvedValue(undefined);
    await askToDelete();

    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete garden" }));

    expect(mockReplace).toHaveBeenCalledWith("/gardens");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("changes nothing on Cancel", async () => {
    await askToDelete();

    await fireEvent.press(screen.getByRole("button", { name: "Don't delete garden" }));

    expect(deleteGarden).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete garden" })).toBeTruthy();
  });

  it("stays on the garden, with the reason, when it can't be deleted", async () => {
    deleteGarden.mockRejectedValue(
      new ApiError(403, "You do not have permission to delete this garden."),
    );
    await askToDelete();

    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete garden" }));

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
