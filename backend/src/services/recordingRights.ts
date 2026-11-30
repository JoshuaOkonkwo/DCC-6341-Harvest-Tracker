import type { Executor } from "../repositories/executor.js";
import { plantingGardens } from "../repositories/statisticsRepository.js";
import { capabilitiesOnGarden } from "./gardenAccess.js";

// Whether the caller may record a harvest or an observation on each planting, so the app offers
// those shortcuts only where saving would work, such as not to someone who is only a Viewer. Uses
// the same rule as recording does (capabilitiesOnGarden). Used by Statistics and the dashboard.
export async function recordingRights(tx: Executor, userId: string, plantingIds: string[]) {
  const rows = await plantingGardens(tx, plantingIds);
  const byGarden = new Map<string, Promise<string[]>>();
  return Promise.all(
    rows.map(async ({ plantingId, ...target }) => {
      if (!byGarden.has(target.id)) {
        byGarden.set(target.id, capabilitiesOnGarden(tx, target, userId));
      }
      const capabilities = await byGarden.get(target.id)!;
      return {
        id: plantingId,
        canAddHarvest: capabilities.includes("add_harvest"),
        canAddObservation: capabilities.includes("add_observation"),
      };
    }),
  );
}
