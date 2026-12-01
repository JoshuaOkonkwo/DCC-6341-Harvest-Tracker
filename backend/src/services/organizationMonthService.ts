import { dashboardPeriod } from "../lib/dashboardPeriod.js";
import { httpError } from "../lib/httpError.js";
import { inTransaction } from "../repositories/executor.js";
import { findVisibleGardenIdsOfOwner } from "../repositories/gardenRepository.js";
import { countActivityBetween } from "../repositories/organizationMonthRepository.js";
import { organizationAccessOf } from "./organizationAccess.js";

// What the organization's gardens have recorded this calendar month, in the viewer's time zone:
// counts only, since harvests come in many units. Only gardens the caller can see are counted, so
// a garden hidden from them doesn't show through. Anyone who isn't an active member gets a 404.
export async function getOrganizationMonth(
  userId: string,
  organizationId: string,
  timeZone: string,
) {
  return inTransaction(async (tx) => {
    if (!(await organizationAccessOf(tx, organizationId, userId))) {
      throw httpError(404, "Organization not found.");
    }
    const gardenIds = await findVisibleGardenIdsOfOwner(tx, userId, {
      organizationId,
      ownerUserId: null,
    });
    const { monthStart, today } = dashboardPeriod(timeZone);
    const counts = await countActivityBetween(tx, gardenIds, {
      from: monthStart,
      to: today,
      timeZone,
    });
    return { from: monthStart, ...counts };
  });
}
