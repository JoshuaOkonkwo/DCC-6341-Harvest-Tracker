import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";

import { Button } from "@/components/ui/button";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { useResource } from "@/hooks/use-resource";

import { getGardenBedByQrIdentifier } from "./api";
import { bedLookupProblem } from "./bed-lookup-problem";

// Opens the bed a label's link names. The link only names the bed: opening it still needs permission
// to see it, which the API checks.
export function OpenBedLinkScreen({ qrIdentifier }: { qrIdentifier: string }) {
  const router = useRouter();
  const load = useCallback(() => getGardenBedByQrIdentifier(qrIdentifier), [qrIdentifier]);
  const { data: bed, error, reload } = useResource(load);

  useEffect(() => {
    if (!bed) return;
    if (router.canGoBack()) {
      router.replace(`/garden-beds/${bed.id}`);
      return;
    }
    // The link started the app, so there's nothing behind this screen. Put Gardens there, so the bed
    // has a way back.
    router.replace("/gardens");
    router.push(`/garden-beds/${bed.id}`);
  }, [bed, router]);

  return (
    <Screen>
      {error ? (
        <>
          <LoadFailed message={bedLookupProblem(error)} onRetry={reload} />
          <Button
            label="Go to Gardens"
            variant="secondary"
            onPress={() => router.replace("/gardens")}
          />
        </>
      ) : (
        <LoadingNote label="Opening the bed…" />
      )}
    </Screen>
  );
}
