import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { validationError } from "../lib/validation.js";
import { getDashboardSummary } from "../services/dashboardService.js";

const query = z.object({
  timeZone: z
    .string()
    .refine((timeZone) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone });
        return true;
      } catch {
        return false;
      }
    }, "Invalid time zone.")
    .default("UTC"),
});
const router = Router();
router.get("/", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const userId = getAuthenticatedUserId(req);
  const parsed = query.safeParse(req.query);
  if (!parsed.success) throw validationError("Invalid dashboard query", parsed.error);
  res.json(await getDashboardSummary(userId, parsed.data.timeZone));
});
export default router;
