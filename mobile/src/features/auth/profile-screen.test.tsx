import { act, fireEvent, render, screen } from "@testing-library/react-native";

import ProfileScreen from "@/app/(tabs)/profile";
import { supabase } from "@/lib/supabase";
import { getMyProfile } from "@/services/profile";

const mockPush = jest.fn();
let runFocusEffect: () => void;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { user: { email: "maya@example.com" } } }),
}));
jest.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: jest.fn() } } }));
jest.mock("@/services/profile", () => ({ getMyProfile: jest.fn() }));

const signOut = jest.mocked(supabase.auth.signOut);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getMyProfile).mockResolvedValue({ firstName: "Maya", lastName: "Lopez" } as never);
});

async function showScreen() {
  await render(<ProfileScreen />);
  await act(async () => runFocusEffect());
}

describe("ProfileScreen", () => {
  it("shows the person's name and email, without a subtitle or the Reminders toggle", async () => {
    await showScreen();

    expect(screen.getByRole("header", { name: "Profile" })).toBeTruthy();
    expect(screen.getByText("Maya Lopez")).toBeTruthy();
    expect(screen.getByText("maya@example.com")).toBeTruthy();
    expect(screen.queryByText(/app preferences/)).toBeNull();
    expect(screen.queryByText("Reminders")).toBeNull();
  });

  it("opens Edit profile", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Edit profile" }));

    expect(mockPush).toHaveBeenCalledWith("/edit-profile");
  });

  it("opens Privacy", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Privacy" }));

    expect(mockPush).toHaveBeenCalledWith("/privacy");
  });

  it("asks before signing out, and can be cancelled", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByText(/Sign out\? You'll need to sign in again/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Stay signed in" }));

    expect(signOut).not.toHaveBeenCalled();
  });

  it("signs out once confirmed", async () => {
    signOut.mockResolvedValue({ error: null });
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, sign out" }));

    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("keeps the confirmation open, with the reason, when signing out fails", async () => {
    signOut.mockResolvedValue({ error: new Error("offline") } as never);
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, sign out" }));

    expect(await screen.findByText("You couldn't be signed out. Try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Yes, sign out" })).toBeTruthy();
  });
});
