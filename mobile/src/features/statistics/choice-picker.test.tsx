import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { optionDetail, optionName, StatisticsPicker } from "./choice-picker";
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
  await waitFor(() => expect(screen.getByRole("radio", { name: "One" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "One" }));
  await fireEvent.press(screen.getByRole("radio", { name: "Two" }));
  await fireEvent.press(screen.getByRole("button", { name: "Load more" }));
  await waitFor(() => expect(screen.getByRole("radio", { name: "Three" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Three" }));
  await fireEvent.press(screen.getByRole("radio", { name: "Four" }));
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
  await waitFor(() => expect(screen.getByRole("radio", { name: "One" })).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText("Search crop"), "Basil");
  await waitFor(() =>
    expect(jest.mocked(listStatisticsChoices).mock.calls.at(-1)![1]).toMatchObject({
      q: "Basil",
      cursor: undefined,
    }),
  );
});

it("names a planting by its crop, with where it grows and when on the line under it", async () => {
  const planting = {
    id: "p-1",
    label: "Basil (Genovese), Bed A, Back yard",
    crop: "basil",
    gardenId: "g-1",
    plantedAt: "2026-03-15T12:00:00.000Z",
    cropName: "Basil",
    variety: "Genovese",
    gardenName: "Back yard",
    bedName: "Bed A",
  };
  expect(optionName(planting)).toBe("Basil (Genovese)");
  expect(optionDetail(planting)).toMatch(/^Bed A, Back yard\nPlanted .*Mar.*2026$/);
  expect(optionName({ ...planting, variety: null })).toBe("Basil");
  // A garden shows its organization under its name; a personal garden has no second line.
  expect(optionDetail({ id: "g-2", label: "School garden", detail: "Garden Club" })).toBe(
    "Garden Club",
  );
  expect(optionDetail({ id: "g-1", label: "Back yard", detail: null })).toBeUndefined();

  await render(
    <StatisticsPicker label="Planting" kind="plantings" value={[planting]} onChange={jest.fn()} />,
  );
  expect(screen.getByText("Basil (Genovese)")).toBeTruthy();
  // The test library reads the line break as a space.
  expect(screen.getByText(/^Bed A, Back yard\s+Planted/)).toBeTruthy();
  expect(screen.queryByText(/\//)).toBeNull();
});
