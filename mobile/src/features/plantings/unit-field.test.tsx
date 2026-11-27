import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";

import { getRecentUnits, rememberUnit } from "./recent-units";
import { QuantityUnitField } from "./unit-field";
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

type Props = ComponentProps<typeof QuantityUnitField>;

async function renderField(props: Partial<Props> = {}) {
  const onQuantityChange = jest.fn();
  const onUnitChange = jest.fn();
  await render(
    <QuantityUnitField
      label="Quantity"
      gardenBedId="b-1"
      quantity=""
      onQuantityChange={onQuantityChange}
      maxQuantityLength={20}
      unit=""
      onUnitChange={onUnitChange}
      {...props}
    />,
  );
  return { onQuantityChange, onUnitChange };
}

const unitButton = (name: string | RegExp = /^Unit,/) => screen.getByRole("button", { name });
const search = () => screen.getByLabelText("Search or type a new unit");

describe("QuantityUnitField: the field", () => {
  it("takes the amount in the field named by its label", async () => {
    const { onQuantityChange } = await renderField();

    await fireEvent.changeText(screen.getByLabelText("Quantity"), "30");

    expect(onQuantityChange).toHaveBeenCalledWith("30");
  });

  it("says Unit when none is chosen, and starts on none", async () => {
    await renderField();

    expect(unitButton("Unit, not chosen")).toBeTruthy();
    expect(screen.getByText("Unit")).toBeTruthy();
  });

  it("shows the chosen unit on its button", async () => {
    await renderField({ unit: "cloves" });

    expect(unitButton("Unit, cloves")).toBeTruthy();
    expect(screen.getByText("cloves")).toBeTruthy();
  });

  it("shows the amount's and the unit's errors", async () => {
    await renderField({ quantityError: "Enter the quantity.", unitError: "Choose a unit." });

    expect(screen.getByText("Enter the quantity.")).toBeTruthy();
    expect(screen.getByText("Choose a unit.")).toBeTruthy();
  });
});

describe("QuantityUnitField: the unit picker", () => {
  it("lists the standard units in labeled groups first, and picks one", async () => {
    const { onUnitChange } = await renderField();

    await fireEvent.press(unitButton());

    expect(screen.getByText("Count")).toBeTruthy();
    expect(screen.getByText("Length")).toBeTruthy();
    expect(screen.getByText("Weight")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "row m" }));

    expect(onUnitChange).toHaveBeenCalledWith("row m");
    expect(screen.queryByText("Choose a unit")).toBeNull();
    // Standard units are always listed, so they aren't kept as recents.
    expect(await getRecentUnits()).toEqual([]);
  });

  it("ticks the chosen unit, ignoring capitals", async () => {
    await renderField({ unit: "Seeds" });

    await fireEvent.press(unitButton());

    expect(screen.getByRole("button", { name: "seeds" })).toBeSelected();
    expect(screen.getByRole("button", { name: "plants" })).not.toBeSelected();
  });

  it("loads units used before only once it's opened", async () => {
    await renderField();
    expect(listUsedUnits).not.toHaveBeenCalled();

    await fireEvent.press(unitButton());

    expect(listUsedUnits).toHaveBeenCalledWith("b-1");
  });

  it("lists recent, this garden's, and elsewhere's units, and picks one", async () => {
    await rememberUnit("cloves");
    const { onUnitChange } = await renderField();

    await fireEvent.press(unitButton());

    expect(await screen.findByText("Used in this garden")).toBeTruthy();
    expect(await screen.findByText("Recent on this phone")).toBeTruthy();
    expect(screen.getByText("Used in your other gardens")).toBeTruthy();
    expect(screen.getByText("12 times")).toBeTruthy();
    expect(screen.getByText("1 time")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "flats, used 12 times" }));

    expect(onUnitChange).toHaveBeenCalledWith("flats");
    expect(await getRecentUnits()).toEqual(["flats", "cloves"]);
  });

  it("lists standard units used before only in their groups", async () => {
    listUsedUnits.mockResolvedValue({
      thisGarden: [
        { unit: "seeds", count: 40 },
        { unit: "flats", count: 12 },
      ],
      elsewhere: [{ unit: "LB", count: 5 }],
    });
    await renderField();

    await fireEvent.press(unitButton());

    expect(await screen.findByRole("button", { name: "flats, used 12 times" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "seeds, used 40 times" })).toBeNull();
    expect(screen.getByRole("button", { name: "seeds" })).toBeTruthy();
    expect(screen.queryByText("Used in your other gardens")).toBeNull();
  });

  it("narrows every list as you search, and offers a new unit", async () => {
    const { onUnitChange } = await renderField();
    await fireEvent.press(unitButton());
    await screen.findByText("Used in this garden");

    await fireEvent.changeText(search(), "sl");
    expect(screen.queryByText("flats")).toBeNull();
    expect(screen.queryByText("seeds")).toBeNull();
    expect(screen.getByText("slips")).toBeTruthy();

    await fireEvent.changeText(search(), " clumps ");
    await fireEvent.press(screen.getByRole("button", { name: '+ Use "clumps"' }));

    expect(onUnitChange).toHaveBeenCalledWith("clumps");
    expect(await getRecentUnits()).toEqual(["clumps"]);
  });

  it("doesn't offer a new unit that's already listed, standard or used before", async () => {
    await renderField();
    await fireEvent.press(unitButton());
    await screen.findByText("Used in this garden");

    await fireEvent.changeText(search(), "FLATS");
    expect(screen.queryByRole("button", { name: /\+ Use/ })).toBeNull();

    await fireEvent.changeText(search(), "Seeds");
    expect(screen.queryByRole("button", { name: /\+ Use/ })).toBeNull();
    expect(screen.getByRole("button", { name: "seeds" })).toBeTruthy();
  });

  it("still lets you type a unit when used units can't be loaded", async () => {
    listUsedUnits.mockRejectedValue(new Error("offline"));
    const { onUnitChange } = await renderField();
    await fireEvent.press(unitButton());

    expect(await screen.findByText(/couldn't be loaded/)).toBeTruthy();
    await fireEvent.changeText(search(), "bunches");
    await fireEvent.press(screen.getByRole("button", { name: '+ Use "bunches"' }));

    expect(onUnitChange).toHaveBeenCalledWith("bunches");
  });

  it("closes without changing anything on Cancel", async () => {
    const { onUnitChange } = await renderField();
    await fireEvent.press(unitButton());
    await screen.findByText("Used in this garden");

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(onUnitChange).not.toHaveBeenCalled();
    expect(screen.queryByText("Choose a unit")).toBeNull();
  });
});

describe("QuantityUnitField: other standard units", () => {
  const HARVEST_GROUPS = [
    { label: "Weight", units: ["kg", "lb"] },
    { label: "Count", units: ["bunches"] },
  ];

  it("lists the groups it's given instead of the planting units", async () => {
    const { onUnitChange } = await renderField({ groups: HARVEST_GROUPS, gardenBedId: undefined });
    await fireEvent.press(unitButton());

    expect(screen.queryByRole("button", { name: "seeds" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "bunches" }));

    expect(onUnitChange).toHaveBeenCalledWith("bunches");
  });

  it("doesn't ask for a garden's units without a bed", async () => {
    await renderField({ groups: HARVEST_GROUPS, gardenBedId: undefined });

    await fireEvent.press(unitButton());

    expect(listUsedUnits).not.toHaveBeenCalled();
    expect(screen.queryByText("Used in this garden")).toBeNull();
    expect(search()).toBeTruthy();
  });
});
