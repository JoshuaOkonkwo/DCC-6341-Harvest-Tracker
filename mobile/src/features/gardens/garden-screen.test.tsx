import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { GardenScreen } from "./garden-screen";
import type { Garden, GardenBedListItem } from "./types";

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
  // The screen puts its gear in the top bar. Here it's drawn in place, so tests can press it.
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => React.ReactNode } }) =>
      options?.headerRight?.() ?? null,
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
    organizationName: null,
    ...overrides,
  };
}

function bed(overrides: Partial<GardenBedListItem> = {}): GardenBedListItem {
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
    plantedCells: [],
    ...overrides,
  };
}

function page(items: GardenBedListItem[], nextCursor: string | null = null) {
  return { items, nextCursor };
}

async function showScreen() {
  await render(<GardenScreen gardenId="g-1" />);
  await screen.findByText("Back yard");
}

async function openMenu() {
  await fireEvent.press(screen.getByRole("button", { name: "Garden options" }));
}

async function startEditing() {
  await openMenu();
  await fireEvent.press(screen.getByRole("button", { name: "Edit garden" }));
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
    expect(screen.getByText("Your garden")).toBeTruthy();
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

  it("lists the beds with how full each is, each opening its own page", async () => {
    listGardenBeds.mockResolvedValue(
      page([
        bed({
          plantedCells: [
            { gridRow: 1, gridColumn: 1 },
            { gridRow: 2, gridColumn: 3 },
          ],
        }),
        bed({ id: "b-2", name: "Bed B", description: null }),
      ]),
    );
    await showScreen();

    expect(screen.getByText("2 of 12 spaces planted")).toBeTruthy();
    expect(screen.getByText("0 of 12 spaces planted")).toBeTruthy();
    expect(
      screen.getAllByTestId("mini-cell-planted", { includeHiddenElements: true }),
    ).toHaveLength(2);
    await fireEvent.press(
      screen.getByRole("button", { name: "Open Bed B, 0 of 12 spaces planted" }),
    );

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

    await openMenu();
    expect(screen.queryByRole("button", { name: "Edit garden" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Who can access" }));

    expect(mockPush).toHaveBeenCalledWith("/gardens/g-1/access?organizationId=org-1");
  });

  it("names the garden's organization, which opens it", async () => {
    getGarden.mockResolvedValue(
      garden({ ownerUserId: null, organizationId: "org-1", organizationName: "Maple Club" }),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("link", { name: "Open Maple Club" }));

    expect(mockPush).toHaveBeenCalledWith("/organizations/org-1");
  });

  it("only says it's an organization's garden when the organization isn't named", async () => {
    getGarden.mockResolvedValue(
      garden({ ownerUserId: null, organizationId: "org-1", capabilities: ["view"] }),
    );
    await showScreen();

    expect(screen.getByText("Organization garden")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("calls someone else's public garden a personal garden", async () => {
    getGarden.mockResolvedValue(garden({ isPublic: true, capabilities: ["view"] }));
    await showScreen();

    expect(screen.getByText("Personal garden")).toBeTruthy();
  });

  it("has no access option on a personal garden", async () => {
    await showScreen();
    await openMenu();

    expect(screen.queryByRole("button", { name: "Who can access" })).toBeNull();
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

    expect(
      await screen.findByRole("button", { name: "Open Just added, 0 of 12 spaces planted" }),
    ).toBeTruthy();
    expect(screen.getByText("Back garden")).toBeTruthy();
    expect(screen.queryByText("Bed A")).toBeNull();
  });
});

describe("editing a garden", () => {
  it("offers Edit and Delete in the gear menu to someone who can manage the garden", async () => {
    await showScreen();
    expect(screen.queryByRole("button", { name: "Edit garden" })).toBeNull();

    await openMenu();

    expect(screen.getByRole("button", { name: "Edit garden" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete garden" })).toBeTruthy();
  });

  it("has no gear for someone who can't change the garden, even if they can edit its beds", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view", "create_bed", "edit_bed"] }));

    await showScreen();

    expect(screen.queryByRole("button", { name: "Garden options" })).toBeNull();
  });

  it("hides the gear while the form is open", async () => {
    await showScreen();
    await startEditing();

    expect(screen.queryByRole("button", { name: "Garden options" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete garden" })).toBeNull();
  });

  it("opens a form with the garden's name and description, and no grid size", async () => {
    await showScreen();

    await startEditing();

    expect(screen.getByLabelText("Name").props.value).toBe("Back yard");
    expect(screen.getByLabelText("Description").props.value).toBe("By the shed");
    expect(screen.queryByLabelText("Rows")).toBeNull();
  });

  it("sends only what changed, and shows the garden as it is now", async () => {
    updateGarden.mockResolvedValue(garden({ name: "Front yard" }));
    await showScreen();

    await startEditing();
    await fireEvent.changeText(screen.getByLabelText("Name"), "Front yard");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGarden).toHaveBeenCalledWith("g-1", { name: "Front yard" });
    expect(await screen.findByText("Front yard")).toBeTruthy();
    expect(screen.getByText("Changes saved.")).toBeTruthy();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("just closes the form when nothing changed", async () => {
    await showScreen();

    await startEditing();
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGarden).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByText("Back yard")).toBeTruthy();
  });

  it("closes the form on Cancel without saving", async () => {
    await showScreen();

    await startEditing();
    await fireEvent.changeText(screen.getByLabelText("Name"), "Something else");
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(updateGarden).not.toHaveBeenCalled();
    expect(screen.getByText("Back yard")).toBeTruthy();
  });
});

describe("deleting a garden", () => {
  async function askToDelete() {
    await showScreen();
    await openMenu();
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

    await openMenu();

    expect(screen.queryByRole("button", { name: "Who can access" })).toBeNull();
  });

  it("says when anyone with the link can view the garden", async () => {
    getGarden.mockResolvedValue(garden({ isPublic: true }));

    await showScreen();

    expect(screen.getByText("Anyone with the link can view")).toBeTruthy();
  });

  it("doesn't say so for a private garden", async () => {
    await showScreen();

    expect(screen.queryByText("Anyone with the link can view")).toBeNull();
  });

  it("can make a garden public from the edit form", async () => {
    getGarden.mockResolvedValue(garden());
    updateGarden.mockResolvedValue(garden({ isPublic: true }));
    await showScreen();

    await startEditing();
    await fireEvent.press(screen.getByRole("switch", { name: "Public" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateGarden).toHaveBeenCalledWith("g-1", { isPublic: true });
  });
});
