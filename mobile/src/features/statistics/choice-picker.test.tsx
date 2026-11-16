import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { StatisticsPicker } from "./choice-picker";
import { listStatisticsChoices } from "./api";
jest.mock("./api", () => ({ listStatisticsChoices: jest.fn() }));
it("loads more choices, limits comparison to three and preserves choices across pages", async () => {
  jest
    .mocked(listStatisticsChoices)
    .mockResolvedValueOnce({
      items: [
        { id: "1", label: "One" },
        { id: "2", label: "Two" },
      ],
      nextCursor: "page2",
    })
    .mockResolvedValueOnce({
      items: [
        { id: "3", label: "Three" },
        { id: "4", label: "Four" },
      ],
      nextCursor: null,
    });
  const change = jest.fn();
  await render(
    <StatisticsPicker label="Plantings" kind="plantings" multiple value={[]} onChange={change} />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Plantings: Choose" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "One" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "One" }));
  await fireEvent.press(screen.getByRole("button", { name: "Two" }));
  await fireEvent.press(screen.getByRole("button", { name: "Load more" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Three" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "Three" }));
  await fireEvent.press(screen.getByRole("button", { name: "Four" }));
  await fireEvent.press(screen.getByRole("button", { name: "Apply selection" }));
  expect(change).toHaveBeenCalledWith([
    { id: "1", label: "One" },
    { id: "2", label: "Two" },
    { id: "3", label: "Three" },
  ]);
  expect(jest.mocked(listStatisticsChoices).mock.calls[1]![1].cursor).toBe("page2");
});
it("starts a new search without reusing the last cursor", async () => {
  jest
    .mocked(listStatisticsChoices)
    .mockResolvedValue({ items: [{ id: "1", label: "One" }], nextCursor: "page2" });
  await render(
    <StatisticsPicker label="Crop" kind="crops" value={[]} allowAll onChange={jest.fn()} />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Crop: All" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "One" })).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText("Search crop"), "Basil");
  await waitFor(() =>
    expect(jest.mocked(listStatisticsChoices).mock.calls.at(-1)![1]).toMatchObject({
      q: "Basil",
      cursor: undefined,
    }),
  );
});
