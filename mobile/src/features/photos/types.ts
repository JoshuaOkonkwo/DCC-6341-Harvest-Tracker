// What the shared photo pieces need from a saved photo: planting, observation, and harvest photos
// all have these.
export type ViewablePhoto = {
  id: string;
  // A link that expires. null if Storage can't find the file.
  url: string | null;
  caption: string | null;
  uploadedByUserId: string;
};

// What a screen reader calls a photo with no caption, by its place: "Harvest photo 2".
export type PhotoLabel = (index: number) => string;

// Lets those allowed delete a photo from the full-size view. onDelete resolves once it's gone, after
// which the screen drops it from what it shows; if it rejects, the reason is shown there.
export type PhotoDeleting<T extends ViewablePhoto = ViewablePhoto> = {
  canDelete: (photo: T) => boolean;
  onDelete: (photo: T) => Promise<unknown>;
};
