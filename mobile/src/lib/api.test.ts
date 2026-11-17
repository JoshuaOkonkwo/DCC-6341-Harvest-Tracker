import { supabase } from "@/lib/supabase";

import { ApiError, apiRequest, errorMessage } from "./api";

// jest.setup.ts replaces the real Supabase client, so these are mock functions.
const getSession = jest.mocked(supabase.auth.getSession);
const fetchMock = jest.fn();

function signedIn(token = "access-token") {
  getSession.mockResolvedValue({ data: { session: { access_token: token } } } as never);
}

// The error a request fails with. The test fails if the request succeeds.
async function failureOf(request: Promise<unknown>) {
  try {
    await request;
  } catch (error) {
    return error as ApiError;
  }
  throw new Error("Expected the request to fail");
}

function respond(status: number, body?: unknown) {
  fetchMock.mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new Error("no body");
      return body;
    },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_API_URL = "https://api.example.test";
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  signedIn();
});

describe("apiRequest", () => {
  it("calls the API under /api/v1 with the signed-in user's token", async () => {
    respond(200, { items: [] });

    const result = await apiRequest("/organizations/o1/members");

    expect(result).toEqual({ items: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/api/v1/organizations/o1/members");
    expect(init.method).toBe("GET");
    expect(init.headers.Authorization).toBe("Bearer access-token");
  });

  it("sends a JSON body with the right content type", async () => {
    respond(200, { id: "m1" });

    await apiRequest("/organization-members/m1", { method: "PATCH", body: { roleId: "r1" } });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("PATCH");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ roleId: "r1" });
  });

  it("sends no body or content type when there is nothing to send", async () => {
    respond(200, {});

    await apiRequest("/organizations/o1/members");

    const [, init] = fetchMock.mock.calls[0];
    expect(init.body).toBeUndefined();
    expect(init.headers["Content-Type"]).toBeUndefined();
  });

  it("adds query parameters, leaving out the ones that aren't set", async () => {
    respond(200, { items: [] });

    await apiRequest("/organizations/o1/members", {
      query: { limit: 20, cursor: undefined, status: "removed" },
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.example.test/api/v1/organizations/o1/members?limit=20&status=removed",
    );
  });

  it("returns undefined for a 204 response", async () => {
    respond(204);

    expect(await apiRequest("/organization-members/m1", { method: "DELETE" })).toBeUndefined();
  });

  it("raises the server's message and status when a request is refused", async () => {
    respond(409, { error: "An organization needs at least one manager." });

    const failure = await failureOf(apiRequest("/organization-members/m1", { method: "DELETE" }));

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure.status).toBe(409);
    expect(failure.message).toBe("An organization needs at least one manager.");
  });

  it("uses a generic message when the error has no readable body", async () => {
    respond(400);

    const failure = await failureOf(apiRequest("/organizations/o1/members"));

    expect(failure.status).toBe(400);
    expect(failure.message).toBe("Something went wrong. Please try again.");
  });

  it("asks the user to sign in again, without calling the API, when there is no session", async () => {
    getSession.mockResolvedValue({ data: { session: null } } as never);

    const failure = await failureOf(apiRequest("/organizations/o1/members"));

    expect(failure.status).toBe(401);
    expect(failure.message).toBe("Sign in again to continue.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains when the server can't be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));

    const failure = await failureOf(apiRequest("/organizations/o1/members"));

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure.status).toBe(0);
    expect(failure.message).toBe("Can't reach the server. Check your connection and try again.");
  });

  it("explains when the app has no server address configured", async () => {
    delete process.env.EXPO_PUBLIC_API_URL;

    const failure = await failureOf(apiRequest("/organizations/o1/members"));

    expect(failure.status).toBe(0);
    expect(failure.message).toBe("The app isn't set up with a server address.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("apiRequest: server errors", () => {
  it("replaces the server's generic 500 message with friendlier words", async () => {
    respond(500, { error: "Internal server error" });

    const failure = await failureOf(apiRequest("/organizations/o1/members"));

    expect(failure.status).toBe(500);
    expect(failure.message).toBe("Something went wrong on our side. Please try again.");
  });
});

describe("errorMessage", () => {
  it("uses the message of an error", () => {
    expect(errorMessage(new ApiError(409, "An organization needs at least one manager."))).toBe(
      "An organization needs at least one manager.",
    );
  });

  it("falls back to a general message for anything else", () => {
    expect(errorMessage("not an error")).toBe("Something went wrong. Please try again.");
  });
});

it("forwards cancellation to fetch without disguising an abort as a network error", async () => {
  const controller = new AbortController();
  const error = new Error("Aborted");
  error.name = "AbortError";
  fetchMock.mockRejectedValueOnce(error);
  controller.abort();
  await expect(apiRequest("/statistics/harvests", { signal: controller.signal })).rejects.toBe(
    error,
  );
  expect(fetchMock.mock.calls.at(-1)![1].signal).toBe(controller.signal);
});
