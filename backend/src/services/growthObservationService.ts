import { httpError } from "../lib/httpError.js";
import { removePhotoFiles } from "../lib/photoStorage.js";
import { dayOf, isInFuture, startOfPlantingDay } from "../lib/plantingDay.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  findObservationWithGarden,
  insertObservation,
  listFilesOfObservation,
  listMeasurementsOf,
  listObservationsOfPlanting,
  removeObservation,
  replaceMeasurements,
  updateObservation,
  type NewMeasurement,
  type ObservationChanges,
} from "../repositories/growthObservationRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { insertPhoto, listPhotosOfObservations } from "../repositories/photoRepository.js";
import { removeStoredFiles } from "../repositories/storedFileRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";
import {
  PHOTO_ALREADY_ADDED,
  findAttachableFile,
  requireUploadedAsPromised,
  withViewUrls,
} from "./photoService.js";
import { requirePlantingCapability } from "./plantingService.js";
import { requireRoomForObservation } from "./limits.js";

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

// What a request to change an observation carries, after validation: only the fields sent. null
// clears the notes. measurements, when sent, replaces them all. Photos aren't changed here: each is
// deleted through DELETE /photos/:photoId, and none are added to an observation already recorded.
export type ObservationUpdate = {
  observedAt?: string;
  notes?: string | null;
  measurements?: NewMeasurement[];
};

const OBSERVATION_NOT_FOUND = "Observation not found.";
const NOTHING_RECORDED = "Invalid observation details: Add notes, a measurement, or a photo";

function requireObservedInRange(observedAt: Date, plantedAt: Date) {
  if (isInFuture(observedAt)) {
    throw httpError(400, "Invalid observation details: observedAt: Can't be in the future");
  }
  if (observedAt.getTime() < startOfPlantingDay(plantedAt)) {
    throw httpError(
      400,
      `Invalid observation details: observedAt: Can't be before the planting date (${dayOf(plantedAt)})`,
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
    await requireRoomForObservation(tx, plantingId);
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

// Finds an observation the person may change or delete. Someone who can't see its garden is told it
// doesn't exist. As for harvests and photos, anyone with edit_planting may fix any observation, and
// whoever recorded one may fix their own while they can still add observations. Anyone else who can
// see it gets a 403.
async function requireChangeableObservation(
  tx: Executor,
  request: { observationId: string; userId: string; denied: string },
) {
  const found = await findObservationWithGarden(tx, request.observationId);
  if (!found) throw httpError(404, OBSERVATION_NOT_FOUND);
  const { capabilities } = await requireGardenCapability(tx, {
    gardenId: found.gardenId,
    userId: request.userId,
    capability: "view",
    denied: "You do not have permission to see this observation.",
    notFound: OBSERVATION_NOT_FOUND,
  });
  const recordedIt =
    found.observation.recordedByUserId === request.userId &&
    capabilities.includes("add_observation");
  if (!capabilities.includes("edit_planting") && !recordedIt) {
    throw httpError(403, request.denied);
  }
  return found;
}

// Changes only the fields sent. A new time follows the same rules as when recording: not in the
// future, and not before the planting's day. An observation must still hold notes, a measurement,
// or a photo afterwards. The person who recorded it stays recordedByUserId, whoever makes the change.
export async function updateObservationDetails(
  userId: string,
  observationId: string,
  update: ObservationUpdate,
) {
  const { updated, details } = await inTransaction(async (tx) => {
    const found = await requireChangeableObservation(tx, {
      observationId,
      userId,
      denied: "You do not have permission to change this observation.",
    });
    const { observedAt, measurements, ...rest } = update;
    const changes: ObservationChanges = rest;
    if (observedAt !== undefined) {
      changes.observedAt = new Date(observedAt);
      requireObservedInRange(changes.observedAt, found.plantedAt);
    }
    const saved = await updateObservation(tx, observationId, changes);
    if (!saved) throw httpError(404, OBSERVATION_NOT_FOUND);
    if (measurements !== undefined) await replaceMeasurements(tx, observationId, measurements);
    const after = await detailsOf(tx, [observationId]);
    const empty =
      !saved.notes &&
      (after.measurements.get(observationId) ?? []).length === 0 &&
      after.photoRows.length === 0;
    if (empty) throw httpError(400, NOTHING_RECORDED);
    return { updated: saved, details: after };
  });
  const [withAll] = await withDetails([updated], details);
  return withAll;
}

// Deletes the observation, its measurements, its photos, and their files. Storage is outside the
// database, so its files go last: if Storage fails, the transaction undoes the rest and the delete
// can be retried.
export async function deleteObservation(userId: string, observationId: string) {
  return inTransaction(async (tx) => {
    await requireChangeableObservation(tx, {
      observationId,
      userId,
      denied: "You do not have permission to delete this observation.",
    });
    const files = await listFilesOfObservation(tx, observationId);
    if (!(await removeObservation(tx, observationId))) throw httpError(404, OBSERVATION_NOT_FOUND);
    await removeStoredFiles(
      tx,
      files.map((file) => file.id),
    );
    await removePhotoFiles(files.map((file) => file.storageObjectKey));
  });
}
