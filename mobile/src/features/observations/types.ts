// One time-stamped look at a planting (see "Growth observations" in docs/api.md). Values are text
// because the server keeps them exact.
export type ObservationMeasurement = {
  id: string;
  metricName: string;
  value: string;
  unit: string;
};

export type ObservationPhoto = {
  id: string;
  caption: string | null;
  createdAt: string;
  mediaType: string;
  uploadedByUserId: string;
  // A link that expires. null if Storage can't find the file.
  url: string | null;
};

export type GrowthObservation = {
  id: string;
  plantingId: string;
  observedAt: string;
  notes: string | null;
  recordedByUserId: string;
  createdAt: string;
  updatedAt: string;
  // In metric name order.
  measurements: ObservationMeasurement[];
  // Oldest first.
  photos: ObservationPhoto[];
};
