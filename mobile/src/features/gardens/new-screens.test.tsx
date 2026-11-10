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
      gridRows: 5,
      gridColumns: 5,
      isPublic: false,
    });
    expect(mockReplace).toHaveBeenCalledWith("/gardens/g-new");
  });

  it("creates the garden with the grid size the person chose", async () => {
    createGarden.mockResolvedValue({ id: "g-new" } as never);
    await render(<NewGardenScreen />);

    expect(screen.getByLabelText("Rows").props.value).toBe("5");
    await fireEvent.changeText(screen.getByLabelText("Name"), "Back yard");
    await fireEvent.changeText(screen.getByLabelText("Rows"), "4");
    await fireEvent.changeText(screen.getByLabelText("Columns"), "13");
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(createGarden).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Back yard", gridRows: 4, gridColumns: 13 }),
    );
  });

  it("explains a grid size that doesn't fit instead of calling the server", async () => {
    await render(<NewGardenScreen />);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Back yard");
    await fireEvent.changeText(screen.getByLabelText("Columns"), "14");
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(screen.getByText("Enter a number of columns from 1 to 13.")).toBeTruthy();
    expect(createGarden).not.toHaveBeenCalled();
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
      gridRows: 5,
      gridColumns: 5,
      isPublic: false,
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
  it("puts the bed in the cell it was opened for, and says so", async () => {
    createGardenBed.mockResolvedValue({ id: "b-new" } as never);
    await render(<NewGardenBedScreen gardenId="g-1" row={2} column={3} />);

    expect(screen.getByText("This bed will go in row 2, column 3.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Name"), "Bed A");
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(createGardenBed).toHaveBeenCalledWith("g-1", {
      name: "Bed A",
      description: undefined,
      gridRow: 2,
      gridColumn: 3,
    });
    expect(mockReplace).toHaveBeenCalledWith("/garden-beds/b-new");
  });

  it("asks for a cell instead of showing a form when it was opened without one", async () => {
    await render(<NewGardenBedScreen gardenId="g-1" />);

    expect(
      screen.getByText("Choose an empty square on the garden's grid to add a bed there."),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add bed" })).toBeNull();
    expect(createGardenBed).not.toHaveBeenCalled();
  });

  it("goes back to the garden's grid from there", async () => {
    await render(<NewGardenBedScreen gardenId="g-1" />);

    await fireEvent.press(screen.getByRole("button", { name: "Go to the garden" }));

    expect(mockReplace).toHaveBeenCalledWith("/gardens/g-1");
  });

  it("stays on the form, with the reason, when someone else took the cell", async () => {
    createGardenBed.mockRejectedValue(new Error("That spot already has a bed."));
    await render(<NewGardenBedScreen gardenId="g-1" row={1} column={1} />);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Bed A");
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(await screen.findByText("That spot already has a bed.")).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("explains a missing name, naming the bed", async () => {
    await render(<NewGardenBedScreen gardenId="g-1" row={1} column={1} />);

    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(screen.getByText("Enter a name for the bed.")).toBeTruthy();
    expect(createGardenBed).not.toHaveBeenCalled();
  });

  it("goes back on Cancel", async () => {
    await render(<NewGardenBedScreen gardenId="g-1" row={1} column={1} />);

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
