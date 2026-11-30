import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { GardenBedQrScreen } from "./garden-bed-qr-screen";
import * as qrLabel from "./qr-label";
import type { Garden, GardenBedDetail } from "./types";

jest.mock("./api");
jest.mock("./qr-label");

// The real code draws an SVG. This one records what it was asked to draw and hands over a ref that
// gives a fixed PNG, the way react-native-svg's Svg does.
const mockQrCode = jest.fn();
jest.mock("react-native-qrcode-svg", () => ({
  __esModule: true,
  default: (props: { value: string; getRef?: (svg: unknown) => void }) => {
    mockQrCode(props.value);
    props.getRef?.({ toDataURL: (done: (base64: string) => void) => done("cG5n") });
    return null;
  },
}));

const getGardenBed = jest.mocked(api.getGardenBed);
const getGarden = jest.mocked(api.getGarden);
const printBedLabel = jest.mocked(qrLabel.printBedLabel);
const shareBedLabel = jest.mocked(qrLabel.shareBedLabel);

function bed(overrides: Partial<GardenBedDetail> = {}): GardenBedDetail {
  return {
    id: "b-1",
    gardenId: "g-1",
    name: "Bed A",
    description: null,
    qrIdentifier: "qr-1",
    gridRows: 3,
    gridColumns: 4,
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    capabilities: ["view"],
    ...overrides,
  };
}

function garden(): Garden {
  return {
    id: "g-1",
    name: "Back yard",
    description: null,
    ownerUserId: "u-1",
    organizationId: null,
    isPublic: false,
    color: null,
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    capabilities: ["view"],
    organizationName: null,
  };
}

const expectedLabel = { bedName: "Bed A", gardenName: "Back yard", qrPng: "cG5n" };

async function showScreen() {
  await render(<GardenBedQrScreen gardenBedId="b-1" />);
  await screen.findByText("Bed A");
}

beforeEach(() => {
  jest.clearAllMocks();
  getGardenBed.mockResolvedValue(bed());
  getGarden.mockResolvedValue(garden());
  printBedLabel.mockResolvedValue(undefined);
  shareBedLabel.mockResolvedValue(undefined);
});

describe("GardenBedQrScreen: showing the code", () => {
  it("draws the bed's link with the bed and garden names", async () => {
    await showScreen();

    expect(mockQrCode).toHaveBeenLastCalledWith("harvesttracker-d6ht://beds/qr/qr-1");
    expect(screen.getByLabelText("QR code for Bed A")).toBeTruthy();
    expect(screen.getByText("Back yard")).toBeTruthy();
    expect(getGardenBed).toHaveBeenCalledWith("b-1");
    expect(getGarden).toHaveBeenCalledWith("g-1");
  });

  it("shows the code to someone who can only view the bed", async () => {
    await showScreen();

    expect(screen.getByRole("button", { name: "Print label" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Share as PDF" })).toBeTruthy();
  });

  it("shows the same code after the bed is renamed", async () => {
    getGardenBed.mockResolvedValue(bed({ name: "Raised bed 2" }));

    await render(<GardenBedQrScreen gardenBedId="b-1" />);
    await screen.findByText("Raised bed 2");

    expect(mockQrCode).toHaveBeenLastCalledWith("harvesttracker-d6ht://beds/qr/qr-1");
  });

  it("shows a loading message first", async () => {
    let finish!: (loaded: GardenBedDetail) => void;
    getGardenBed.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    await render(<GardenBedQrScreen gardenBedId="b-1" />);

    expect(screen.getByText("Loading QR code…")).toBeTruthy();
    await act(async () => finish(bed()));
    expect(await screen.findByText("Bed A")).toBeTruthy();
  });

  it("gives the reason when the bed can't be shown, and lets the person try again", async () => {
    getGardenBed.mockRejectedValueOnce(new ApiError(404, "Garden bed not found."));
    await render(<GardenBedQrScreen gardenBedId="b-1" />);

    expect(await screen.findByText("Garden bed not found.")).toBeTruthy();
    expect(mockQrCode).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Bed A")).toBeTruthy();
  });

  it("gives the reason when the garden can't be loaded", async () => {
    getGarden.mockRejectedValueOnce(new ApiError(404, "Garden not found."));
    await render(<GardenBedQrScreen gardenBedId="b-1" />);

    expect(await screen.findByText("Garden not found.")).toBeTruthy();
    expect(mockQrCode).not.toHaveBeenCalled();
  });
});

describe("GardenBedQrScreen: printing and sharing", () => {
  it("prints a label with the code as an image", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Print label" }));

    expect(printBedLabel).toHaveBeenCalledWith(expectedLabel);
  });

  it("shares the label as a PDF", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Share as PDF" }));

    expect(shareBedLabel).toHaveBeenCalledWith(expectedLabel);
  });

  it("says why printing failed, and clears it when sharing instead", async () => {
    printBedLabel.mockRejectedValue(new Error("The label wasn't printed. Try again."));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Print label" }));
    expect(await screen.findByText("The label wasn't printed. Try again.")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Share as PDF" }));
    expect(screen.queryByText("The label wasn't printed. Try again.")).toBeNull();
  });

  it("says why sharing failed", async () => {
    shareBedLabel.mockRejectedValue(new Error("Sharing isn't available on this device."));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Share as PDF" }));

    expect(await screen.findByText("Sharing isn't available on this device.")).toBeTruthy();
  });

  it("doesn't start a second print or share while one is running", async () => {
    let finish!: () => void;
    printBedLabel.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Print label" }));
    await fireEvent.press(screen.getByRole("button", { name: "Print label" }));
    await fireEvent.press(screen.getByRole("button", { name: "Share as PDF" }));

    expect(printBedLabel).toHaveBeenCalledTimes(1);
    expect(shareBedLabel).not.toHaveBeenCalled();
    await act(async () => finish());
  });
});
