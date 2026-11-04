import * as ImagePicker from "expo-image-picker";

import { choosePhoto, takePhoto } from "./photo-picker";

let mockFileSize = 1024;
jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation(() => ({
    get size() {
      return mockFileSize;
    },
  })),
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

  it.each(["image/heic", "image/gif", undefined])(
    "refuses a photo of type %s",
    async (mimeType) => {
      library.mockResolvedValue(picked({ mimeType }));

      await expect(choosePhoto()).rejects.toThrow("JPEG or PNG");
    },
  );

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
