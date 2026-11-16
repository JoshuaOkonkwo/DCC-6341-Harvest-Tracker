import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";

import { supabase } from "@/lib/supabase";
import { getMyProfile } from "@/services/profile";

import { AuthProvider, useAuth } from "./AuthContext";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("@/services/profile", () => ({
  getMyProfile: jest.fn(),
  initializeMyProfile: jest.fn(),
}));

type AuthListener = (event: string, session: unknown) => void;

function Probe() {
  const {
    profileStatus,
    session,
    isLoading,
    pendingDestination,
    rememberDestination,
    forgetDestination,
  } = useAuth();
  return (
    <>
      <Text>{`profile: ${profileStatus}, token: ${session?.access_token}`}</Text>
      <Text>{isLoading ? "loading" : "ready"}</Text>
      <Text>{`pending: ${pendingDestination}`}</Text>
      <Pressable accessibilityRole="button" onPress={() => rememberDestination("/invites/ABC")}>
        <Text>remember</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={forgetDestination}>
        <Text>forget</Text>
      </Pressable>
    </>
  );
}

// Renders the provider and starts it off signed out, the way Supabase does on launch.
async function start() {
  let listener: AuthListener = () => {};
  jest.mocked(supabase.auth.onAuthStateChange).mockImplementation((callback) => {
    listener = callback as unknown as AuthListener;
    return { data: { subscription: { unsubscribe: jest.fn() } } } as never;
  });
  await render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await act(async () => listener("INITIAL_SESSION", null));
  return (event: string) => act(async () => listener(event, null));
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.mocked(getMyProfile).mockResolvedValue({} as never);
});

describe("the destination a link was opening", () => {
  it("is read from storage before the app stops loading", async () => {
    await AsyncStorage.setItem(
      "auth.pendingDestination",
      JSON.stringify({ destination: "/beds/qr/q-1", savedAt: Date.now() }),
    );

    await start();

    await waitFor(() => expect(screen.getByText("ready")).toBeTruthy());
    expect(screen.getByText("pending: /beds/qr/q-1")).toBeTruthy();
  });

  it("is saved so it survives the app closing", async () => {
    await start();

    await fireEvent.press(screen.getByRole("button", { name: "remember" }));

    expect(screen.getByText("pending: /invites/ABC")).toBeTruthy();
    await waitFor(async () =>
      expect(await AsyncStorage.getItem("auth.pendingDestination")).toContain("/invites/ABC"),
    );
  });

  it("is forgotten on sign-out, so it doesn't open for the next person", async () => {
    await AsyncStorage.setItem(
      "auth.pendingDestination",
      JSON.stringify({ destination: "/beds/qr/q-1", savedAt: Date.now() }),
    );
    const send = await start();
    await waitFor(() => expect(screen.getByText("pending: /beds/qr/q-1")).toBeTruthy());

    await send("SIGNED_OUT");

    expect(screen.getByText("pending: null")).toBeTruthy();
    await waitFor(async () =>
      expect(await AsyncStorage.getItem("auth.pendingDestination")).toBeNull(),
    );
  });
});

it("keeps a ready profile when the same user's token changes", async () => {
  let listener: AuthListener = () => {};
  jest.mocked(supabase.auth.onAuthStateChange).mockImplementation((callback) => {
    listener = callback as unknown as AuthListener;
    return { data: { subscription: { unsubscribe: jest.fn() } } } as never;
  });
  await render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  const session = { user: { id: "user", user_metadata: {} }, access_token: "old" };
  await act(async () => listener("SIGNED_IN", session));
  await waitFor(() => expect(screen.getByText("profile: ready, token: old")).toBeTruthy());
  await act(async () => listener("TOKEN_REFRESHED", { ...session, access_token: "new" }));
  expect(screen.getByText("profile: ready, token: new")).toBeTruthy();
  expect(getMyProfile).toHaveBeenCalledTimes(1);
});
