import { File } from "expo-file-system";

import { ApiError } from "./api";

// Sends a file straight to Storage through the signed link the API gave for it (see "File
// interface" in docs/api.md). Any failure, including no connection, says the same thing.
export async function sendToStorage(uploadUrl: string, file: { uri: string; mediaType: string }) {
  const failed = new ApiError(0, "The photo couldn't be uploaded. Check your connection.");
  let status: number;
  try {
    const result = await new File(file.uri).upload(uploadUrl, {
      httpMethod: "PUT",
      headers: { "Content-Type": file.mediaType },
    });
    status = result.status;
  } catch {
    throw failed;
  }
  if (status < 200 || status >= 300) throw failed;
}
