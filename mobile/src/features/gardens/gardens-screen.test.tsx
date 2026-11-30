import { act, fireEvent, render, screen, within } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { GardensScreen } from "./gardens-screen";
import type { GardenListItem } from "./types";

jest.mock("./api");
const mockPush = jest.fn();
let runFocusEffect: () => void;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));

const listGardens = jest.mocked(api.listGardens);

function garden(overrides: Partial<GardenListItem> = {}): GardenListItem {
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
    capabilities: ["view"],
    organizationName: null,
    bedCount: 2,
    currentPlantingCount: 5,
    ...overrides,
  };
}

const schoolGarden = garden({
  id: "g-2",
  name: "School garden",
  description: null,
  ownerUserId: null,
  organizationId: "org-1",
  organizationName: "Riverside School",
  bedCount: 0,
  currentPlantingCount: 0,
});

function page(items: GardenListItem[], nextCursor: string | null = null) {
  return { items, nextCursor };
}

beforeEach(() => {
  jest.clearAllMocks();
  listGardens.mockResolvedValue(page([garden(), schoolGarden]));
});

describe("GardensScreen", () => {
  it("shows a loading message, then each garden under whose it is, with its beds and plantings", async () => {
    let finish!: (loaded: ReturnType<typeof page>) => void;
    listGardens.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    await render(<GardensScreen />);
    expect(screen.getByText("Loading gardens…")).toBeTruthy();
    await act(async () => finish(page([garden(), schoolGarden])));

    expect(screen.queryByText("Loading gardens…")).toBeNull();
    const personal = screen.getByTestId("garden-g-1");
    expect(within(personal).getByText("Back yard")).toBeTruthy();
    expect(within(personal).getByText("2 beds, 5 active plantings")).toBeTruthy();
    expect(within(screen.getByTestId("garden-g-2")).getByText("No beds yet")).toBeTruthy();
    // Grouped under whose they are, personal first.
    expect(screen.getByRole("header", { name: "Your gardens" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "Riverside School" })).toBeTruthy();
  });

  it("gives each garden a square with its initials, in its picked colour or an automatic one", async () => {
    listGardens.mockResolvedValue(page([garden({ color: "plum" }), schoolGarden]));
    await render(<GardensScreen />);

    const square = await screen.findByTestId("garden-square-g-1", { includeHiddenElements: true });
    expect(within(square).getByText("BY", { includeHiddenElements: true })).toBeTruthy();
    expect(Object.assign({}, ...[square.props.style].flat()).backgroundColor).toBe("#6B4573");
    // No colour picked: one is worked out from the id, the same every time.
    const automatic = screen.getByTestId("garden-square-g-2", { includeHiddenElements: true });
    expect(Object.assign({}, ...[automatic.props.style].flat()).backgroundColor).toMatch(/^#/);
  });

  it("opens a garden when it is pressed", async () => {
    await render(<GardensScreen />);

    await fireEvent.press(await screen.findByRole("button", { name: "Open School garden" }));

    expect(mockPush).toHaveBeenCalledWith("/gardens/g-2");
  });

  it("starts a new garden", async () => {
    await render(<GardensScreen />);
    await screen.findByText("Back yard");

    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(mockPush).toHaveBeenCalledWith("/gardens/new");
  });

  it.each([
    ["there are gardens", [garden()]],
    ["there are none yet", []],
  ])("opens the QR scanner when %s", async (_name, items) => {
    listGardens.mockResolvedValue(page(items));
    await render(<GardensScreen />);

    await fireEvent.press(await screen.findByRole("button", { name: "Scan a bed's QR code" }));

    expect(mockPush).toHaveBeenCalledWith("/scan");
  });

  it("starts the page with its title", async () => {
    await render(<GardensScreen />);

    expect(await screen.findByRole("header", { name: "Gardens" })).toBeTruthy();
  });

  it("encourages the first garden when there are none", async () => {
    listGardens.mockResolvedValue(page([]));

    await render(<GardensScreen />);

    expect(await screen.findByText("No gardens yet")).toBeTruthy();
    // The empty state's button is the only way to create one, so there aren't two of the same.
    expect(screen.getAllByRole("button", { name: "Create garden" })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));
    expect(mockPush).toHaveBeenCalledWith("/gardens/new");
  });

  it("gives the reason when gardens can't be loaded, and lets the person try again", async () => {
    listGardens.mockRejectedValueOnce(
      new ApiError(0, "Can't reach the server. Check your connection and try again."),
    );
    await render(<GardensScreen />);

    expect(
      await screen.findByText("Can't reach the server. Check your connection and try again."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Back yard")).toBeTruthy();
  });

  it("loads more gardens when there are more", async () => {
    listGardens.mockImplementation(async (options) =>
      options?.cursor === "next"
        ? page([garden({ id: "g-3", name: "Roof garden", description: null })])
        : page([garden()], "next"),
    );
    await render(<GardensScreen />);
    await screen.findByText("Back yard");

    await fireEvent.press(screen.getByRole("button", { name: "Show more gardens" }));

    expect(await screen.findByText("Roof garden")).toBeTruthy();
    expect(screen.getByText("Back yard")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show more gardens" })).toBeNull();
  });

  it("refreshes when the person comes back to it, so a new garden shows up", async () => {
    await render(<GardensScreen />);
    await screen.findByText("Back yard");
    await act(async () => runFocusEffect());
    expect(listGardens).toHaveBeenCalledTimes(1);
    listGardens.mockResolvedValue(
      page([
        garden(),
        schoolGarden,
        garden({ id: "g-9", name: "Just created", description: null }),
      ]),
    );

    await act(async () => runFocusEffect());

    expect(await screen.findByText("Just created")).toBeTruthy();
    expect(listGardens).toHaveBeenCalledTimes(2);
  });

  it("loads the gardens again when pulled down, spinning until they arrive", async () => {
    await render(<GardensScreen />);
    await screen.findByText("Back yard");
    let finish!: (loaded: ReturnType<typeof page>) => void;
    listGardens.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    // The test renderer draws the spinner without its props, so read them off the scroll view.
    const pullControl = () => {
      let node = screen.getByText("Back yard").parent;
      while (node && !("refreshControl" in node.props)) node = node.parent;
      return node!.props.refreshControl.props as { refreshing: boolean; onRefresh: () => void };
    };
    await act(async () => pullControl().onRefresh());

    expect(listGardens).toHaveBeenCalledTimes(2);
    expect(pullControl().refreshing).toBe(true);
    await act(async () =>
      finish(page([garden(), garden({ id: "g-9", name: "Someone else's", description: null })])),
    );
    expect(screen.getByText("Someone else's")).toBeTruthy();
    expect(pullControl().refreshing).toBe(false);
  });
});
