import { apiRequest } from "@/lib/api";

import {
  createPlanting,
  deletePlantingPhoto,
  getPlanting,
  listPlantingPhotos,
  listPlantings,
  movePlantings,
  sendPhotoFile,
  updatePlanting,
  uploadPlantingPhoto,
} from "./api";
import type { PickedPhoto } from "./photo-picker";

const mockUpload = jest.fn();
jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation(() => ({ upload: mockUpload })),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiRequest: jest.fn(),
}));
const request = jest.mocked(apiRequest);

const PHOTO: PickedPhoto = {
  uri: "file:///tomato.png",
  filename: "tomato.png",
  mediaType: "image/png",
  byteSize: 1024,
};

const VALUES = {
  cropName: "Tomato",
  variety: undefined,
  cropCategory: "fruiting" as const,
  plantingMethod: "seed" as const,
  plantedAt: "2026-03-15T12:00:00.000Z",
  initialQuantity: "6",
  initialQuantityUnit: "plants",
  notes: undefined,
};

beforeEach(() => {
  jest.clearAllMocks();
  request.mockResolvedValue({ storedFileId: "f1", uploadUrl: "https://signed" });
  mockUpload.mockResolvedValue({ status: 200, body: "", headers: {} });
});

describe("plantings", () => {
  it("lists a bed's plantings", async () => {
    await listPlantings("b1", { cursor: "c1" });

    expect(request).toHaveBeenCalledWith("/garden-beds/b1/plantings", {
      query: { cursor: "c1", limit: undefined },
    });
  });

  it("creates a planting in a cell of a bed", async () => {
    await createPlanting("b1", { ...VALUES, gridRow: 2, gridColumn: 3 });

    expect(request).toHaveBeenCalledWith("/garden-beds/b1/plantings", {
      method: "POST",
      body: { ...VALUES, gridRow: 2, gridColumn: 3 },
    });
  });

  it("can ask for more plantings in one page, so a whole grid arrives in few requests", async () => {
    await listPlantings("b1", { limit: 100 });

    expect(request).toHaveBeenCalledWith("/garden-beds/b1/plantings", {
      query: { cursor: undefined, limit: 100 },
    });
  });

  it("finishes a planting", async () => {
    await updatePlanting("p1", { status: "completed" });

    expect(request).toHaveBeenCalledWith("/plantings/p1", {
      method: "PATCH",
      body: { status: "completed" },
    });
  });

  it("moves several plantings at once", async () => {
    const moves = [{ plantingId: "p1", gridRow: 1, gridColumn: 2 }];

    const expectedPositions = [{ plantingId: "p1", gridRow: 1, gridColumn: 1 }];
    await movePlantings("b1", moves, expectedPositions);

    expect(request).toHaveBeenCalledWith("/garden-beds/b1/planting-positions", {
      method: "PATCH",
      body: { moves, expectedPositions },
    });
  });

  it("gets one planting", async () => {
    await getPlanting("p1");

    expect(request).toHaveBeenCalledWith("/plantings/p1");
  });

  it("sends a planting's changes", async () => {
    await updatePlanting("p1", { notes: null });

    expect(request).toHaveBeenCalledWith("/plantings/p1", {
      method: "PATCH",
      body: { notes: null },
    });
  });
});

describe("photos", () => {
  it("lists a planting's photos", async () => {
    await listPlantingPhotos("p1");

    expect(request).toHaveBeenCalledWith("/plantings/p1/photos", {
      query: { cursor: undefined },
    });
  });

  it("deletes a photo", async () => {
    await deletePlantingPhoto("ph1");

    expect(request).toHaveBeenCalledWith("/photos/ph1", { method: "DELETE" });
  });

  it("asks where to send the file, sends it, then attaches it", async () => {
    await uploadPlantingPhoto("p1", PHOTO);

    expect(request).toHaveBeenNthCalledWith(1, "/plantings/p1/photo-uploads", {
      method: "POST",
      body: { filename: "tomato.png", mediaType: "image/png", byteSize: 1024 },
    });
    expect(mockUpload).toHaveBeenCalledWith("https://signed", {
      httpMethod: "PUT",
      headers: { "Content-Type": "image/png" },
    });
    expect(request).toHaveBeenNthCalledWith(2, "/plantings/p1/photos", {
      method: "POST",
      body: { storedFileId: "f1" },
    });
  });

  it("doesn't attach a file Storage refused", async () => {
    mockUpload.mockResolvedValue({ status: 400, body: "", headers: {} });

    await expect(uploadPlantingPhoto("p1", PHOTO)).rejects.toThrow("couldn't be uploaded");

    expect(request).toHaveBeenCalledTimes(1);
  });

  it("doesn't attach a file that never got sent", async () => {
    mockUpload.mockRejectedValue(new Error("offline"));

    await expect(uploadPlantingPhoto("p1", PHOTO)).rejects.toThrow("couldn't be uploaded");

    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("sendPhotoFile", () => {
  it("sends the file without attaching it, and gives its id", async () => {
    await expect(sendPhotoFile("p1", PHOTO)).resolves.toBe("f1");

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("/plantings/p1/photo-uploads", {
      method: "POST",
      body: { filename: "tomato.png", mediaType: "image/png", byteSize: 1024 },
    });
    expect(mockUpload).toHaveBeenCalledWith("https://signed", {
      httpMethod: "PUT",
      headers: { "Content-Type": "image/png" },
    });
  });

  it("fails when Storage refuses the file", async () => {
    mockUpload.mockResolvedValue({ status: 400, body: "", headers: {} });

    await expect(sendPhotoFile("p1", PHOTO)).rejects.toThrow("couldn't be uploaded");
  });
});
