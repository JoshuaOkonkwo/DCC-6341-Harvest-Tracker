import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { useAuth } from "@/contexts/AuthContext";

import { RequiresSignIn } from "./requires-sign-in";

const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  Redirect: (props: { href: string }) => {
    mockRedirect(props.href);
    return null;
  },
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));

const rememberDestination = jest.fn();
const forgetDestination = jest.fn();

function signedIn(value: boolean) {
  jest.mocked(useAuth).mockReturnValue({
    session: value ? { user: { id: "u-1" } } : null,
    rememberDestination,
    forgetDestination,
  } as unknown as ReturnType<typeof useAuth>);
}

function open() {
  return render(
    <RequiresSignIn destination="/invites/ABC">
      <Text>The page</Text>
    </RequiresSignIn>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("RequiresSignIn", () => {
  it("remembers the page and goes to the landing page when signed out", async () => {
    signedIn(false);

    await open();

    expect(rememberDestination).toHaveBeenCalledWith("/invites/ABC");
    expect(mockRedirect).toHaveBeenCalledWith("/");
    expect(screen.queryByText("The page")).toBeNull();
  });

  it("shows the page when signed in, and forgets the saved destination", async () => {
    signedIn(true);

    await open();

    expect(screen.getByText("The page")).toBeTruthy();
    expect(forgetDestination).toHaveBeenCalled();
    expect(rememberDestination).not.toHaveBeenCalled();
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
