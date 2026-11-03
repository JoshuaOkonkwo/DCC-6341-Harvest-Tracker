import { AuthRetryableFetchError } from "@supabase/supabase-js";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getClaims } = vi.hoisted(() => ({ getClaims: vi.fn() }));

vi.mock("../../src/lib/supabase.js", () => ({ supabaseAdmin: { auth: { getClaims } } }));

import app from "../../src/app.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";
import { requireAuth } from "../../src/middleware/requireAuth.js";

function makeApp() {
  const testApp = express();
  testApp.use(requireAuth);
  testApp.get("/whoami", (req, res) => {
    res.json({ userId: req.user?.id });
  });
  testApp.use(errorHandler);
  return testApp;
}

const unauthorized = { error: "Authentication required" };

beforeEach(() => {
  getClaims.mockReset();
});

describe("requireAuth", () => {
  it("rejects a request without an Authorization header", async () => {
    const res = await request(makeApp()).get("/whoami");

    expect(res.status).toBe(401);
    expect(res.body).toEqual(unauthorized);
    expect(getClaims).not.toHaveBeenCalled();
  });

  it.each(["Basic dXNlcjpwYXNz", "Bearer", "Bearer two tokens", "just-a-token"])(
    "rejects a malformed header: %s",
    async (header) => {
      const res = await request(makeApp()).get("/whoami").set("Authorization", header);

      expect(res.status).toBe(401);
      expect(getClaims).not.toHaveBeenCalled();
    },
  );

  it("rejects a token Supabase can't verify", async () => {
    getClaims.mockResolvedValue({ data: null, error: new Error("invalid JWT") });

    const res = await request(makeApp()).get("/whoami").set("Authorization", "Bearer bad");

    expect(res.status).toBe(401);
    expect(res.body).toEqual(unauthorized);
  });

  it("returns 503, not 401, when Supabase can't be reached", async () => {
    getClaims.mockResolvedValue({
      data: null,
      error: new AuthRetryableFetchError("fetch failed", 0),
    });
    // The error handler logs every 5xx; keep the test output clean.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp()).get("/whoami").set("Authorization", "Bearer good");
    consoleError.mockRestore();

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Internal server error" });
  });

  it("rejects verified claims that have no user id", async () => {
    getClaims.mockResolvedValue({ data: { claims: { role: "anon" } }, error: null });

    const res = await request(makeApp()).get("/whoami").set("Authorization", "Bearer anon");

    expect(res.status).toBe(401);
  });

  it("sets req.user from a verified token", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } }, error: null });

    const res = await request(makeApp()).get("/whoami").set("Authorization", "Bearer good");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: "user-1" });
    expect(getClaims).toHaveBeenCalledWith("good");
  });

  it("accepts the scheme in any case", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } }, error: null });

    const res = await request(makeApp()).get("/whoami").set("Authorization", "bearer good");

    expect(res.status).toBe(200);
  });
});

describe("app", () => {
  it("requires a token for /api/v1 routes", async () => {
    const res = await request(app).get("/api/v1/anything");

    expect(res.status).toBe(401);
    expect(res.body).toEqual(unauthorized);
  });

  it("keeps /health public", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(getClaims).not.toHaveBeenCalled();
  });
});
