import type { Request, Response, NextFunction } from "express";

import { supabaseAdmin } from "../lib/supabase.js";

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Read the Authorization header
  const authorization = req.headers.authorization;

  // Require exactly: Bearer <token>
  const match = /^Bearer ([^\s]+)$/.exec(
    authorization ?? ""
  );

  if (!match) {
    res.status(401).json({
      error: "Missing or invalid authorization token.",
    });
    return;
  }

  const accessToken = match[1];

  try {
    // Ask Supabase to verify the token
    const { data, error } =
      await supabaseAdmin.auth.getUser(accessToken);

    if (error || !data.user) {
      res.status(401).json({
        error: "Invalid or expired access token.",
      });
      return;
    }

    // Authentication succeeded
    req.user = {
      id: data.user.id,
      email: data.user.email,
    };

    // Continue to the protected route
    next();

  } catch {
    // The authentication service may be unreachable.
    // Do not mistake this for invalid credentials.
    res.status(503).json({
      error: "Authentication service unavailable.",
    });
  }
}