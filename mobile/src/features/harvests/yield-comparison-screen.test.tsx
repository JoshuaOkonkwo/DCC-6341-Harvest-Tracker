import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as api from "./yield-comparison-api";
import { YieldComparisonScreen } from "./yield-comparison-screen";

jest.mock("./yield-comparison-api");
jest.mock("@/features/plantings/units-api");
const current = jest.mocked(api.getCurrentYield);
const history = jest.mocked(api.listPreviousYields);
const compare = jest.mocked(api.compareYield);
const button = (name: string) => screen.getByRole("button", { name });
const radio = (name: string | RegExp) => screen.getByRole("radio", { name });

beforeEach(() => {
  jest.resetAllMocks();
  current.mockResolvedValue({
    unit: "kg",
    units: ["kg", "g", "bunches"],
    baselineUnits: ["kg", "g", "lb", "oz"],
    current: { quantity: "2.5", excludedCount: 1 },
  });
  compare.mockResolvedValue({
    unit: "kg",
    current: { quantity: "2.5", excludedCount: 1 },
    baseline: { quantity: "2", excludedCount: 0 },
    difference: "0.5",
  });
  history.mockResolvedValue({ items: [], nextCursor: null });
});

async function open() {
  await render(<YieldComparisonScreen plantingId="current" />);
  await act(async () => {});
}

it("shows current yield, validates an amount and lets the user pick only compatible manual units", async () => {
  await open();
  expect(screen.getByText("2.5 kg")).toBeTruthy();
  expect(screen.getByText("1 harvest uses an incompatible unit.")).toBeTruthy();
  expect(history).not.toHaveBeenCalled();

  await fireEvent.press(button("Compare"));
  expect(screen.getByText(/Enter a number greater than 0/)).toBeTruthy();
  expect(compare).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText("Expected amount"), "2000");
  await fireEvent.press(screen.getByRole("button", { name: /^Expected unit,/ }));
  expect(screen.queryByRole("button", { name: "bunches" })).toBeNull();
  await fireEvent.press(button("g"));
  await fireEvent.press(button("Compare"));
  expect(compare).toHaveBeenCalledWith("current", "kg", {
    kind: "manual",
    quantity: "2000",
    unit: "g",
  });
  expect(screen.getByText("2 kg")).toBeTruthy();
  expect(screen.getByText("+0.5 kg")).toBeTruthy();
});

it("loads history only on demand, pages it and sends the selected planting", async () => {
  const prior = {
    id: "prior",
    cropName: "Tomato",
    variety: "Roma",
    plantedAt: "2025-07-01T12:00:00Z",
    gardenName: "Garden",
    bedName: "Bed",
  };
  history.mockResolvedValueOnce({ items: [prior], nextCursor: "next" });
  history.mockResolvedValueOnce({
    items: [{ ...prior, id: "older", variety: "Cherry" }],
    nextCursor: null,
  });
  await open();
  await fireEvent.press(radio("Previous yield"));
  expect(history).toHaveBeenCalledWith("current", undefined);
  await fireEvent.press(button("Compare"));
  expect(screen.getByText("Select a previous planting.")).toBeTruthy();
  await fireEvent.press(button("Show more previous plantings"));
  expect(history).toHaveBeenCalledWith("current", "next");
  await fireEvent.press(radio(/Tomato \(Cherry\)/));
  await fireEvent.press(button("Compare"));
  expect(compare).toHaveBeenCalledWith("current", "kg", {
    kind: "historical",
    plantingId: "older",
  });
  expect(screen.getByText("+0.5 kg")).toBeTruthy();

  await fireEvent.press(radio("Manual expectation"));
  expect(screen.queryByText("+0.5 kg")).toBeNull();
});

it("reports history loading and compatibility failures, and allows retry", async () => {
  history.mockRejectedValueOnce(new Error("Could not load history."));
  history.mockResolvedValueOnce({
    items: [
      {
        id: "prior",
        cropName: "Tomato",
        variety: null,
        plantedAt: "2025-07-01T12:00:00Z",
        gardenName: "Garden",
        bedName: "Bed",
      },
    ],
    nextCursor: null,
  });
  compare.mockRejectedValueOnce(
    new Error("The historical planting has no harvests in compatible units."),
  );
  await open();
  await fireEvent.press(radio("Previous yield"));
  expect(screen.getByText("Could not load history.")).toBeTruthy();
  await fireEvent.press(button("Try again"));
  await fireEvent.press(radio(/Tomato/));
  await fireEvent.press(button("Compare"));
  expect(
    screen.getByText("The historical planting has no harvests in compatible units."),
  ).toBeTruthy();
  expect(screen.queryByText("+0.5 kg")).toBeNull();
  await fireEvent.press(button("Compare"));
  expect(screen.getByText("+0.5 kg")).toBeTruthy();
});

it("prompts for a harvest when there is no current yield", async () => {
  current.mockResolvedValue({
    unit: null,
    units: [],
    baselineUnits: [],
    current: { quantity: null, excludedCount: 0 },
  });
  await open();
  expect(screen.getByText(/Record a harvest to compare/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Compare" })).toBeNull();
});

it.each([
  ["1.994", "+1.99 kg"],
  ["-1.995", "-2 kg"],
  ["-0.00499", "0 kg"],
  ["0.00499", "0 kg"],
])(
  "rounds displayed amounts and the delta %s without changing the submitted value",
  async (difference, display) => {
    compare.mockResolvedValueOnce({
      unit: "kg",
      current: { quantity: "9007199254740993.996", excludedCount: 0 },
      baseline: { quantity: "12.34567", excludedCount: 0 },
      difference,
    });
    await open();
    await fireEvent.changeText(screen.getByLabelText("Expected amount"), "12.34567");
    await fireEvent.press(button("Compare"));
    expect(compare).toHaveBeenCalledWith("current", "kg", {
      kind: "manual",
      quantity: "12.34567",
      unit: "kg",
    });
    expect(screen.getByText("9007199254740994 kg")).toBeTruthy();
    expect(screen.getByText("12.35 kg")).toBeTruthy();
    expect(screen.getByText(display)).toBeTruthy();
  },
);
