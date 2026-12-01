import { describe, expect, it } from "vitest";
import { readHarvestReport, writeHarvestReport } from "../../src/lib/harvestReportFile.js";

import { MAX_HARVEST_GROUPS } from "../../src/lib/harvestReportRows.js";

const plantId = "0f4cbc58-ae91-4106-b0ba-1448ee789cea";
const bedId = "1426320d-6c6f-4fa6-9281-2c14554fb1c5";
const plant = [
  plantId,
  "Spring 2026",
  "2026-05-01",
  "Tomato",
  "=2+2",
  "Fruiting",
  "Seed",
  "2",
  "plants",
  "Bed A",
  bedId,
  "A1",
  "Active",
  "",
  "3.0500000000000001",
  "kg",
  "2026-05-26",
  "2",
  "lb",
  "2026-06-02",
];
const beds = [
  [bedId, "Bed A", "", "3", "5"],
  ["", "Empty", "Ready", "2", "4"],
];
const dates = { from: "2026-05-01", to: "2026-05-30" };

describe("garden spreadsheets", () => {
  it.each(["csv", "xlsx"] as const)(
    "round-trips planting and bed sections in %s",
    async (format) => {
      const body = await writeHarvestReport(format, "School Garden", dates, [plant], beds, 2);
      if (format === "csv") {
        expect(
          body
            .toString()
            .replace(/^\uFEFF/, "")
            .split("\n")[0],
        ).toBe("School Garden");
        expect(body.toString()).toContain(
          "Harvest,Harvest Unit,Harvest Date,Harvest 2,Harvest 2 Unit,Harvest 2 Date",
        );
        expect(body.toString()).toContain("'=2+2");
      }
      const result = await readHarvestReport(body, format);
      expect(result.errors).toEqual([]);
      expect(result.name).toBe("School Garden");
      expect(result.beds[1]).toMatchObject({
        "Bed Name": "Empty",
        "Bed Rows": 2,
        "Bed Columns": 4,
      });
      expect(result.plantings[0]).toMatchObject({
        "Planting ID": plantId,
        "Started From": "seed",
        Quantity: "2",
        Variety: "=2+2",
        "Bed Spot": { row: 1, column: 1 },
        harvests: [
          ["3.0500000000000001", "kg", new Date("2026-05-26T12:00:00.000Z")],
          ["2", "lb", new Date("2026-06-02T12:00:00.000Z")],
        ],
      });
    },
  );

  it("returns row errors for gaps and partially populated harvest groups", async () => {
    const bad = [...plant.slice(0, 14), "", "", "", "3", "lb", ""];
    const body = await writeHarvestReport("csv", "School Garden", dates, [bad], beds, 2);
    expect((await readHarvestReport(body, "csv")).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ row: 4, field: "Harvest 2 Date" })]),
    );
  });

  it("refuses duplicate unfinished grid cells and additional non-fruiting harvests", async () => {
    const duplicate = plant.map((value, index) => {
      if (index === 0) return "";
      if (index === 5) return "Root";
      return value;
    });
    const body = await writeHarvestReport(
      "csv",
      "School Garden",
      dates,
      [plant, duplicate],
      beds,
      2,
    );
    expect((await readHarvestReport(body, "csv")).errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 5, field: "Bed Spot" }),
        expect.objectContaining({ row: 5, field: "Harvest 2" }),
      ]),
    );
  });

  it("rejects oversized and unreadable spreadsheets", async () => {
    await expect(readHarvestReport(Buffer.from("not a workbook"), "xlsx")).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      writeHarvestReport("csv", "Garden", dates, [], beds, MAX_HARVEST_GROUPS + 1),
    ).rejects.toMatchObject({ status: 400 });
  });
});
