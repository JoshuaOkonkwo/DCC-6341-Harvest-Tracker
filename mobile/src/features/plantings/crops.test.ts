import { COMMON_CROPS, cropSuggestions } from "./crops";

describe("cropSuggestions", () => {
  it("suggests nothing until something is typed", () => {
    expect(cropSuggestions("")).toEqual([]);
    expect(cropSuggestions("   ")).toEqual([]);
  });

  it("puts crops that start with the text first, then ones that contain it", () => {
    expect(cropSuggestions("pe")).toEqual(["Pepper", "Pea"]);
    expect(cropSuggestions("ar")).toEqual(["Arugula", "Carrot", "Garlic", "Chard", "Parsley"]);
  });

  it("ignores capitals", () => {
    expect(cropSuggestions("TOM")).toEqual(["Tomato"]);
  });

  it("doesn't suggest back a crop typed out in full", () => {
    expect(cropSuggestions("tomato")).toEqual([]);
    expect(cropSuggestions("Potato")).toEqual(["Sweet potato"]);
  });

  it("stops at the limit", () => {
    expect(cropSuggestions("a", 3)).toHaveLength(3);
  });

  it("has unique crops", () => {
    expect(new Set(COMMON_CROPS).size).toBe(COMMON_CROPS.length);
  });
});
