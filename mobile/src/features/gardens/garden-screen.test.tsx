import { act, fireEvent, render, screen, within } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { GardenScreen } from "./garden-screen";
import type { Garden, GardenBed } from "./types";

jest.mock("./api");
const mockPush = jest.fn();
let runFocusEffect: () => void;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));

const getGarden = jest.mocked(api.getGarden);
const listGardenBeds = jest.mocked(api.listGardenBeds);

function garden(overrides: Partial<Garden> = {}): Garden {
  return {
    id: "g-1",
    name: "Back yard",
    description: "By the shed",
    ownerUserId: "u-1",
    organizationId: null,
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    capabilities: ["view", "create_bed", "edit_bed"],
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
  getGarden.mockResolvedValue(garden());
  listGardenBeds.mockResolvedValue(
    page([bed(), bed({ id: "b-2", name: "Bed B", description: null })]),
  );
});

describe("GardenScreen", () => {
  it("shows the garden and its beds", async () => {
    await showScreen();

    expect(screen.getByText("By the shed")).toBeTruthy();
    expect(screen.getByText("Personal")).toBeTruthy();
    const first = screen.getByTestId("bed-b-1");
    expect(within(first).getByText("Bed A")).toBeTruthy();
    expect(within(first).getByText("Sunny")).toBeTruthy();
    expect(within(screen.getByTestId("bed-b-2")).getByText("Bed B")).toBeTruthy();
    expect(listGardenBeds).toHaveBeenCalledWith("g-1", { cursor: undefined });
  });

  it("opens a bed when it is pressed", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Open Bed B" }));

    expect(mockPush).toHaveBeenCalledWith("/garden-beds/b-2");
  });

  it("offers to add a bed to someone who can create beds", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(mockPush).toHaveBeenCalledWith("/gardens/g-1/garden-beds/new");
  });

  it("doesn't offer to add a bed to someone who can only view", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view"] }));

    await showScreen();

    expect(screen.queryByRole("button", { name: "Add bed" })).toBeNull();
  });

  it("says when there are no beds yet, and how to add one", async () => {
    listGardenBeds.mockResolvedValue(page([]));

    await showScreen();
    expect(
      await screen.findByText("No beds yet. Add one to start recording what you grow."),
    ).toBeTruthy();
  });

  it("says only that there are no beds to someone who can't add them", async () => {
    getGarden.mockResolvedValue(garden({ capabilities: ["view"] }));
    listGardenBeds.mockResolvedValue(page([]));

    await showScreen();

    expect(await screen.findByText("No beds yet.")).toBeTruthy();
  });

  it("links an organization garden to who can access it, passing the organization along", async () => {
    getGarden.mockResolvedValue(
      garden({ ownerUserId: null, organizationId: "org-1", name: "School garden" }),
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
    expect(screen.queryByRole("button", { name: "Add bed" })).toBeNull();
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
    expect(await screen.findByText("Bed A")).toBeTruthy();
  });

  it("loads more beds when there are more", async () => {
    listGardenBeds.mockImplementation(async (_garden, options) =>
      options?.cursor === "next"
        ? page([bed({ id: "b-3", name: "Bed C" })])
        : page([bed()], "next"),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Show more beds" }));

    expect(await screen.findByText("Bed C")).toBeTruthy();
    expect(screen.getByText("Bed A")).toBeTruthy();
  });

  it("refreshes the garden and its beds when the person comes back to it", async () => {
    await showScreen();
    await act(async () => runFocusEffect());
    expect(listGardenBeds).toHaveBeenCalledTimes(1);
    getGarden.mockResolvedValue(garden({ name: "Back garden" }));
    listGardenBeds.mockResolvedValue(page([bed({ id: "b-9", name: "Just added" })]));

    await act(async () => runFocusEffect());

    expect(await screen.findByText("Just added")).toBeTruthy();
    expect(screen.getByText("Back garden")).toBeTruthy();
    expect(screen.queryByText("Bed A")).toBeNull();
  });
});
