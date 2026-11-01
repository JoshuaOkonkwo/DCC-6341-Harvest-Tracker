import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import { bedLabelHtml, printBedLabel, shareBedLabel, type BedLabel } from "./qr-label";

jest.mock("expo-print", () => ({ printAsync: jest.fn(), printToFileAsync: jest.fn() }));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

const printAsync = jest.mocked(Print.printAsync);
const printToFileAsync = jest.mocked(Print.printToFileAsync);
const isAvailableAsync = jest.mocked(Sharing.isAvailableAsync);
const shareAsync = jest.mocked(Sharing.shareAsync);

const label: BedLabel = { bedName: "Bed A", gardenName: "Back yard", qrPng: "cG5n" };

beforeEach(() => {
  jest.clearAllMocks();
  printAsync.mockResolvedValue(undefined);
  printToFileAsync.mockResolvedValue({ uri: "file:///cache/label.pdf", numberOfPages: 1 });
  isAvailableAsync.mockResolvedValue(true);
  shareAsync.mockResolvedValue(undefined);
});

describe("bedLabelHtml", () => {
  it("puts the code in the page as an image, with the bed and garden names", () => {
    const html = bedLabelHtml(label);

    expect(html).toContain('src="data:image/png;base64,cG5n"');
    expect(html).toContain("<h1>Bed A</h1>");
    expect(html).toContain("<p>Back yard</p>");
  });

  it("escapes names so they can't change the page", () => {
    const html = bedLabelHtml({ ...label, bedName: "<b>Tom & Jo's</b>", gardenName: '"Plot"' });

    expect(html).toContain("<h1>&lt;b&gt;Tom &amp; Jo&#39;s&lt;/b&gt;</h1>");
    expect(html).toContain("<p>&quot;Plot&quot;</p>");
  });
});

describe("printBedLabel", () => {
  it("prints the label page", async () => {
    await printBedLabel(label);

    expect(printAsync).toHaveBeenCalledWith({ html: bedLabelHtml(label) });
  });

  it("says the label wasn't printed when printing fails or is cancelled", async () => {
    printAsync.mockRejectedValue(new Error("Printing did not complete"));

    await expect(printBedLabel(label)).rejects.toThrow("The label wasn't printed. Try again.");
  });
});

describe("shareBedLabel", () => {
  it("saves the label as a PDF and shares it", async () => {
    await shareBedLabel(label);

    expect(printToFileAsync).toHaveBeenCalledWith({ html: bedLabelHtml(label) });
    expect(shareAsync).toHaveBeenCalledWith("file:///cache/label.pdf", {
      mimeType: "application/pdf",
      UTI: ".pdf",
      dialogTitle: "QR code for Bed A",
    });
  });

  it("says so when the device can't share, without making a PDF", async () => {
    isAvailableAsync.mockResolvedValue(false);

    await expect(shareBedLabel(label)).rejects.toThrow("Sharing isn't available on this device.");
    expect(printToFileAsync).not.toHaveBeenCalled();
  });

  it("says the label couldn't be shared when making the PDF fails", async () => {
    printToFileAsync.mockRejectedValue(new Error("WebView failed"));

    await expect(shareBedLabel(label)).rejects.toThrow("The label couldn't be shared. Try again.");
    expect(shareAsync).not.toHaveBeenCalled();
  });
});
