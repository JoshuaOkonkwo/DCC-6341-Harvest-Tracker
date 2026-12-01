import { render, screen } from "@testing-library/react-native";

import { MonthStrip } from "./month-strip";

const month = { from: "2026-06-01", harvests: 12, observations: 1, plantings: 0 };

describe("MonthStrip", () => {
  it("shows each count with a singular or plural label, read out as one line", async () => {
    await render(<MonthStrip month={month} />);

    expect(screen.getByRole("header", { name: "This month" })).toBeTruthy();
    expect(
      screen.getByLabelText("This month: 12 harvests, 1 observation, 0 plantings started"),
    ).toBeTruthy();
  });

  it("is left out while nothing has been recorded", async () => {
    await render(<MonthStrip month={{ ...month, harvests: 0, observations: 0, plantings: 0 }} />);

    expect(screen.queryByText("This month")).toBeNull();
  });
});
