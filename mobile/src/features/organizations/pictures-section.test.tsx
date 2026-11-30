import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";

import * as api from "./api";
import { OrganizationBanner, OrganizationThumbnail } from "./organization-art";
import type { PictureFile } from "./api";
import type { PickedImage } from "./picture-cropper";
import { PicturesSection } from "./pictures-section";
import type { OrganizationView } from "./types";

jest.mock("./api");
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
// The cropper has gestures and the image manipulator; here it's only checked what it's given, and
// it hands back a file when told to.
type CropperProps = {
  image: PickedImage | undefined;
  picture: string;
  onCancel: () => void;
  onDone: (file: PictureFile) => Promise<unknown>;
};
const mockCropper = jest.fn((_props: CropperProps) => null);
jest.mock("./picture-cropper", () => ({
  PictureCropper: (props: CropperProps) => mockCropper(props),
  measured: async (image: PickedImage) => image,
  downloadedBanner: async (url: string) => ({
    uri: `file:///saved/${url.length}`,
    width: 1600,
    height: 842,
  }),
}));
const cropperProps = () => mockCropper.mock.lastCall![0];

const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const upload = jest.mocked(api.uploadOrganizationPicture);
const remove = jest.mocked(api.removeOrganizationPicture);

function view(overrides: Partial<OrganizationView> = {}): OrganizationView {
  return {
    id: "o-1",
    name: "Maple Club",
    description: null,
    organizationType: "standard",
    isPublic: false,
    memberLimit: null,
    color: null,
    ownerUserId: "u-1",
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    memberCount: 3,
    isOwner: true,
    role: { id: "r-manager", name: "Manager" },
    capabilities: ["manage_organization"],
    bannerUrl: null,
    logoUrl: null,
    ...overrides,
  };
}

const file: PictureFile = {
  uri: "file:///cropped.jpg",
  filename: "banner.jpg",
  mediaType: "image/jpeg",
  byteSize: 1000,
};

beforeEach(() => {
  jest.clearAllMocks();
  library.mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///photo.heic", width: 4000, height: 3000 }],
  } as ImagePicker.ImagePickerResult);
});

describe("PicturesSection", () => {
  it("offers choosing a banner and a logo when there are none, and nothing to remove", async () => {
    await render(<PicturesSection organization={view()} onChanged={jest.fn()} />);

    expect(screen.getByRole("button", { name: "Choose banner" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choose logo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("opens the cropper with the chosen photo, without asking for its EXIF data", async () => {
    await render(<PicturesSection organization={view()} onChanged={jest.fn()} />);

    await fireEvent.press(screen.getByRole("button", { name: "Choose banner" }));

    expect(library).toHaveBeenCalledWith(expect.objectContaining({ exif: false }));
    expect(cropperProps()).toMatchObject({
      picture: "banner",
      image: { uri: "file:///photo.heic", width: 4000, height: 3000 },
    });
  });

  it("doesn't open the cropper when the person changes their mind", async () => {
    library.mockResolvedValue({ canceled: true, assets: null });
    await render(<PicturesSection organization={view()} onChanged={jest.fn()} />);

    await fireEvent.press(screen.getByRole("button", { name: "Choose logo" }));

    expect(cropperProps().image).toBeUndefined();
  });

  it("uploads the cropped picture as the one chosen, and passes on the result", async () => {
    const onChanged = jest.fn();
    upload.mockResolvedValue(view({ logoUrl: "https://logo" }));
    await render(<PicturesSection organization={view()} onChanged={onChanged} />);
    await fireEvent.press(screen.getByRole("button", { name: "Choose logo" }));

    await act(async () => {
      await cropperProps().onDone(file);
    });

    expect(upload).toHaveBeenCalledWith("o-1", "logo", file);
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ logoUrl: "https://logo" }));
    expect(cropperProps().image).toBeUndefined();
  });

  it("asks before removing a picture, and removes it once confirmed", async () => {
    const onChanged = jest.fn();
    remove.mockResolvedValue(view());
    await render(
      <PicturesSection
        organization={view({ bannerUrl: "https://banner" })}
        onChanged={onChanged}
      />,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Remove banner" }));
    expect(remove).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Yes, remove the banner" }));

    expect(remove).toHaveBeenCalledWith("o-1", "banner");
    expect(onChanged).toHaveBeenCalled();
  });

  it("crops a logo from the banner, once there is one", async () => {
    const { rerender } = await render(
      <PicturesSection organization={view()} onChanged={jest.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "Crop from banner" })).toBeNull();

    await rerender(
      <PicturesSection
        organization={view({ bannerUrl: "https://banner" })}
        onChanged={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Crop from banner" }));

    expect(library).not.toHaveBeenCalled();
    expect(cropperProps()).toMatchObject({
      picture: "logo",
      image: { uri: "file:///saved/14", width: 1600, height: 842 },
    });
  });

  it("says a logo falls back to the middle of the banner", async () => {
    await render(
      <PicturesSection
        organization={view({ bannerUrl: "https://banner" })}
        onChanged={jest.fn()}
      />,
    );

    expect(screen.getByText(/Uses the middle of the banner/)).toBeTruthy();
  });
});

describe("organization pictures", () => {
  const hidden = { includeHiddenElements: true };

  it("shows an uploaded banner over the pattern", async () => {
    await render(<OrganizationBanner organization={view({ bannerUrl: "https://banner" })} />);

    expect(screen.getByTestId("organization-banner-image", hidden).props.source).toEqual([
      { uri: "https://banner" },
    ]);
  });

  it("uses the logo, then the banner, then the initials for the square", async () => {
    const square = (overrides: Partial<OrganizationView>) =>
      render(<OrganizationThumbnail organization={view(overrides)} size={48} />);
    const shown = () => screen.queryByTestId("organization-square-image-o-1", hidden);

    await square({ logoUrl: "https://logo", bannerUrl: "https://banner" });
    expect(shown()?.props.source).toEqual([{ uri: "https://logo" }]);

    await square({ bannerUrl: "https://banner" });
    expect(shown()?.props.source).toEqual([{ uri: "https://banner" }]);

    await square({});
    expect(shown()).toBeNull();
    expect(screen.getByText("MC", hidden)).toBeTruthy();
  });
});
