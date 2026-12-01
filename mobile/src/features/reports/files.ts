import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { reportTypes, type PickedReport } from "./api";

const maxBytes = 4 * 1024 * 1024;

export async function pickHarvestReport(): Promise<PickedReport | undefined> {
  const result = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === "web" ? [".csv", ".xlsx"] : Object.values(reportTypes),
    copyToCacheDirectory: true,
    base64: false,
  });
  if (result.canceled) return;
  const picked = result.assets[0];
  const nativeFile = Platform.OS === "web" ? undefined : new File(picked.uri);
  try {
    const format = picked.name.split(".").at(-1)?.toLowerCase();
    if (format !== "csv" && format !== "xlsx") {
      throw new Error("Choose a CSV or XLSX spreadsheet.");
    }
    if ((picked.size ?? nativeFile?.size ?? 0) > maxBytes) {
      throw new Error("Choose a spreadsheet of 4 MB or less.");
    }
    const bytes = nativeFile ? await nativeFile.arrayBuffer() : await picked.file?.arrayBuffer();
    if (!bytes?.byteLength) throw new Error("This spreadsheet is empty or could not be read.");
    if (bytes.byteLength > maxBytes) throw new Error("Choose a spreadsheet of 4 MB or less.");
    return { name: picked.name, format, bytes };
  } finally {
    try {
      if (nativeFile?.exists) nativeFile.delete();
    } catch {
      // The OS can still clear its cached copy if it was in use.
    }
    if (Platform.OS === "web") URL.revokeObjectURL(picked.uri);
  }
}

export async function saveHarvestReport(response: Response, name: string) {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("File sharing isn't available on this device.");
  }
  const file = new File(Paths.cache, name);
  await file.write(await response.arrayBuffer());
  await Sharing.shareAsync(file.uri, {
    mimeType: response.headers.get("Content-Type") ?? undefined,
    dialogTitle: name,
  });
}
