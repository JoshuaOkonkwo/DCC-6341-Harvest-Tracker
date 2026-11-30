import { dashboardPeriod } from "../lib/dashboardPeriod.js";
import {
  countActiveMembers,
  findActiveMemberships,
  findDailyYield,
  findDashboardGardens,
  findLatestActivity,
  findLatestHarvest,
  findRecentGardens,
  findWeeklyYield,
} from "../repositories/dashboardRepository.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { listOrganizationGardenRoles } from "../repositories/gardenRepository.js";
import { getCapabilityKeysByRole } from "../repositories/resourceRoleRepository.js";
import type {
  DailyYield,
  DashboardOrganization,
  DashboardSummary,
  RecentGarden,
} from "../types/dashboard.js";
import { capabilitiesOnGarden } from "./gardenAccess.js";

// How many recently active gardens Home lists.
const RECENT_GARDENS = 3;

export async function getDashboardSummary(
  userId: string,
  timeZone: string,
): Promise<DashboardSummary> {
  const period = dashboardPeriod(timeZone);
  return inTransaction(
    async (tx) => {
      const gardens = await findDashboardGardens(tx, userId);
      const memberships = await findActiveMemberships(tx, userId);
      const community = await findCommunity(tx, userId, memberships);
      // The harvest cards cover personal gardens only.
      const hasGardens = gardens.gardenCount > 0;
      return {
        ...gardens,
        latestHarvest: hasGardens ? await findLatestHarvest(tx, userId) : null,
        weeklyYield: hasGardens ? await findWeeklyYield(tx, userId, period) : [],
        dailyYield: everyDay(period, hasGardens ? await findDailyYield(tx, userId, period) : []),
        recentGardens: await findVisibleRecentGardens(tx, userId),
        organizationCount: memberships.length,
        community,
      };
    },
    {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    },
  );
}

// Each day from Sunday to today, with that day's kg, or 0 on a day without a harvest by weight.
function everyDay(period: { today: string; weekStart: string }, days: DailyYield[]) {
  const kgByDay = new Map(days.map((d) => [d.day, d.kg]));
  const all: DailyYield[] = [];
  for (
    const day = new Date(`${period.weekStart}T12:00:00Z`);
    day.toISOString().slice(0, 10) <= period.today;
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    const text = day.toISOString().slice(0, 10);
    all.push({ day: text, kg: kgByDay.get(text) ?? 0 });
  }
  return all;
}

// The gardens the caller most recently recorded in, keeping only those they can still see, such as
// not after leaving the organization. A few extra are read, since some may be left out.
async function findVisibleRecentGardens(tx: Executor, userId: string): Promise<RecentGarden[]> {
  const recent = await findRecentGardens(tx, userId, RECENT_GARDENS * 3);
  const visible: RecentGarden[] = [];
  for (const { ownerUserId, organizationId, isPublic, ...shown } of recent) {
    if (visible.length === RECENT_GARDENS) break;
    const target = { id: shown.id, ownerUserId, organizationId, isPublic };
    if ((await capabilitiesOnGarden(tx, target, userId)).includes("view")) visible.push(shown);
  }
  return visible;
}

// The organization the caller was most recently active in: the one holding the newest record they
// made, in a garden they can still see. Without any, the one they joined most recently. Its garden
// counts follow the authorization rule (docs/data-model.md): the organization's owner can work in
// every garden; anyone else by the capabilities of the role they act as on each.
async function findCommunity(
  tx: Executor,
  userId: string,
  memberships: Awaited<ReturnType<typeof findActiveMemberships>>,
): Promise<DashboardOrganization | null> {
  if (memberships.length === 0) return null;

  const gardenRoles = await listOrganizationGardenRoles(tx, userId);
  const roleIds = [...new Set(gardenRoles.flatMap((row) => (row.roleId ? [row.roleId] : [])))];
  const keysByRole = await getCapabilityKeysByRole(tx, roleIds);
  const access = gardenRoles.map((row) => {
    const keys = row.roleId ? (keysByRole.get(row.roleId) ?? []) : [];
    return {
      gardenId: row.gardenId,
      organizationId: row.organizationId,
      canView: row.isOrganizationOwner || keys.includes("view"),
      canWork: row.isOrganizationOwner || keys.includes("add_observation"),
    };
  });

  const visible = access.filter((garden) => garden.canView);
  const activity = await findLatestActivity(
    tx,
    userId,
    visible.map((garden) => garden.gardenId),
  );
  const chosen =
    memberships.find((membership) => membership.organizationId === activity?.organizationId) ??
    memberships[0]!;
  const ofChosen = visible.filter((garden) => garden.organizationId === chosen.organizationId);

  return {
    id: chosen.organizationId,
    name: chosen.name,
    roleName: chosen.roleName,
    isOwner: chosen.isOwner,
    memberCount: await countActiveMembers(tx, chosen.organizationId),
    workGardenCount: ofChosen.filter((garden) => garden.canWork).length,
    viewOnlyGardenCount: ofChosen.filter((garden) => !garden.canWork).length,
    lastActivity:
      activity && activity.organizationId === chosen.organizationId
        ? { kind: activity.kind, cropName: activity.cropName, at: activity.at }
        : null,
  };
}
