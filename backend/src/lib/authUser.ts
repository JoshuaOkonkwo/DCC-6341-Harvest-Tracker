import type { Request } from "express";

// requireAuth (src/middleware/requireAuth.ts) sets req.user on every /api/v1 request.
export function getAuthenticatedUserId(req: Request): string {
  const id = req.user?.id;
  if (!id) {
    throw Object.assign(new Error("Authentication required"), { status: 401 });
  }
  return id;
}
