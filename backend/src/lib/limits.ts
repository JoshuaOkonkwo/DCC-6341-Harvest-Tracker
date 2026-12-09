// Upper bounds on how much can be created. They're deliberately generous: they stop runaway growth
// and abuse, not normal use, and should be revisited once real usage is known. See "Limits" in
// docs/data-model.md.
export const LIMITS = {
  // Organizations a person owns, and organizations they're an active member of (owned included).
  ownedOrganizationsPerPerson: 20,
  organizationsPerPerson: 100,
  // Gardens per organization, and a person's own (personal) gardens.
  gardensPerOwner: 100,
  bedsPerGarden: 100,
  // Every planting a bed has had, finished ones included. A full 13 × 13 bed replanted each season
  // reaches this after about a dozen seasons.
  plantingsPerBed: 2000,
  // Each of a planting's observations and its harvests.
  recordsPerPlanting: 5000,
  classroomsPerOrganization: 200,
  activitiesPerClassroom: 500,
  // A harvest amount, a planting's quantity, or an expected yield.
  amount: 1_000_000,
} as const;

const fmt = (value: number) => value.toLocaleString("en-US");

export const LIMIT_MESSAGES = {
  ownedOrganizations: `You already own ${fmt(LIMITS.ownedOrganizationsPerPerson)} organizations, the most one person can own.`,
  newOwnerFull: `That member already owns ${fmt(LIMITS.ownedOrganizationsPerPerson)} organizations, the most one person can own.`,
  organizations: `You're already in ${fmt(LIMITS.organizationsPerPerson)} organizations, the most one person can be in. Leave one to join another.`,
  memberFull: `That person is already in ${fmt(LIMITS.organizationsPerPerson)} organizations, the most one person can be in.`,
  organizationGardens: `This organization already has ${fmt(LIMITS.gardensPerOwner)} gardens, the most it can have.`,
  personalGardens: `You already have ${fmt(LIMITS.gardensPerOwner)} personal gardens, the most one person can have.`,
  beds: `This garden already has ${fmt(LIMITS.bedsPerGarden)} beds, the most it can have.`,
  plantings: `This bed already has ${fmt(LIMITS.plantingsPerBed)} plantings, the most it can have, counting finished ones.`,
  observations: `This planting already has ${fmt(LIMITS.recordsPerPlanting)} observations, the most it can have.`,
  harvests: `This planting already has ${fmt(LIMITS.recordsPerPlanting)} harvests, the most it can have.`,
  classrooms: `This organization already has ${fmt(LIMITS.classroomsPerOrganization)} classes, the most it can have, counting archived ones.`,
  activities: `This class already has ${fmt(LIMITS.activitiesPerClassroom)} activities, the most it can have.`,
  amount: `Must be at most ${fmt(LIMITS.amount)}`,
} as const;
