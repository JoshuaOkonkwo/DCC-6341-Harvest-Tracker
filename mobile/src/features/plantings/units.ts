// The standard units for how much was planted, grouped as the form shows them. Anything else is a
// custom unit, typed in the unit picker. Units are plain text (see docs/data-model.md).
export const UNIT_GROUPS: { label: string; units: string[] }[] = [
  { label: "Count", units: ["seeds", "plants"] },
  { label: "Length", units: ["row ft", "row m"] },
  { label: "Weight", units: ["g", "kg", "oz", "lb"] },
];

function normalize(unit: string) {
  return unit.trim().toLocaleLowerCase();
}

// Whether two units are the same, ignoring capitals and surrounding spaces ("Flats" is "flats").
export function sameUnit(a: string, b: string) {
  return normalize(a) === normalize(b);
}

export function isStandardUnit(unit: string) {
  return UNIT_GROUPS.some((group) => group.units.some((standard) => sameUnit(standard, unit)));
}
