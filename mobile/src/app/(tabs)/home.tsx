import { router } from "expo-router";

import DashboardScreen from "@/features/dashboard/dashboard-screen";

export default function HomeScreen() {
  return (
    <DashboardScreen
      onCreateGarden={() => router.push("/gardens/new")}
      onOpenGarden={(gardenId) =>
        router.push({
          pathname: "/gardens",
          params: { id: gardenId },
        })
      }
      onOpenCommunity={(communityId) =>
        router.push({
          pathname: "/organizations",
          params: { id: communityId },
        })
      }
      onOpenProfile={() => router.push("/profile")}
      onOpenInsights={() => router.push("/statistics")}
    />
  );
}
