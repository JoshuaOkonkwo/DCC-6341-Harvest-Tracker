import { cellName, rowLetter } from "./format";

describe("cell names", () => {
  it("names rows with letters and columns with numbers", () => {
    expect(cellName(1, 1)).toBe("A1");
    expect(cellName(2, 3)).toBe("B3");
    expect(cellName(13, 13)).toBe("M13");
  });

  it("gives a row its letter", () => {
    expect(rowLetter(1)).toBe("A");
    expect(rowLetter(13)).toBe("M");
  });
});
