// How far a submission version goes toward its activity's requirements. See docs/data-model.md,
// Activity Requirement: an observation requirement counts the included observations, a measurement
// requirement counts measurements of its metric (in its unit, if it names one) across them, and a
// photo requirement counts their photos and the version's evidence photos together.

export type RequirementRule = {
  id: string;
  requirementType: "observation" | "measurement" | "photo";
  metricName: string | null;
  expectedUnit: string | null;
  minimumCount: number;
};

export type IncludedObservation = {
  measurements: { metricName: string; unit: string }[];
  photoCount: number;
};

export type RequirementProgress = RequirementRule & { count: number; met: boolean };

// Metrics and units are compared ignoring case and surrounding spaces, as requirements and
// measurements both trim them.
function same(a: string, b: string) {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

export function requirementProgress(
  requirements: RequirementRule[],
  observations: IncludedObservation[],
  evidencePhotoCount: number,
): RequirementProgress[] {
  return requirements.map((requirement) => {
    let count: number;
    if (requirement.requirementType === "observation") {
      count = observations.length;
    } else if (requirement.requirementType === "photo") {
      count =
        observations.reduce((total, observation) => total + observation.photoCount, 0) +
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

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

// What is still missing for one requirement, such as "2 more height measurements in cm".
export function shortfallLabel(progress: RequirementProgress) {
  const missing = progress.minimumCount - progress.count;
  if (progress.requirementType === "observation") {
    return `${plural(missing, "more observation", "more observations")}`;
  }
  if (progress.requirementType === "photo") {
    return `${plural(missing, "more photo", "more photos")}`;
  }
  const unit = progress.expectedUnit ? ` in ${progress.expectedUnit}` : "";
  return `${plural(
    missing,
    `more ${progress.metricName} measurement`,
    `more ${progress.metricName} measurements`,
  )}${unit}`;
}

// Why a version can't be handed in yet, or undefined when every requirement is met.
export function unmetMessage(progress: RequirementProgress[]) {
  const unmet = progress.filter((item) => !item.met);
  if (unmet.length === 0) return undefined;
  return `This work doesn't meet the activity's requirements yet. Still needed: ${unmet
    .map(shortfallLabel)
    .join(", ")}.`;
}
