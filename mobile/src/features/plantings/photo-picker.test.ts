import * as ImagePicker from "expo-image-picker";

import { choosePhoto, choosePhotos, takePhoto } from "./photo-picker";

let mockFileSize = 1024;
jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation(() => ({
    get size() {
      return mockFileSize;
    },
  })),
}));
// Shrinking and converting have their own tests (lib/upload-image.test.ts). Here a photo comes back
// as a JPEG at a new address whenever it had to be changed.
jest.mock("@/lib/upload-image", () => ({
  ...jest.requireActual("@/lib/upload-image"),
  prepareForUpload: jest.fn(async (source: { uri: string; mimeType?: string }) =>
    source.mimeType === "image/jpeg" || source.mimeType === "image/png"
      ? { uri: source.uri, mediaType: source.mimeType }
      : { uri: "file:///converted", mediaType: "image/jpeg" },
  ),
}));
jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));

const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const camera = jest.mocked(ImagePicker.launchCameraAsync);
const cameraPermission = jest.mocked(ImagePicker.requestCameraPermissionsAsync);

function picked(asset: Partial<ImagePicker.ImagePickerAsset>) {
  return {
    canceled: false,
    assets: [{ uri: "file:///a", width: 1, height: 1, ...asset }],
  } as ImagePicker.ImagePickerResult;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFileSize = 1024;
  cameraPermission.mockResolvedValue({ granted: true } as never);
});

describe("choosePhoto", () => {
  it("gives the photo's details", async () => {
    library.mockResolvedValue(picked({ mimeType: "image/png", fileName: "tomato.png" }));

    await expect(choosePhoto()).resolves.toEqual({
      uri: "file:///a",
      filename: "tomato.png",
      mediaType: "image/png",
      byteSize: 1024,
    });
  });

  it("never asks for a photo's EXIF data", async () => {
    library.mockResolvedValue({ canceled: true, assets: null });

    await choosePhoto();

    expect(library).toHaveBeenCalledWith(expect.objectContaining({ exif: false }));
  });

  it("makes up a filename when the photo has none", async () => {
    library.mockResolvedValue(picked({ mimeType: "image/jpeg", fileName: null }));

    await expect(choosePhoto()).resolves.toMatchObject({ filename: "photo.jpg" });
  });

  it("gives nothing when the person changes their mind", async () => {
    library.mockResolvedValue({ canceled: true, assets: null });

    await expect(choosePhoto()).resolves.toBeUndefined();
  });

  it("uploads an iPhone HEIC photo as a JPEG, with a matching name", async () => {
    library.mockResolvedValue(picked({ mimeType: "image/heic", fileName: "IMG_4021.HEIC" }));

    await expect(choosePhoto()).resolves.toEqual({
      uri: "file:///converted",
      filename: "IMG_4021.jpg",
      mediaType: "image/jpeg",
      byteSize: 1024,
    });
  });

  it("refuses a photo over 10 MB, but not one exactly at it", async () => {
    library.mockResolvedValue(picked({ mimeType: "image/png" }));

    mockFileSize = 10 * 1024 * 1024;
    await expect(choosePhoto()).resolves.toBeDefined();

    mockFileSize += 1;
    await expect(choosePhoto()).rejects.toThrow("10 MB");
  });

  it("refuses a file it can't read", async () => {
    library.mockResolvedValue(picked({ mimeType: "image/png" }));
    mockFileSize = 0;

    await expect(choosePhoto()).rejects.toThrow("couldn't be read");
  });
});

describe("takePhoto", () => {
  it("opens the camera once allowed", async () => {
    camera.mockResolvedValue(picked({ mimeType: "image/jpeg" }));

    await expect(takePhoto()).resolves.toMatchObject({ mediaType: "image/jpeg" });
  });

  it("explains when the camera isn't allowed, without opening it", async () => {
    cameraPermission.mockResolvedValue({ granted: false } as never);

    await expect(takePhoto()).rejects.toThrow("Allow camera access");

    expect(camera).not.toHaveBeenCalled();
  });
});

describe("choosePhotos", () => {
  function pickedMany(count: number) {
    return {
      canceled: false,
      assets: Array.from({ length: count }, (_, i) => ({
        uri: "file:///" + i,
        width: 1,
        height: 1,
        mimeType: "image/jpeg",
        fileName: i + ".jpg",
      })),
    } as ImagePicker.ImagePickerResult;
  }

  it("asks for several photos, up to the limit, in the order chosen, without EXIF", async () => {
    library.mockResolvedValue(pickedMany(2));

    const photos = await choosePhotos(3);

    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({
        allowsMultipleSelection: true,
        selectionLimit: 3,
        orderedSelection: true,
        exif: false,
      }),
    );
    expect(photos.map((p) => p.filename)).toEqual(["0.jpg", "1.jpg"]);
  });

  it("keeps no more than the limit, even if the picker gives more", async () => {
    library.mockResolvedValue(pickedMany(4));

    expect(await choosePhotos(2)).toHaveLength(2);
  });

  it("gives none when the person changes their mind", async () => {
    library.mockResolvedValue({ canceled: true, assets: null });

    expect(await choosePhotos(5)).toEqual([]);
  });

  it("converts a photo that isn't a JPEG or PNG", async () => {
    library.mockResolvedValue(picked({ mimeType: "image/heic" }));

    expect(await choosePhotos(5)).toEqual([
      expect.objectContaining({ uri: "file:///converted", mediaType: "image/jpeg" }),
    ]);
  });
});
