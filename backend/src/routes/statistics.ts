import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { parseBody } from "../lib/requestInput.js";
import { selectionSchema, statisticsQuery } from "../lib/statistics.js";
import { getStatistics, listStatisticsChoices } from "../services/statisticsService.js";

const router = Router();
const choicesQuery = selectionSchema.omit({ plantingIds: true }).extend({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(2000).optional(),
  q: z.string().trim().max(100).optional(),
});
for (const kind of ["gardens", "crops", "plantings"] as const) {
  router.get(`/${kind}`, async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const { limit, cursor, q, ...selection } = parseBody(
      choicesQuery,
      req.query,
      "Invalid statistics filters",
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(await listStatisticsChoices(userId, kind, selection, { limit, cursor, q }));
  });
}
for (const kind of ["growth", "harvests"] as const) {
  router.get(`/${kind}`, async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const query = parseBody(statisticsQuery, req.query, "Invalid statistics query");
    res.setHeader("Cache-Control", "no-store");
    res.json(await getStatistics(userId, kind, query));
  });
}
export default router;
