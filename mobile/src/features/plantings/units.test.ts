import AsyncStorage from "@react-native-async-storage/async-storage";

import { getRecentUnits, rememberUnit } from "./recent-units";
import { isStandardUnit, sameUnit, UNIT_GROUPS } from "./units";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

beforeEach(async () => {
  jest.restoreAllMocks();
  await AsyncStorage.clear();
});

describe("units", () => {
  it("groups the standard units in order", () => {
    expect(UNIT_GROUPS).toEqual([
      { label: "Count", units: ["seeds", "plants"] },
      { label: "Length", units: ["row ft", "row m"] },
      { label: "Weight", units: ["g", "kg", "oz", "lb"] },
    ]);
  });

  it("compares units ignoring capitals and spaces", () => {
    expect(sameUnit(" Flats ", "flats")).toBe(true);
    expect(sameUnit("flat", "flats")).toBe(false);
    expect(isStandardUnit("Row FT")).toBe(true);
    expect(isStandardUnit("cloves")).toBe(false);
  });
});

describe("recent units", () => {
  it("starts empty", async () => {
    expect(await getRecentUnits()).toEqual([]);
  });

  it("remembers custom units, most recent first, without repeats", async () => {
    await rememberUnit("cloves");
    await rememberUnit("sets");
    await rememberUnit("Cloves");

    expect(await getRecentUnits()).toEqual(["Cloves", "sets"]);
  });

  it("doesn't remember standard units or empty text", async () => {
    await rememberUnit("seeds");
    await rememberUnit("  ");

    expect(await getRecentUnits()).toEqual([]);
  });

  it("keeps at most eight", async () => {
    for (let index = 1; index <= 10; index++) await rememberUnit(`unit ${index}`);

    const recents = await getRecentUnits();
    expect(recents).toHaveLength(8);
    expect(recents[0]).toBe("unit 10");
  });

  it("has no recents, rather than failing, when storage can't be read", async () => {
    jest.spyOn(AsyncStorage, "getItem").mockRejectedValue(new Error("disk"));

    expect(await getRecentUnits()).toEqual([]);
  });

  it("ignores stored data that isn't a list of units", async () => {
    await AsyncStorage.setItem("plantings.recentUnits", "not json");

    expect(await getRecentUnits()).toEqual([]);
  });

  it("does nothing, rather than failing, when storage can't be written", async () => {
    jest.spyOn(AsyncStorage, "setItem").mockRejectedValue(new Error("disk"));

    await expect(rememberUnit("cloves")).resolves.toBeUndefined();
  });
});
