import { fireEvent, render, screen } from "@testing-library/react-native";

import PrivacyScreen from "@/app/privacy";
import { ApiError } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { deleteMyAccount } from "@/services/profile";

jest.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: jest.fn() } } }));
jest.mock("@/services/profile", () => ({ deleteMyAccount: jest.fn() }));

const signOut = jest.mocked(supabase.auth.signOut);
const deleteAccount = jest.mocked(deleteMyAccount);

beforeEach(() => {
  jest.clearAllMocks();
  signOut.mockResolvedValue({ error: null });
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
