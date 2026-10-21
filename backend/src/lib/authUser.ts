import type { Request } from "express";

export function getAuthenticatedUserId(req: Request): string {
  const id = (req as Request & { user?: { id: string } }).user?.id;
  if (!id) {
    throw Object.assign(new Error("Authentication required"), { status: 401 });
  }
  return id;
}
