import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { getRecentUnits, rememberUnit } from "./recent-units";
import { UnitField } from "./unit-field";
import * as unitsApi from "./units-api";

jest.mock("./units-api");

const listUsedUnits = jest.mocked(unitsApi.listUsedUnits);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  listUsedUnits.mockResolvedValue({
    thisGarden: [
      { unit: "flats", count: 12 },
      { unit: "sets", count: 1 },
    ],
    elsewhere: [{ unit: "slips", count: 3 }],
  });
});

async function openPicker() {
  await fireEvent.press(screen.getByRole("button", { name: "Other unit" }));
}

describe("UnitField: standard units", () => {
  it("shows the standard units in labeled groups and picks one", async () => {
    const onChange = jest.fn();
    await render(<UnitField gardenBedId="b-1" value="" onChange={onChange} />);

    expect(screen.getByText("Count")).toBeTruthy();
    expect(screen.getByText("Length")).toBeTruthy();
    expect(screen.getByText("Weight")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "row m" }));

    expect(onChange).toHaveBeenCalledWith("row m");
    expect(await getRecentUnits()).toEqual([]);
  });

  it("marks the chosen unit, ignoring capitals", async () => {
    await render(<UnitField gardenBedId="b-1" value="Seeds" onChange={jest.fn()} />);

    expect(screen.getByRole("radio", { name: "seeds" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "plants" })).not.toBeChecked();
  });

  it("shows its error", async () => {
    await render(
      <UnitField gardenBedId="b-1" value="" onChange={jest.fn()} error="Choose a unit." />,
    );

    expect(screen.getByText("Choose a unit.")).toBeTruthy();
  });
});

describe("UnitField: custom units", () => {
  it("shows a custom unit as a chosen chip that can be cleared", async () => {
    const onChange = jest.fn();
    await render(<UnitField gardenBedId="b-1" value="cloves" onChange={onChange} />);

    expect(screen.getByRole("radio", { name: "cloves" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Clear unit cloves" }));

    expect(onChange).toHaveBeenCalledWith("");
  });

  it("loads units only once the picker is opened", async () => {
    await render(<UnitField gardenBedId="b-1" value="" onChange={jest.fn()} />);
    expect(listUsedUnits).not.toHaveBeenCalled();

    await openPicker();

    expect(listUsedUnits).toHaveBeenCalledWith("b-1");
  });

  it("lists recent, this garden's, and elsewhere's units, and picks one", async () => {
    await rememberUnit("cloves");
    const onChange = jest.fn();
    await render(<UnitField gardenBedId="b-1" value="" onChange={onChange} />);

    await openPicker();

    expect(await screen.findByText("Used in this garden")).toBeTruthy();
    expect(await screen.findByText("Recent on this phone")).toBeTruthy();
    expect(screen.getByText("Used in your other gardens")).toBeTruthy();
    expect(screen.getByText("12 times")).toBeTruthy();
    expect(screen.getByText("1 time")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "flats, used 12 times" }));

    expect(onChange).toHaveBeenCalledWith("flats");
    expect(screen.queryByText("Choose a unit")).toBeNull();
    expect(await getRecentUnits()).toEqual(["flats", "cloves"]);
  });

  it("lists only custom units, since standard ones have their own chips", async () => {
    listUsedUnits.mockResolvedValue({
      thisGarden: [
        { unit: "seeds", count: 40 },
        { unit: "flats", count: 12 },
      ],
      elsewhere: [{ unit: "LB", count: 5 }],
    });
    await render(<UnitField gardenBedId="b-1" value="" onChange={jest.fn()} />);

    await openPicker();

    expect(await screen.findByRole("button", { name: "flats, used 12 times" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "seeds, used 40 times" })).toBeNull();
    expect(screen.queryByText("Used in your other gardens")).toBeNull();
  });

  it("narrows the lists as you search, and offers a new unit", async () => {
    const onChange = jest.fn();
    await render(<UnitField gardenBedId="b-1" value="" onChange={onChange} />);
    await openPicker();
    await screen.findByText("Used in this garden");

    await fireEvent.changeText(screen.getByLabelText("Search or type a new unit"), "sl");
    expect(screen.queryByText("flats")).toBeNull();
    expect(screen.getByText("slips")).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Search or type a new unit"), " clumps ");
    await fireEvent.press(screen.getByRole("button", { name: '+ Use "clumps"' }));

    expect(onChange).toHaveBeenCalledWith("clumps");
    expect(await getRecentUnits()).toEqual(["clumps"]);
  });

  it("doesn't offer a new unit that's already listed", async () => {
    await render(<UnitField gardenBedId="b-1" value="" onChange={jest.fn()} />);
    await openPicker();
    await screen.findByText("Used in this garden");

    await fireEvent.changeText(screen.getByLabelText("Search or type a new unit"), "FLATS");

    expect(screen.queryByRole("button", { name: /\+ Use/ })).toBeNull();
  });

  it("offers a standard unit that was typed, even when it has been used before", async () => {
    listUsedUnits.mockResolvedValue({ thisGarden: [{ unit: "kg", count: 4 }], elsewhere: [] });
    const onChange = jest.fn();
    await render(<UnitField gardenBedId="b-1" value="" onChange={onChange} />);
    await openPicker();
    await screen.findByLabelText("Search or type a new unit");

    await fireEvent.changeText(screen.getByLabelText("Search or type a new unit"), "kg");
    await fireEvent.press(await screen.findByRole("button", { name: '+ Use "kg"' }));

    expect(onChange).toHaveBeenCalledWith("kg");
  });

  it("still lets you type a unit when used units can't be loaded", async () => {
    listUsedUnits.mockRejectedValue(new Error("offline"));
    const onChange = jest.fn();
    await render(<UnitField gardenBedId="b-1" value="" onChange={onChange} />);
    await openPicker();

    expect(await screen.findByText(/couldn't be loaded/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Search or type a new unit"), "bunches");
    await fireEvent.press(screen.getByRole("button", { name: '+ Use "bunches"' }));

    expect(onChange).toHaveBeenCalledWith("bunches");
  });

  it("closes without changing anything on Cancel", async () => {
    const onChange = jest.fn();
    await render(<UnitField gardenBedId="b-1" value="" onChange={onChange} />);
    await openPicker();
    await screen.findByText("Used in this garden");

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByText("Choose a unit")).toBeNull();
  });
});

describe("UnitField: other standard units", () => {
  const HARVEST_GROUPS = [
    { label: "Weight", units: ["kg", "lb"] },
    { label: "Count", units: ["bunches"] },
  ];

  it("shows the groups it's given instead of the planting units", async () => {
    const onChange = jest.fn();
    await render(<UnitField groups={HARVEST_GROUPS} value="" onChange={onChange} />);

    expect(screen.queryByRole("radio", { name: "seeds" })).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "bunches" }));

    expect(onChange).toHaveBeenCalledWith("bunches");
  });

  it("treats a planting unit as custom when it isn't one of the given groups", async () => {
    await render(<UnitField groups={HARVEST_GROUPS} value="seeds" onChange={jest.fn()} />);

    expect(screen.getByRole("button", { name: "Clear unit seeds" })).toBeTruthy();
  });

  it("doesn't ask for a garden's units without a bed", async () => {
    await render(<UnitField groups={HARVEST_GROUPS} value="" onChange={jest.fn()} />);

    await openPicker();

    expect(listUsedUnits).not.toHaveBeenCalled();
    expect(screen.queryByText("Used in this garden")).toBeNull();
    expect(screen.getByLabelText("Search or type a new unit")).toBeTruthy();
  });
});
