import { fireEvent, render, screen } from "@testing-library/react-native";
import { useCameraPermissions } from "expo-camera";
import { Linking } from "react-native";

import PrivacyScreen from "@/app/privacy";
import { ApiError } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { deleteMyAccount } from "@/services/profile";

jest.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: jest.fn() } } }));
jest.mock("@/services/profile", () => ({ deleteMyAccount: jest.fn() }));
jest.mock("expo-camera", () => ({ useCameraPermissions: jest.fn() }));

const signOut = jest.mocked(supabase.auth.signOut);
const deleteAccount = jest.mocked(deleteMyAccount);
const requestCamera = jest.fn();

function cameraAccess(permission: { granted: boolean; status: string; canAskAgain: boolean }) {
  jest
    .mocked(useCameraPermissions)
    .mockReturnValue([permission as never, requestCamera, jest.fn()] as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  signOut.mockResolvedValue({ error: null });
  cameraAccess({ granted: true, status: "granted", canAskAgain: true });
});

async function openConfirmation() {
  await render(<PrivacyScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Delete account" }));
}

describe("PrivacyScreen", () => {
  it("asks for the password before deleting, and can be cancelled", async () => {
    await openConfirmation();

    expect(screen.getByText(/This can’t be undone/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Yes, delete my account" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "Keep my account" }));

    expect(screen.queryByText(/This can’t be undone/)).toBeNull();
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("deletes the account with the password, then signs out on this phone", async () => {
    deleteAccount.mockResolvedValue(undefined);
    await openConfirmation();

    await fireEvent.changeText(screen.getByLabelText("Password"), "Password1");
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete my account" }));

    expect(deleteAccount).toHaveBeenCalledWith("Password1");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("shows why the account couldn't be deleted, and stays signed in", async () => {
    deleteAccount.mockRejectedValue(
      new ApiError(409, "Transfer ownership of Green Club before deleting your account."),
    );
    await openConfirmation();

    await fireEvent.changeText(screen.getByLabelText("Password"), "Password1");
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete my account" }));

    expect(
      await screen.findByText("Transfer ownership of Green Club before deleting your account."),
    ).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("Camera permission", () => {
  it("shows that the camera is allowed, and opens Settings to change it", async () => {
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
    await render(<PrivacyScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Camera, Allowed" }));

    expect(openSettings).toHaveBeenCalled();
    expect(requestCamera).not.toHaveBeenCalled();
  });

  it("asks the phone for access when it hasn't been asked yet", async () => {
    cameraAccess({ granted: false, status: "undetermined", canAskAgain: true });
    await render(<PrivacyScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Camera, Not asked yet" }));

    expect(requestCamera).toHaveBeenCalled();
  });

  it("opens Settings once the phone won't ask again", async () => {
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
    cameraAccess({ granted: false, status: "denied", canAskAgain: false });
    await render(<PrivacyScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Camera, Not allowed" }));

    expect(openSettings).toHaveBeenCalled();
    expect(requestCamera).not.toHaveBeenCalled();
  });
});
