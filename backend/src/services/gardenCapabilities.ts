// The capabilities that apply to a single garden (see docs/data-model.md). A Manager's role also
// holds organization capabilities such as manage_members, which say nothing about a garden.
export const GARDEN_CAPABILITIES = [
  "view",
  "edit_garden",
  "create_bed",
  "edit_bed",
  "create_planting",
  "edit_planting",
  "add_observation",
  "add_milestone",
  "add_harvest",
  "upload_photo",
] as const;

export function onlyGardenCapabilities(keys: string[]) {
  return keys.filter((key) => (GARDEN_CAPABILITIES as readonly string[]).includes(key));
}
