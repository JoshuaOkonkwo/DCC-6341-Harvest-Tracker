import { httpError } from "../lib/httpError.js";
import { inTransaction } from "../repositories/executor.js";
import {
  findObservationWithGarden,
  insertObservation,
  listMeasurementsOf,
  listObservationsOfPlanting,
  type NewMeasurement,
} from "../repositories/growthObservationRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { requireGardenCapability } from "./gardenAccess.js";
import { requirePlantingCapability } from "./plantingService.js";

export type ObservationPage = { limit: number; after?: PageCursor };

// What a request to record an observation carries, after validation. observedAt is an ISO date-time.
export type ObservationInput = {
  observedAt: string;
  notes?: string | null;
  measurements: NewMeasurement[];
};

const OBSERVATION_NOT_FOUND = "Observation not found.";

// How far ahead of the server's clock an observation may be, for a phone whose clock runs fast.
const CLOCK_SKEW_MS = 5 * 60 * 1000;

// The earliest time zone is 14 hours ahead of UTC.
const EARLIEST_OFFSET_MS = 14 * 60 * 60 * 1000;

// A planting's date is a calendar day (the app stores it at noon UTC), so an observation made that
// morning can come before plantedAt. The earliest moment that is still the planting day somewhere is
// midnight at the start of that UTC day in the earliest time zone.
function startOfPlantingDay(plantedAt: Date) {
  const midnightUtc = Date.UTC(
    plantedAt.getUTCFullYear(),
    plantedAt.getUTCMonth(),
    plantedAt.getUTCDate(),
  );
  return midnightUtc - EARLIEST_OFFSET_MS;
}

function requireObservedInRange(observedAt: Date, plantedAt: Date) {
  if (observedAt.getTime() > Date.now() + CLOCK_SKEW_MS) {
    throw httpError(400, "Invalid observation details: observedAt: Can't be in the future");
  }
  if (observedAt.getTime() < startOfPlantingDay(plantedAt)) {
    const plantedOn = plantedAt.toISOString().slice(0, 10);
    throw httpError(
      400,
      `Invalid observation details: observedAt: Can't be before the planting date (${plantedOn})`,
    );
  }
}

// The person who records it is saved with it. Access is checked before the date, so someone who
// can't see the planting learns nothing about it from the error.
export async function createObservation(
  userId: string,
  plantingId: string,
  input: ObservationInput,
) {
  return inTransaction(async (tx) => {
    const { planting } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "add_observation",
      denied: "You do not have permission to add observations to this planting.",
    });
    const observedAt = new Date(input.observedAt);
    requireObservedInRange(observedAt, planting.plantedAt);
    return insertObservation(tx, {
      plantingId,
      observedAt,
      notes: input.notes,
      recordedByUserId: userId,
      measurements: input.measurements,
    });
  });
}

export async function listObservations(userId: string, plantingId: string, page: ObservationPage) {
  return inTransaction(async (tx) => {
    await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this planting.",
    });
    const { items, next } = await listObservationsOfPlanting(tx, plantingId, page);
    const measurements = await listMeasurementsOf(
      tx,
      items.map((item) => item.id),
    );
    return {
      items: items.map((item) => ({ ...item, measurements: measurements.get(item.id) ?? [] })),
      next,
    };
  });
}

// Someone who can't see the observation's garden is told it doesn't exist.
export async function getObservation(userId: string, observationId: string) {
  return inTransaction(async (tx) => {
    const found = await findObservationWithGarden(tx, observationId);
    if (!found) throw httpError(404, OBSERVATION_NOT_FOUND);
    await requireGardenCapability(tx, {
      gardenId: found.gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this observation.",
      notFound: OBSERVATION_NOT_FOUND,
    });
    const measurements = await listMeasurementsOf(tx, [observationId]);
    return { ...found.observation, measurements: measurements.get(observationId) ?? [] };
  });
}
