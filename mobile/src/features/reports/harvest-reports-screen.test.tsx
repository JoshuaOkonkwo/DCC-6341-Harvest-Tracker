import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import type { HarvestImportResult } from "../../../../shared/harvest-reports";
import { listStatisticsChoices } from "@/features/statistics/api";
import { downloadHarvestReport, getHarvestReportAccess, importHarvestReport } from "./api";
import { pickHarvestReport, saveHarvestReport } from "./files";
import { HarvestReportsScreen } from "./harvest-reports-screen";

jest.mock("@/features/statistics/api", () => ({ listStatisticsChoices: jest.fn() }));
jest.mock("./api", () => ({
  getHarvestReportAccess: jest.fn(),
  downloadHarvestReport: jest.fn(),
  importHarvestReport: jest.fn(),
}));
jest.mock("./files", () => ({ pickHarvestReport: jest.fn(), saveHarvestReport: jest.fn() }));

const preview: HarvestImportResult = {
  gardenId: null,
  gardenName: "Back yard",
  incoming: { beds: 2, plantings: 3, harvests: 1 },
  removed: { beds: 1, plantings: 2, harvests: 3, observations: 4, photos: 5 },
  errors: [],
  confirmation: "replacement-preview",
};
const file = { name: "garden.csv", format: "csv" as const, bytes: new ArrayBuffer(8) };

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(getHarvestReportAccess)
    .mockResolvedValue({ gardenName: "Back yard", canReplace: true });
  jest.mocked(pickHarvestReport).mockResolvedValue(file);
});

async function open() {
  await render(<HarvestReportsScreen gardenId="garden" />);
  await screen.findByText("Export planting report");
}

it("checks planting dates and downloads the chosen format", async () => {
  const output = {} as Response;
  jest.mocked(downloadHarvestReport).mockResolvedValue(output);
  await open();
  await fireEvent.changeText(screen.getByLabelText("Planting start date"), "2026-05-31");
  await fireEvent.changeText(screen.getByLabelText("Planting end date"), "2026-05-01");
  await fireEvent.press(screen.getByText("Export spreadsheet"));
  expect(screen.getByText("End date cannot be before the start date.")).toBeTruthy();
  expect(downloadHarvestReport).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText("Planting start date"), "2026-05-01");
  await fireEvent.press(screen.getByRole("radio", { name: "XLSX" }));
  await fireEvent.press(screen.getByText("Export spreadsheet"));
  await waitFor(() =>
    expect(saveHarvestReport).toHaveBeenCalledWith(output, "harvests-2026-05-01-2026-05-01.xlsx"),
  );
  expect(downloadHarvestReport).toHaveBeenCalledWith("garden", "xlsx", {
    from: "2026-05-01",
    to: "2026-05-01",
  });
});

it("shows row errors before allowing a new garden to be created", async () => {
  jest
    .mocked(importHarvestReport)
    .mockResolvedValueOnce({
      ...preview,
      errors: [{ row: 4, field: "Harvest Unit", message: "Enter a unit." }],
    })
    .mockResolvedValueOnce(preview)
    .mockResolvedValueOnce({ ...preview, gardenId: "created" });
  await render(<HarvestReportsScreen />);
  await fireEvent.press(screen.getByText("Choose spreadsheet"));
  expect(await screen.findByText("Row 4, Harvest Unit")).toBeTruthy();
  expect(screen.getByText("Enter a unit.")).toBeTruthy();
  expect(screen.queryByText("Create Garden")).toBeNull();

  await fireEvent.press(screen.getByText("Choose spreadsheet"));
  await fireEvent.press(await screen.findByText("Create Garden"));
  expect(await screen.findByText("Created Back yard.")).toBeTruthy();
  expect(importHarvestReport).toHaveBeenNthCalledWith(3, { mode: "new" }, file, "commit");
});

it("reports removals, opens a warning, and sends the confirmation only after explicit approval", async () => {
  jest
    .mocked(importHarvestReport)
    .mockResolvedValueOnce(preview)
    .mockResolvedValueOnce({ ...preview, gardenId: "garden" });
  await open();
  await fireEvent.press(screen.getByText("Replace Back yard"));
  await fireEvent.press(screen.getByText("Choose spreadsheet"));
  expect(await screen.findByText("To be removed")).toBeTruthy();
  expect(screen.getByText(/^1 beds, 2 plantings/)).toBeTruthy();
  await fireEvent.press(screen.getByText("Replace Existing Garden"));
  expect(await screen.findByText(/will be permanently removed/)).toBeTruthy();
  expect(importHarvestReport).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByLabelText("Cancel replacement"));
  expect(importHarvestReport).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByText("Replace Existing Garden"));
  await fireEvent.press(screen.getByLabelText("Confirm replacement"));
  expect(await screen.findByText("Replaced the contents of Back yard.")).toBeTruthy();
  expect(importHarvestReport).toHaveBeenNthCalledWith(
    2,
    { mode: "replace", gardenId: "garden", confirmation: "replacement-preview" },
    file,
    "commit",
  );
});

it("lets a viewer create a personal copy without offering to replace the selected garden", async () => {
  jest
    .mocked(getHarvestReportAccess)
    .mockResolvedValue({ gardenName: "Back yard", canReplace: false });
  await open();
  expect(screen.queryByText("Replace Back yard")).toBeNull();
  expect(screen.getByText("Choose spreadsheet")).toBeTruthy();
});

it("offers a garden chooser when Statistics is set to All", async () => {
  jest.mocked(listStatisticsChoices).mockResolvedValue({
    items: [{ id: "garden", label: "School garden" }],
    nextCursor: null,
  });
  await render(<HarvestReportsScreen />);
  expect(getHarvestReportAccess).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Garden: Choose" }));
  await fireEvent.press(await screen.findByRole("radio", { name: "School garden" }));
  expect(await screen.findByText("Export planting report")).toBeTruthy();
  expect(getHarvestReportAccess).toHaveBeenCalledWith("garden");
});
