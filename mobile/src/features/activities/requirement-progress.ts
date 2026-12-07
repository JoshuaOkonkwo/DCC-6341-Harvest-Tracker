import type { GrowthObservationSummary, Submission } from "./types";

type Progress = Submission["requirements"][number];
type Counted = Pick<GrowthObservationSummary, "measurements" | "photos">;

// Metrics and units are compared ignoring case and surrounding spaces, as the API does.
function same(a: string, b: string) {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

// Counts a version's requirements again for observations ticked but not saved yet, so the counts
// move as soon as the student ticks one. The rules are the API's (requirementProgress in
// backend/src/lib/submissionRequirements.ts): an observation requirement counts the observations, a
// measurement requirement counts measurements of its metric (in its unit, if it names one), and a
// photo requirement counts their photos and the version's evidence photos together. The API's own
// counts replace these once the choice is saved.
export function recountRequirements(
  requirements: Progress[],
  observations: Counted[],
  evidencePhotoCount: number,
): Progress[] {
  return requirements.map((requirement) => {
    let count: number;
    if (requirement.requirementType === "observation") {
      count = observations.length;
    } else if (requirement.requirementType === "photo") {
      count =
        observations.reduce((total, observation) => total + observation.photos.length, 0) +
        evidencePhotoCount;
    } else {
      const { metricName, expectedUnit } = requirement;
      count = observations
        .flatMap((observation) => observation.measurements)
        .filter(
          (measurement) =>
            metricName !== null &&
            same(measurement.metricName, metricName) &&
            (expectedUnit === null || same(measurement.unit, expectedUnit)),
        ).length;
    }
    return { ...requirement, count, met: count >= requirement.minimumCount };
  });
}
