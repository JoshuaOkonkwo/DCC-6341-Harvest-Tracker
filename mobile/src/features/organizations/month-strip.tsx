import { Fragment } from "react";
import { StyleSheet, Text, View } from "react-native";

import { SectionHeader } from "@/components/ui/section-header";
import { Palette } from "@/constants/palette";

import type { OrganizationMonth } from "./api";

// "This month": how many harvests, observations, and new plantings the organization's gardens have,
// side by side on one card. Left out while nothing has been recorded, so a new organization's page
// doesn't open on a row of zeros.
export function MonthStrip({ month }: { month: OrganizationMonth }) {
  const figures = [
    { count: month.harvests, one: "harvest", many: "harvests" },
    { count: month.observations, one: "observation", many: "observations" },
    { count: month.plantings, one: "planting started", many: "plantings started" },
  ].map(({ count, one, many }) => ({ count, label: count === 1 ? one : many }));
  if (figures.every((figure) => figure.count === 0)) return null;

  return (
    <View style={styles.section}>
      <SectionHeader title="This month" />
      <View
        accessible
        accessibilityLabel={`This month: ${figures.map((f) => `${f.count} ${f.label}`).join(", ")}`}
        style={styles.card}
      >
        {figures.map((figure, index) => (
          <Fragment key={figure.label}>
            {index > 0 ? <View style={styles.divider} /> : null}
            <View style={styles.figure}>
              <Text style={styles.count}>{figure.count.toLocaleString()}</Text>
              <Text style={styles.label}>{figure.label}</Text>
            </View>
          </Fragment>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  card: {
    flexDirection: "row",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
    paddingVertical: 14,
  },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: Palette.border },
  figure: { flex: 1, alignItems: "center", gap: 2, paddingHorizontal: 6 },
  count: { color: Palette.forest, fontSize: 20, fontWeight: "700" },
  label: { color: Palette.secondaryText, fontSize: 12, textAlign: "center" },
});
