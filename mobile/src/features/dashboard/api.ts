import { supabase } from "@/lib/supabase";

import type { DashboardSummary } from "./types";

export async function getDashboard(signal?: AbortSignal): Promise<DashboardSummary> {
  const baseUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, "");

  if (!baseUrl) {
    throw new Error("EXPO_PUBLIC_API_URL is missing.");
  }

  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session) {
    throw new Error("Please sign in to view your dashboard.");
  }

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const response = await fetch(
    `${baseUrl}/api/v1/dashboard?timeZone=${encodeURIComponent(timeZone)}`,
    {
      signal,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
    },
  );

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    console.log("Response is not okay", response);

    throw new Error("Unable to load your dashboard. Please try again.");
  }

  return (await response.json()) as DashboardSummary;
}
