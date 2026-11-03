import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import { Palette } from "@/constants/palette";

export type BedLabel = {
  bedName: string;
  gardenName: string;
  // The QR code as a base64 PNG, without a data: prefix. Printing on iOS can't load local files, so
  // the image goes into the page itself.
  qrPng: string;
};

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

// Names are typed by people, so they're escaped before going into the page.
function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

// One bed per page: the code large enough to scan from a step away, with the bed and garden names
// under it so labels can be told apart without scanning them.
export function bedLabelHtml({ bedName, gardenName, qrPng }: BedLabel) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      @page { margin: 48px; }
      body { font-family: -apple-system, Roboto, sans-serif; text-align: center; color: ${Palette.forest}; }
      img { width: 360px; height: 360px; margin-top: 48px; }
      h1 { font-size: 32px; margin: 24px 0 8px; }
      p { font-size: 20px; margin: 0; color: ${Palette.secondaryText}; }
    </style>
  </head>
  <body>
    <img src="data:image/png;base64,${qrPng}" alt="" />
    <h1>${escapeHtml(bedName)}</h1>
    <p>${escapeHtml(gardenName)}</p>
  </body>
</html>`;
}

// Opens the system print dialog. iOS also rejects when the dialog is closed without printing.
export async function printBedLabel(label: BedLabel) {
  try {
    await Print.printAsync({ html: bedLabelHtml(label) });
  } catch {
    throw new Error("The label wasn't printed. Try again.");
  }
}

// Saves the label as a PDF and opens the share sheet, to send it to a printer or another device.
export async function shareBedLabel(label: BedLabel) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing isn't available on this device.");
  }
  try {
    const { uri } = await Print.printToFileAsync({ html: bedLabelHtml(label) });
    await Sharing.shareAsync(uri, {
      mimeType: "application/pdf",
      UTI: ".pdf",
      dialogTitle: `QR code for ${label.bedName}`,
    });
  } catch {
    throw new Error("The label couldn't be shared. Try again.");
  }
}
