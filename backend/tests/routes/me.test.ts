import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

// Declare mocks before the app is imported.
const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  initializeProfile: vi.fn(),
}));

// Mock Supabase authentication.
vi.mock("../../src/lib/supabase.js", () => ({
  supabaseAdmin: {
    auth: {
      getUser: mocks.getUser,
    },
  },
}));

// Mock profile persistence.
vi.mock("../../src/services/profileService.js", () => ({
  initializeProfile: mocks.initializeProfile,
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

// Simulate successful Supabase authentication.
function mockValidAuthentication() {
  mocks.getUser.mockResolvedValue({
    data: {
      user: {
        id: TEST_USER_ID,
        email: "maya@example.com",
      },
    },
    error: null,
  });
}

// Simulate an invalid Supabase token.
function mockInvalidAuthentication() {
  mocks.getUser.mockResolvedValue({
    data: {
      user: null,
    },
    error: {
      message: "Invalid JWT",
    },
  });
}

// Helper for authenticated POST requests.
function postProfile(body: Record<string, unknown>) {
  return request(app)
    .post(ENDPOINT)
    .set("Authorization", `Bearer ${VALID_TOKEN}`)
    .send(body);
}

describe("POST /api/v1/me", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockValidAuthentication();
  });

  // TEST 1
  it("creates a profile and returns 201", async () => {
    mocks.initializeProfile.mockResolvedValue({
      profile: expectedProfile,
      created: true,
    });

    const response = await postProfile(validProfile);

    console.log("Response:", response.status, response.body); // ---

    expect(mocks.getUser).toHaveBeenCalledWith(
        VALID_TOKEN
    );                                                                                          // -----

    expect(response.status).toBe(201);
    expect(response.body).toEqual(expectedProfile);

    // expect(mocks.initializeProfile).toHaveBeenCalledWith(
    //   TEST_USER_ID,
    //   "Maya",
    //   "Chen"
    // );
  });

  // TEST 2
  it("returns 200 and the original profile when it exists", async () => {
    const existingProfile = {
      id: TEST_USER_ID,
      firstName: "Original",
      lastName: "Name",
    };

    mocks.initializeProfile
      .mockResolvedValueOnce({
        profile: existingProfile,
        created: true,
      })
      .mockResolvedValueOnce({
        profile: existingProfile,
        created: false,
      });

    const firstResponse = await postProfile(validProfile);
    const secondResponse = await postProfile(validProfile);

    expect(firstResponse.status).toBe(201);
    expect(secondResponse.status).toBe(200);

    expect(secondResponse.body).toEqual(existingProfile);
    expect(mocks.initializeProfile).toHaveBeenCalledTimes(2);
  });

  // TEST 3
  it("rejects an empty first name with 400", async () => {
    const response = await postProfile({
      firstName: "",
      lastName: "Chen",
    });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty("error");

    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  // TEST 4
  it("rejects unexpected fields with 400", async () => {
    const response = await postProfile({
      firstName: "Maya",
      lastName: "Chen",
      isAdmin: true,
    });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty("error");

    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  // TEST 5
  it("rejects requests without an access token", async () => {
    const response = await request(app)
      .post(ENDPOINT)
      .send(validProfile);

    expect(response.status).toBe(401);
    expect(response.body).toHaveProperty("error");

    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  // TEST 6
  it("rejects an invalid access token", async () => {
    mockInvalidAuthentication();

    const response = await request(app)
      .post(ENDPOINT)
      .set("Authorization", `Bearer ${INVALID_TOKEN}`)
      .send(validProfile);

    expect(response.status).toBe(401);
    expect(response.body).toHaveProperty("error");

    expect(mocks.getUser).toHaveBeenCalledWith(INVALID_TOKEN);
    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  // TEST 7
  it("rejects a user ID supplied in the request body", async () => {
    const response = await postProfile({
      id: "fba3eaca-8098-4d53-adf1-fb7a6c4b9509",
      firstName: "Maya",
      lastName: "Chen",
    });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty("error");

    expect(mocks.initializeProfile).not.toHaveBeenCalled();
  });

  // TEST 8
  it("handles concurrent profile requests idempotently", async () => {
    const storedProfiles = new Map<string, typeof expectedProfile>();

    mocks.initializeProfile.mockImplementation(
      async (
        userId: string,
        firstName: string,
        lastName: string
      ) => {
        const existing = storedProfiles.get(userId);

        if (existing) {
          return {
            profile: existing,
            created: false,
          };
        }

        const profile = {
          id: userId,
          firstName,
          lastName,
        };

        storedProfiles.set(userId, profile);

        return {
          profile,
          created: true,
        };
      }
    );

    const [response1, response2] = await Promise.all([
      postProfile(validProfile),
      postProfile(validProfile),
    ]);

    const statuses = [
      response1.status,
      response2.status,
    ].sort();

    expect(statuses).toEqual([200, 201]);

    expect(storedProfiles.size).toBe(1);

    expect(response1.body).toEqual(expectedProfile);
    expect(response2.body).toEqual(expectedProfile);
  });
});
