import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { Card } from "./card";

type FormSectionProps = {
  title: string;
  // One short line saying what the section is for.
  description?: string;
  children: ReactNode;
};

// One group of related fields on a long form: a section heading and a line of context, with the
// fields on an everyday card. Splitting a form this way keeps each part short enough to take in at
// a glance.
export function FormSection({ title, description, children }: FormSectionProps) {
  return (
    <Card>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      <View style={styles.fields}>{children}</View>
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 2 },
  title: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  description: { color: Palette.secondaryText, fontSize: 12, lineHeight: 17 },
  fields: { gap: 16 },
});
