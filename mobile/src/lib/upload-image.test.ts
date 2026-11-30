import { ImageManipulator } from "expo-image-manipulator";

import { filenameFor, prepareForUpload, shrinkTo } from "./upload-image";

const mockSave = jest.fn();
const mockResize = jest.fn();
// What the next rendered image measures, for a source whose size the system didn't give.
let mockRendered = { width: 1000, height: 800 };
jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" },
  ImageManipulator: {
    manipulate: jest.fn(() => {
      const context = {
        resize: (size: unknown) => {
          mockResize(size);
          return context;
        },
        renderAsync: async () => ({ ...mockRendered, saveAsync: mockSave }),
      };
      return context;
    }),
  },
}));

const manipulate = jest.mocked(ImageManipulator.manipulate);

beforeEach(() => {
  jest.clearAllMocks();
  mockRendered = { width: 1000, height: 800 };
  mockSave.mockResolvedValue({ uri: "file:///saved", width: 1, height: 1 });
});

describe("shrinkTo", () => {
  it("leaves an image that fits alone, and fits the longest side of one that doesn't", () => {
    expect(shrinkTo(2048, 1000)).toBeUndefined();
    expect(shrinkTo(4032, 3024)).toEqual({ width: 2048, height: null });
    expect(shrinkTo(3024, 4032)).toEqual({ width: null, height: 2048 });
  });
});

describe("prepareForUpload", () => {
  it("uploads a JPEG or PNG that fits as it is", async () => {
    for (const mimeType of ["image/jpeg", "image/png"]) {
      await expect(
        prepareForUpload({ uri: "file:///a", width: 2048, height: 1536, mimeType }),
      ).resolves.toEqual({ uri: "file:///a", mediaType: mimeType });
    }
    expect(manipulate).not.toHaveBeenCalled();
  });

  it("shrinks a large JPEG, keeping it a JPEG", async () => {
    const result = await prepareForUpload({
      uri: "file:///a",
      width: 4032,
      height: 3024,
      mimeType: "image/jpeg",
    });

    expect(mockResize).toHaveBeenCalledWith({ width: 2048, height: null });
    expect(mockSave).toHaveBeenCalledWith({ format: "jpeg", compress: 0.8 });
    expect(result).toEqual({ uri: "file:///saved", mediaType: "image/jpeg" });
  });

  it("shrinks a large PNG, keeping it a PNG", async () => {
    const result = await prepareForUpload({
      uri: "file:///a",
      width: 1000,
      height: 5000,
      mimeType: "image/png",
    });

    expect(mockResize).toHaveBeenCalledWith({ width: null, height: 2048 });
    expect(mockSave).toHaveBeenCalledWith({ format: "png" });
    expect(result.mediaType).toBe("image/png");
  });

  it.each(["image/heic", "image/heif", "image/webp", undefined])(
    "turns a %s photo into a JPEG",
    async (mimeType) => {
      const result = await prepareForUpload({
        uri: "file:///a",
        width: 1200,
        height: 900,
        mimeType,
      });

      expect(mockResize).not.toHaveBeenCalled();
      expect(mockSave).toHaveBeenCalledWith({ format: "jpeg", compress: 0.8 });
      expect(result).toEqual({ uri: "file:///saved", mediaType: "image/jpeg" });
    },
  );

  it("measures a photo whose size the system didn't give, and shrinks it if it's large", async () => {
    mockRendered = { width: 4000, height: 3000 };

    await prepareForUpload({ uri: "file:///a", width: 0, height: 0, mimeType: "image/jpeg" });

    expect(manipulate).toHaveBeenCalledTimes(2);
    expect(mockResize).toHaveBeenCalledWith({ width: 2048, height: null });
  });

  it("says the photo couldn't be read when it can't be opened", async () => {
    mockSave.mockRejectedValue(new Error("decode failed"));

    await expect(
      prepareForUpload({ uri: "file:///a", width: 10, height: 10, mimeType: "image/heic" }),
    ).rejects.toThrow("That photo couldn't be read.");
  });
});

describe("filenameFor", () => {
  it("gives the name the type's extension", () => {
    expect(filenameFor("IMG_1.HEIC", "image/jpeg")).toBe("IMG_1.jpg");
    expect(filenameFor("tomato.png", "image/png")).toBe("tomato.png");
    expect(filenameFor(null, "image/jpeg")).toBe("photo.jpg");
  });
});
