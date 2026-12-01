import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Declare mocks before the app is imported.
const mocks = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getProfile: vi.fn(),
  initializeProfile: vi.fn(),
  updateProfile: vi.fn(),
  deleteAccount: vi.fn(),
}));

// Mock token verification in requireAuth.
vi.mock("../../src/lib/supabase.js", () => ({
  supabaseAdmin: { auth: { getClaims: mocks.getClaims } },
}));

// Mock profile persistence.
vi.mock("../../src/services/profileService.js", () => ({
  getProfile: mocks.getProfile,
  initializeProfile: mocks.initializeProfile,
  updateProfile: mocks.updateProfile,
}));

vi.mock("../../src/services/accountService.js", () => ({
  deleteAccount: mocks.deleteAccount,
}));

// Import the real Express app.
import app from "../../src/app.js";

const ENDPOINT = "/api/v1/me";

const TEST_USER_ID = "8ed216a7-27bb-4afe-a3eb-5b57b8fc3a32";
const VALID_TOKEN = "valid-test-token";
const INVALID_TOKEN = "invalid-test-token";

const validProfile = {
  firstName: "Maya",
  lastName: "Chen",
};

const expectedProfile = {
  id: TEST_USER_ID,
  ...validProfile,
};

describe("PATCH /api/v1/me", () => {
  it("updates both names for the authenticated caller", async () => {
    mocks.updateProfile.mockResolvedValue(expectedProfile);
    const response = await request(app)
      .patch(ENDPOINT)
      .set("Authorization", `Bearer ${VALID_TOKEN}`)
      .send({ firstName: " Maya ", lastName: " Chen " });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(expectedProfile);
    expect(mocks.updateProfile).toHaveBeenCalledWith(TEST_USER_ID, "Maya", "Chen");
  });

  it("rejects a profile ID supplied by the caller", async () => {
    const response = await request(app)
      .patch(ENDPOINT)
      .set("Authorization", `Bearer ${VALID_TOKEN}`)
      .send({ ...validProfile, id: TEST_USER_ID });

    expect(response.status).toBe(400);
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it("requires an access token", async () => {
    const response = await request(app).patch(ENDPOINT).send(validProfile);

    expect(response.status).toBe(401);
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });
});

// Simulate a token Supabase verifies.
function mockValidAuthentication() {
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: TEST_USER_ID } }, error: null });
}

// Simulate a token Supabase rejects.
function mockInvalidAuthentication() {
  mocks.getClaims.mockResolvedValue({ data: null, error: new Error("Invalid JWT") });
}

// Helper for authenticated POST requests.
function postProfile(body: Record<string, unknown>) {
  return request(app).post(ENDPOINT).set("Authorization", `Bearer ${VALID_TOKEN}`).send(body);
}

beforeEach(() => {
  vi.resetAllMocks();
  mockValidAuthentication();
});

describe("POST /api/v1/me", () => {
  it("creates a profile for the verified user and returns 201", async () => {
    mocks.initializeProfile.mockResolvedValue({ profile: expectedProfile, created: true });

    const response = await postProfile(validProfile);

    expect(response.status).toBe(201);
    expect(response.body).toEqual(expectedProfile);
    expect(mocks.getClaims).toHaveBeenCalledWith(VALID_TOKEN);
    expect(mocks.initializeProfile).toHaveBeenCalledWith(TEST_USER_ID, "Maya", "Chen");
  });

  it("returns 200 and the existing profile when one already exists", async () => {
    const existingProfile = { id: TEST_USER_ID, firstName: "Original", lastName: "Name" };
    mocks.initializeProfile.mockResolvedValue({ profile: existingProfile, created: false });

    const response = await postProfile(validProfile);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(existingProfile);
  });

  it("trims names before saving", async () => {
    mocks.initializeProfile.mockResolvedValue({ profile: expectedProfile, created: true });

    await postProfile({ firstName: "  Maya ", lastName: " Chen  " });

    expect(mocks.initializeProfile).toHaveBeenCalledWith(TEST_USER_ID, "Maya", "Chen");
  });

  it("rejects an empty first name with 400 and names the field", async () => {
    const response = await postProfile({ firstName: "   ", lastName: "Chen" });

    expect(response.status).toBe(400);
    expect(response.body.error).toContain("firstName");
    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  it("rejects unexpected fields with 400", async () => {
    const response = await postProfile({ ...validProfile, isAdmin: true });

    expect(response.status).toBe(400);
    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  it("rejects a user ID supplied in the request body", async () => {
    const response = await postProfile({
      id: "fba3eaca-8098-4d53-adf1-fb7a6c4b9509",
      ...validProfile,
    });

    // Unknown fields are rejected, so the body can't override the verified user.
    expect(response.status).toBe(400);
    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  it("rejects requests without an access token", async () => {
    const response = await request(app).post(ENDPOINT).send(validProfile);

    expect(response.status).toBe(401);
    expect(mocks.getClaims).not.toHaveBeenCalled();
    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  it("rejects an invalid access token", async () => {
    mockInvalidAuthentication();

    const response = await request(app)
      .post(ENDPOINT)
      .set("Authorization", `Bearer ${INVALID_TOKEN}`)
      .send(validProfile);

    expect(response.status).toBe(401);
    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/me", () => {
  it("returns the verified user's profile", async () => {
    mocks.getProfile.mockResolvedValue(expectedProfile);

    const response = await request(app).get(ENDPOINT).set("Authorization", `Bearer ${VALID_TOKEN}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(expectedProfile);
    expect(mocks.getProfile).toHaveBeenCalledWith(TEST_USER_ID);
  });

  it("returns 404 when the user has no profile", async () => {
    mocks.getProfile.mockRejectedValue(
      Object.assign(new Error("Profile not found."), { status: 404 }),
    );

    const response = await request(app).get(ENDPOINT).set("Authorization", `Bearer ${VALID_TOKEN}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Profile not found." });
  });

  it("rejects requests without an access token", async () => {
    const response = await request(app).get(ENDPOINT);

    expect(response.status).toBe(401);
    expect(mocks.getProfile).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/v1/me", () => {
  function deleteAccount(body?: Record<string, unknown>) {
    const call = request(app).delete(ENDPOINT).set("Authorization", `Bearer ${VALID_TOKEN}`);
    return body ? call.send(body) : call;
  }

  it("deletes the caller's account with the password as typed", async () => {
    mocks.deleteAccount.mockResolvedValue(undefined);

    const response = await deleteAccount({ password: " secret pass " });

    expect(response.status).toBe(204);
    expect(mocks.deleteAccount).toHaveBeenCalledWith(TEST_USER_ID, " secret pass ");
  });

  it.each([
    ["no body", undefined],
    ["an empty password", { password: "" }],
    ["a user id", { password: "Password1", userId: TEST_USER_ID }],
  ])("rejects %s with 400", async (_case, body) => {
    const response = await deleteAccount(body);

    expect(response.status).toBe(400);
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
  });

  it("passes on the service's refusal", async () => {
    mocks.deleteAccount.mockRejectedValue(
      Object.assign(new Error("That password isn't right."), { status: 403 }),
    );

    const response = await deleteAccount({ password: "wrong" });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "That password isn't right." });
  });

  it("requires an access token", async () => {
    const response = await request(app).delete(ENDPOINT).send({ password: "Password1" });

    expect(response.status).toBe(401);
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
  });
});
