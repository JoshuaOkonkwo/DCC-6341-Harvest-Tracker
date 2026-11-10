import { httpError } from "../lib/httpError.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  findObservationWithGarden,
  insertObservation,
  listMeasurementsOf,
  listObservationsOfPlanting,
  type NewMeasurement,
} from "../repositories/growthObservationRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { insertPhoto, listPhotosOfObservations } from "../repositories/photoRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";
import {
  PHOTO_ALREADY_ADDED,
  findAttachableFile,
  requireUploadedAsPromised,
  withViewUrls,
} from "./photoService.js";
import { requirePlantingCapability } from "./plantingService.js";

export type ObservationPage = { limit: number; after?: PageCursor };

// A photo to attach: a file already uploaded through the planting's photo uploads.
export type ObservationPhotoInput = { storedFileId: string; caption?: string };

// What a request to record an observation carries, after validation. observedAt is an ISO date-time.
export type ObservationInput = {
  observedAt: string;
  notes?: string | null;
  measurements: NewMeasurement[];
  photos: ObservationPhotoInput[];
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

// The measurements and photos of these observations, each photo with a new link to view it.
async function detailsOf(tx: Executor, observationIds: string[]) {
  const measurements = await listMeasurementsOf(tx, observationIds);
  const photoRows = await listPhotosOfObservations(tx, observationIds);
  return { measurements, photoRows };
}

async function withDetails<T extends { id: string }>(
  observations: T[],
  { measurements, photoRows }: Awaited<ReturnType<typeof detailsOf>>,
) {
  const photos = await withViewUrls(photoRows);
  return observations.map((observation) => ({
    ...observation,
    measurements: measurements.get(observation.id) ?? [],
    photos: photos
      .filter((item) => item.growthObservationId === observation.id)
      .map(({ growthObservationId: _observation, ...item }) => item),
  }));
}

// The person who records it is saved with it. Access is checked first, so someone who can't see the
// planting learns nothing about it from the other errors. Photos must already be uploaded through
// the planting's photo uploads; Storage is checked between the two transactions, since it is outside
// the database. The observation, its measurements and its photos are saved together or not at all.
export async function createObservation(
  userId: string,
  plantingId: string,
  input: ObservationInput,
) {
  const observedAt = new Date(input.observedAt);
  const files = await inTransaction(async (tx) => {
    const { planting, capabilities } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "add_observation",
      denied: "You do not have permission to add observations to this planting.",
    });
    if (input.photos.length > 0 && !capabilities.includes("upload_photo")) {
      throw httpError(403, "You do not have permission to add photos to this planting.");
    }
    requireObservedInRange(observedAt, planting.plantedAt);
    const found = [];
    for (const { storedFileId } of input.photos) {
      found.push(await findAttachableFile(tx, { userId, plantingId, storedFileId }));
    }
    return found;
  });

  for (const file of files) await requireUploadedAsPromised(file);

  const { created, details } = await inTransaction(async (tx) => {
    const observation = await insertObservation(tx, {
      plantingId,
      observedAt,
      notes: input.notes,
      recordedByUserId: userId,
      measurements: input.measurements,
    });
    for (const { storedFileId, caption } of input.photos) {
      const attached = await insertPhoto(tx, {
        storedFileId,
        growthObservationId: observation.id,
        caption,
      });
      if (!attached) throw httpError(409, PHOTO_ALREADY_ADDED);
    }
    const { measurements: _saved, ...rest } = observation;
    return { created: rest, details: await detailsOf(tx, [observation.id]) };
  });
  const [withAll] = await withDetails([created], details);
  return withAll;
}

export async function listObservations(userId: string, plantingId: string, page: ObservationPage) {
  const { items, next, details } = await inTransaction(async (tx) => {
    await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this planting.",
    });
    const found = await listObservationsOfPlanting(tx, plantingId, page);
    const ids = found.items.map((item) => item.id);
    return { ...found, details: await detailsOf(tx, ids) };
  });
  return { items: await withDetails(items, details), next };
}

// Someone who can't see the observation's garden is told it doesn't exist.
export async function getObservation(userId: string, observationId: string) {
  const { observation, details } = await inTransaction(async (tx) => {
    const found = await findObservationWithGarden(tx, observationId);
    if (!found) throw httpError(404, OBSERVATION_NOT_FOUND);
    await requireGardenCapability(tx, {
      gardenId: found.gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this observation.",
      notFound: OBSERVATION_NOT_FOUND,
    });
    return { observation: found.observation, details: await detailsOf(tx, [observationId]) };
  });
  const [withAll] = await withDetails([observation], details);
  return withAll;
}
