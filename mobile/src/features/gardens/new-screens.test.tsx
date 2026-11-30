import { fireEvent, render, screen } from "@testing-library/react-native";

import * as api from "./api";
import { NewGardenBedScreen } from "./new-garden-bed-screen";
import { NewGardenScreen } from "./new-garden-screen";

jest.mock("./api");
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, back: mockBack }),
}));

const createGarden = jest.mocked(api.createGarden);
const createGardenBed = jest.mocked(api.createGardenBed);

beforeEach(() => {
  jest.clearAllMocks();
});

describe("NewGardenScreen", () => {
  it("creates a personal garden and opens it", async () => {
    createGarden.mockResolvedValue({ id: "g-new" } as never);
    await render(<NewGardenScreen />);

    await fireEvent.changeText(screen.getByLabelText("Name"), " Back yard ");
    await fireEvent.changeText(screen.getByLabelText("Description"), "By the shed");
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(createGarden).toHaveBeenCalledWith({
      name: "Back yard",
      description: "By the shed",
      isPublic: false,
      // A new garden starts on a colour picked at random.
      color: expect.stringMatching(/^(green|teal|blue|indigo|plum|rose|amber|slate)$/),
    });
    expect(mockReplace).toHaveBeenCalledWith("/gardens/g-new");
  });

  it("creates an organization's garden when opened from the organization", async () => {
    createGarden.mockResolvedValue({ id: "g-org" } as never);
    await render(<NewGardenScreen organizationId="o-1" />);

    expect(screen.getByText(/will belong to the organization/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Name"), "North plot");
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(createGarden).toHaveBeenCalledWith({
      name: "North plot",
      description: undefined,
      organizationId: "o-1",
      isPublic: false,
      // A new garden starts on a colour picked at random.
      color: expect.stringMatching(/^(green|teal|blue|indigo|plum|rose|amber|slate)$/),
    });
    expect(mockReplace).toHaveBeenCalledWith("/gardens/g-org");
  });

  it("explains a missing name instead of calling the server", async () => {
    await render(<NewGardenScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(screen.getByText("Enter a name for the garden.")).toBeTruthy();
    expect(createGarden).not.toHaveBeenCalled();
  });

  it("stays on the form, with the reason, when the server refuses", async () => {
    createGarden.mockRejectedValue(
      new Error("Something went wrong on our side. Please try again."),
    );
    await render(<NewGardenScreen />);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Back yard");
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(
      await screen.findByText("Something went wrong on our side. Please try again."),
    ).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("goes back on Cancel", async () => {
    await render(<NewGardenScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

describe("NewGardenBedScreen", () => {
  it("adds a bed with a 5 by 5 grid unless the person changes it, then opens it", async () => {
    createGardenBed.mockResolvedValue({ id: "b-new" } as never);
    await render(<NewGardenBedScreen gardenId="g-1" />);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Bed A");
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(createGardenBed).toHaveBeenCalledWith("g-1", {
      name: "Bed A",
      description: undefined,
      gridRows: 5,
      gridColumns: 5,
    });
    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-new");
  });

  it("uses the grid size the person chose", async () => {
    createGardenBed.mockResolvedValue({ id: "b-new" } as never);
    await render(<NewGardenBedScreen gardenId="g-1" />);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Bed A");
    await fireEvent.changeText(screen.getByLabelText("Rows"), "4");
    await fireEvent.changeText(screen.getByLabelText("Columns"), "13");
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(createGardenBed).toHaveBeenCalledWith(
      "g-1",
      expect.objectContaining({ gridRows: 4, gridColumns: 13 }),
    );
  });

  it("explains a grid size that doesn't fit instead of calling the server", async () => {
    await render(<NewGardenBedScreen gardenId="g-1" />);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Bed A");
    await fireEvent.changeText(screen.getByLabelText("Rows"), "14");
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(screen.getByText("Enter a number of rows from 1 to 13.")).toBeTruthy();
    expect(createGardenBed).not.toHaveBeenCalled();
  });

  it("explains a missing name, naming the bed", async () => {
    await render(<NewGardenBedScreen gardenId="g-1" />);

    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(screen.getByText("Enter a name for the bed.")).toBeTruthy();
  });

  it("goes back on Cancel", async () => {
    await render(<NewGardenBedScreen gardenId="g-1" />);

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(mockBack).toHaveBeenCalled();
  });
});
