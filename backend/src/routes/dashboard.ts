import { Router } from "express";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { parseBody, timeZoneQuery } from "../lib/requestInput.js";
import { getDashboardSummary } from "../services/dashboardService.js";

const router = Router();
router.get("/", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const userId = getAuthenticatedUserId(req);
  const { timeZone } = parseBody(timeZoneQuery, req.query, "Invalid dashboard query");
  res.json(await getDashboardSummary(userId, timeZone));
});
export default router;
