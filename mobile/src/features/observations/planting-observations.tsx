import { Image } from "expo-image";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listObservations } from "./api";
import { formatObservedAt, measurementLabel } from "./format";

// A planting's observations, most recently observed first, each with its measurements, notes, and
// photos. Photo links expire, and a new observation is added on another screen, so the list reloads
// whenever the screen comes back into focus.
export function PlantingObservations({ plantingId }: { plantingId: string }) {
  const loadPage = useCallback(
    (cursor?: string) => listObservations(plantingId, { cursor }),
    [plantingId],
  );
  const observations = usePagedResource(loadPage);
  useRefreshOnFocus(observations.reload);
  useRefreshOnPull(observations);

  if (observations.error && !observations.items) {
    return <LoadFailed message={observations.error.message} onRetry={observations.reload} />;
  }
  if (!observations.items) return <LoadingNote label="Loading observations…" />;

  return (
    <>
      {observations.error ? (
        <LoadFailed message={observations.error.message} onRetry={observations.reload} />
      ) : null}
      {observations.items.length === 0 ? (
        <Text style={styles.empty}>No observations yet.</Text>
      ) : null}
      {observations.items.map((observation) => (
        <Card key={observation.id}>
          <Text accessibilityRole="header" style={styles.when}>
            {formatObservedAt(observation.observedAt)}
          </Text>
          {observation.measurements.length > 0 ? (
            <View style={styles.measurements}>
              {observation.measurements.map((measurement) => (
                <Text key={measurement.id} style={styles.measurement}>
                  {measurementLabel(measurement)}
                </Text>
              ))}
            </View>
          ) : null}
          {observation.notes ? <Text style={styles.notes}>{observation.notes}</Text> : null}
          {observation.photos.length > 0 ? (
            <View style={styles.photos}>
              {observation.photos.map((photo, index) =>
                photo.url ? (
                  <Image
                    key={photo.id}
                    source={{ uri: photo.url }}
                    style={styles.photo}
                    contentFit="cover"
                    accessibilityLabel={photo.caption ?? `Observation photo ${index + 1}`}
                  />
                ) : (
                  <View key={photo.id} style={[styles.photo, styles.missing]}>
                    <Text style={styles.missingText}>Not available</Text>
                  </View>
                ),
              )}
            </View>
          ) : null}
        </Card>
      ))}
      {observations.moreError ? <ErrorNote message={observations.moreError} /> : null}
      {observations.hasMore ? (
        <Button
          label="Show more observations"
          variant="secondary"
          loading={observations.loadingMore}
          onPress={observations.showMore}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  when: { color: Palette.forest, fontSize: 15, fontWeight: "600" },
  measurements: { gap: 2 },
  measurement: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  notes: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: { width: 96, height: 96, borderRadius: 12 },
  missing: { backgroundColor: Palette.paleGreen, alignItems: "center", justifyContent: "center" },
  missingText: { color: Palette.secondaryText, fontSize: 11, textAlign: "center" },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
