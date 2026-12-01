import { raw, Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { REPORT_MIME } from "../lib/harvestReportFile.js";
import {
  harvestExportQuery,
  harvestImportQuery,
  MAX_REPORT_BYTES,
} from "../lib/harvestReportRows.js";
import { httpError } from "../lib/httpError.js";
import { parseBody } from "../lib/requestInput.js";
import {
  exportHarvestReport,
  harvestReportAccess,
  importHarvestReport,
} from "../services/harvestReportService.js";

const router = Router();
const readFile = raw({ type: Object.values(REPORT_MIME), limit: MAX_REPORT_BYTES, inflate: false });

router.get("/harvests/access", async (req, res) => {
  const { gardenId } = parseBody(
    z.strictObject({ gardenId: z.uuid() }),
    req.query,
    "Invalid report garden",
  );
  res.set("Cache-Control", "no-store");
  res.json(await harvestReportAccess(getAuthenticatedUserId(req), gardenId));
});

router.get("/harvests/export", async (req, res) => {
  const query = parseBody(harvestExportQuery, req.query, "Invalid harvest report options");
  const file = await exportHarvestReport(getAuthenticatedUserId(req), query);
  res.attachment(`harvests-${query.from}-${query.to}.${query.format}`);
  res.set("Content-Type", REPORT_MIME[query.format]);
  res.set("Cache-Control", "no-store");
  res.send(file);
});

for (const action of ["preview", "commit"] as const) {
  router.post(`/harvests/import/${action}`, readFile, async (req, res) => {
    const query = parseBody(harvestImportQuery, req.query, "Invalid harvest import options");
    if (!req.is(REPORT_MIME[query.format])) {
      throw httpError(415, "The file type must match its report format.");
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw httpError(400, "Choose a spreadsheet to import.");
    }

    const result = await importHarvestReport(
      getAuthenticatedUserId(req),
      query,
      req.body,
      action === "commit",
    );
    res.set("Cache-Control", "no-store");
    res.json(result);
  });
}

export default router;
