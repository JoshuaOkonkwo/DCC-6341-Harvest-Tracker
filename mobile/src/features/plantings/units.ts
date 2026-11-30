// The standard units for how much was planted, grouped as the unit picker lists them. Anything else
// is a custom unit, typed in the picker. Units are plain text (see docs/data-model.md).
export type UnitGroup = { label: string; units: string[] };

export const UNIT_GROUPS: UnitGroup[] = [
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

// Whether the unit is one of the groups' standard units. The groups are the planting units unless others are
// given, such as a harvest's.
export function isStandardUnit(unit: string, groups: UnitGroup[] = UNIT_GROUPS) {
  return groups.some((group) => group.units.some((standard) => sameUnit(standard, unit)));
}
