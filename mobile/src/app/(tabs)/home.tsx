import { router } from "expo-router";

import DashboardScreen from "@/features/dashboard/dashboard-screen";

export default function HomeScreen() {
  return (
    <DashboardScreen
      onCreateGarden={() => router.push("/gardens/new")}
      onOpenGarden={(gardenId) => router.push(`/gardens/${gardenId}`)}
      onOpenCommunity={(communityId) => router.push(`/organizations/${communityId}`)}
      onOpenOrganizations={() => router.push("/organizations")}
      onOpenInsights={() => router.push("/statistics")}
      onOpenPlanting={(plantingId) => router.push(`/plantings/${plantingId}`)}
      // `at` makes each tap a new request, so Statistics shows the week again after a change.
      onOpenYield={({ from, to }) =>
        router.push({ pathname: "/statistics", params: { from, to, at: String(Date.now()) } })
      }
    />
  );
}
