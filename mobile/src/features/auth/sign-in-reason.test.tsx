import { render, screen } from "@testing-library/react-native";

import { useAuth } from "@/contexts/AuthContext";

import { SignInReason } from "./sign-in-reason";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));

function waiting(pendingDestination: string | null) {
  jest.mocked(useAuth).mockReturnValue({ pendingDestination } as ReturnType<typeof useAuth>);
}

describe("SignInReason", () => {
  it("says why when an invite link is waiting", async () => {
    waiting("/invites/ABC");

    await render(<SignInReason lead="Log in" />);

    expect(screen.getByText("Log in to accept this invite.")).toBeTruthy();
  });

  it("says why when a bed's label is waiting", async () => {
    waiting("/beds/qr/q-1");

    await render(<SignInReason lead="Create an account" />);

    expect(screen.getByText("Create an account to open this garden bed.")).toBeTruthy();
  });

  it("shows nothing when no link is waiting", async () => {
    waiting(null);

    await render(<SignInReason lead="Log in" />);

    expect(screen.queryByText(/Log in/)).toBeNull();
  });
});
