import { Router } from "express";

import { supabaseAdmin } from "../lib/supabase.js";
import { getDashboardSummary } from "../services/dashboardService.js";

export const dashboardRouter = Router();

dashboardRouter.get("/", async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");

  const authorization = req.get("authorization");
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];

  if (!token) {
    res.status(401).json({
      error: "Authentication required.",
    });
    return;
  }

  const timeZone = req.query.timeZone ?? "UTC";

  if (typeof timeZone !== "string") {
    res.status(400).json({
      error: "Invalid time zone.",
    });
    return;
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format();
  } catch {
    res.status(400).json({
      error: "Invalid time zone.",
    });
    return;
  }

  try {
    const {
      data: { user },
      error,
    } = await supabaseAdmin.auth.getUser(token);

    if (error || !user) {
      res.status(401).json({
        error: "Your session has expired.",
      });
      return;
    }

    const dashboard = await getDashboardSummary(user.id, timeZone);

    res.status(200).json(dashboard);
  } catch (error) {
    next(error);
  }
});
