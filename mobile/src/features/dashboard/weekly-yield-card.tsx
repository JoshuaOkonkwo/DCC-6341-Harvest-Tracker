import { Ionicons } from "@react-native-vector-icons/ionicons";
import { StyleSheet, Text, View } from "react-native";

import { LinkCard } from "@/components/ui/link-card";
import { Palette } from "@/constants/palette";

import { formatHarvestQuantity } from "./format";
import type { DailyYield, YieldTotal } from "./types";

type Props = {
  totals: YieldTotal[];
  // Each day from Sunday to today, by weight in kg.
  days?: DailyYield[];
  // Opens Statistics on this week's harvests.
  onPress: () => void;
};

const BAR_HEIGHT = 40;

// This week's yield, Sunday to today, to the right of Latest harvest and made the same way: the amount with
// its unit on one line, other units under it, and a bar for each day by weight. Shown only to
// someone who has harvested before, so an empty week is worth saying.
export function WeeklyYieldCard({ totals, days = [], onPress }: Props) {
  const kg = totals.find((total) => total.unit === "kg");
  const lead = kg ?? totals[0];
  const others = totals.filter((total) => total !== lead);
  const heaviest = Math.max(0, ...days.map((day) => day.kg));
  // The whole week, Sunday to Saturday; days still to come have no bar yet.
  const week = Array.from({ length: 7 }, (_, index) => days[index]);
  const start = days[0]?.day;

  return (
    <LinkCard
      label={`This week's yield: ${
        totals.length
          ? totals.map((t) => `${formatHarvestQuantity(t.quantity)} ${t.unit}`).join(" and ")
          : "nothing yet"
      }. Open it in Statistics`}
      onPress={onPress}
      style={styles.card}
    >
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons name="bar-chart-outline" size={18} color={Palette.warningText} />
        </View>
        <Text accessibilityRole="header" style={styles.period}>
          Yield this week
        </Text>
      </View>
      {lead ? (
        <View style={styles.total}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            style={styles.quantity}
          >
            {formatHarvestQuantity(lead.quantity)} {lead.unit}
          </Text>
          {others.length ? (
            <Text style={styles.description}>
              and{" "}
              {others
                .map((other) => `${formatHarvestQuantity(other.quantity)} ${other.unit}`)
                .join(" and ")}
            </Text>
          ) : null}
        </View>
      ) : (
        <Text style={styles.empty}>Nothing harvested yet this week.</Text>
      )}
      {start ? (
        <View
          style={styles.bars}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {week.map((day, index) => (
            <View key={index} style={styles.column}>
              <View style={styles.track}>
                {day ? (
                  <View
                    testID={`day-bar-${index}`}
                    style={[
                      styles.bar,
                      {
                        height:
                          heaviest > 0 && day.kg > 0
                            ? Math.max(4, (day.kg / heaviest) * BAR_HEIGHT)
                            : 2,
                      },
                      day.kg === 0 && styles.emptyBar,
                    ]}
                  />
                ) : null}
              </View>
              <Text style={[styles.weekday, index === days.length - 1 && styles.today]}>
                {weekday(start, index)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </LinkCard>
  );
}

// The narrow name of the day `index` days after `start` (a Sunday, YYYY-MM-DD): "S", "M", ...
function weekday(start: string, index: number) {
  const day = new Date(`${start}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + index);
  return day.toLocaleDateString(undefined, { weekday: "narrow", timeZone: "UTC" });
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 140 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  icon: { backgroundColor: Palette.informationSurface, padding: 7, borderRadius: 10 },
  // In the card's brown, beside its icon.
  period: { flexShrink: 1, color: Palette.warningText, fontSize: 14, fontWeight: "700" },
  total: { gap: 3 },
  quantity: { color: Palette.forest, fontSize: 25, fontVariant: ["tabular-nums"] },
  description: { color: Palette.secondaryText, fontSize: 12 },
  empty: { color: Palette.secondaryText, fontSize: 13, lineHeight: 18 },
  bars: { flexDirection: "row", gap: 3, marginTop: 6 },
  column: { flex: 1, alignItems: "center", gap: 3 },
  track: { height: BAR_HEIGHT, width: "100%", justifyContent: "flex-end", alignItems: "center" },
  // Brown, like the card's icon, so the card has one accent.
  bar: { width: "70%", maxWidth: 16, borderRadius: 3, backgroundColor: Palette.warningText },
  emptyBar: { backgroundColor: Palette.supportingBorder },
  weekday: { color: Palette.secondaryText, fontSize: 10 },
  today: { color: Palette.forest, fontWeight: "700" },
});
