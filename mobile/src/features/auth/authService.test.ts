import { supabase } from "@/lib/supabase";

import { LogIn, signOut, signUp } from "./authService";

// jest.setup.ts replaces the real Supabase client, so these are mock functions.
const auth = jest.mocked(supabase.auth);

beforeEach(() => {
  jest.clearAllMocks();
});

describe("authService", () => {
  it("signs in with the email and password", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null } as never);

    const result = await LogIn("maya@example.com", "Password1");

    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "maya@example.com",
      password: "Password1",
    });
    expect(result.error).toBeNull();
  });

  it("returns the error when sign in fails", async () => {
    const error = new Error("Invalid login credentials");
    auth.signInWithPassword.mockResolvedValue({ data: {}, error } as never);

    const result = await LogIn("maya@example.com", "wrong");

    expect(result.error).toBe(error);
  });

  it("signs up with the email and password", async () => {
    auth.signUp.mockResolvedValue({ data: {}, error: null } as never);

    await signUp("maya@example.com", "Password1");

    expect(auth.signUp).toHaveBeenCalledWith({
      email: "maya@example.com",
      password: "Password1",
    });
  });

  it("signs out", async () => {
    auth.signOut.mockResolvedValue({ error: null } as never);

    await signOut();

    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });
});
