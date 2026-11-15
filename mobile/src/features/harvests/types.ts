// One harvesting event for a planting (see "Harvests" in docs/api.md). The yield is text because the
// server keeps it exact.
export type HarvestPhoto = {
  id: string;
  caption: string | null;
  createdAt: string;
  mediaType: string;
  uploadedByUserId: string;
  // A link that expires. null if Storage can't find the file.
  url: string | null;
};

export type Harvest = {
  id: string;
  plantingId: string;
  // A calendar day, stored at noon UTC.
  harvestedAt: string;
  yieldQuantity: string;
  yieldUnit: string;
  destination: string | null;
  notes: string | null;
  recordedByUserId: string;
  createdAt: string;
  updatedAt: string;
  // Oldest first.
  photos: HarvestPhoto[];
};
