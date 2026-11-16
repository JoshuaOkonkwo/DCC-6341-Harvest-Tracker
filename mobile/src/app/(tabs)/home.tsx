import { router } from "expo-router";

import DashboardScreen from "@/features/dashboard/dashboard-screen";

export default function HomeScreen() {
  return (
    <DashboardScreen
      onCreateGarden={() => router.push("/gardens/new")}
      onOpenGarden={(gardenId) => router.push(`/gardens/${gardenId}`)}
      onOpenCommunity={(communityId) => router.push(`/organizations/${communityId}`)}
      onOpenProfile={() => router.push("/profile")}
      onOpenInsights={() => router.push("/statistics")}
    />
  );
}
