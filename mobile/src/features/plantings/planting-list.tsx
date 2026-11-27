import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { LinkCard } from "@/components/ui/link-card";
import { Pill } from "@/components/ui/pill";
import { Palette } from "@/constants/palette";

import { cellName, formatPlantedOn, plantingTitle, quantityLabel } from "./format";
import type { Planting } from "./types";

// A bed's plantings as a list, newest first, finished ones included. Each opens its planting.
export function PlantingList({ plantings }: { plantings: Planting[] }) {
  const router = useRouter();

  if (plantings.length === 0) return <Text style={styles.empty}>No plantings yet.</Text>;

  return (
    <>
      {plantings.map((planting) => (
        <LinkCard
          key={planting.id}
          label={`Open ${plantingTitle(planting)}`}
          onPress={() => router.push(`/plantings/${planting.id}`)}
        >
          <View style={styles.heading}>
            <Text style={styles.name}>{plantingTitle(planting)}</Text>
            {planting.status === "completed" ? <Pill label="Finished" tone="quiet" /> : null}
            <CellTag row={planting.gridRow} column={planting.gridColumn} />
          </View>
          <Text style={styles.details}>
            {`${quantityLabel(planting)} · planted ${formatPlantedOn(planting.plantedAt)}`}
          </Text>
        </LinkCard>
      ))}
    </>
  );
}

// The planting's spot in the bed's grid, such as "B3", as a small muted tag at the end of the
// heading. It matches the letters and numbers along the grid's edges.
function CellTag({ row, column }: { row: number; column: number }) {
  const name = cellName(row, column);
  return (
    <View style={styles.cellTag} accessible accessibilityLabel={`Spot ${name}`}>
      <Text style={styles.cellTagText}>{name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  cellTag: {
    marginLeft: "auto",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.paleGreen,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  cellTagText: {
    color: Palette.secondaryText,
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  details: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
