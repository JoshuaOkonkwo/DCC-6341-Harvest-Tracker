import { useState } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";

import { Palette } from "@/constants/palette";

type ExpandableTextProps = {
  text: string;
  // How many lines show until More is pressed.
  lines?: number;
  style?: StyleProp<TextStyle>;
  // The More and Less link's colour: action green unless given, such as white on a coloured header.
  toggleColor?: string;
};

// About this many characters fill one line of a phone-width card. Text is measured this way,
// rather than by its laid-out lines, because Android and iOS report truncated lines differently.
const CHARACTERS_PER_LINE = 45;

// Long text, such as a record's notes, cut to a few lines with More to show the rest and Less to
// fold it again. Short text shows whole, with neither.
export function ExpandableText({
  text,
  lines = 3,
  style,
  toggleColor = Palette.actionGreen,
}: ExpandableTextProps) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > CHARACTERS_PER_LINE * lines || text.split("\n").length > lines;

  return (
    <View style={styles.wrap}>
      <Text style={style} numberOfLines={long && !expanded ? lines : undefined}>
        {text}
      </Text>
      {long ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? "Show less" : "Show more"}
          hitSlop={8}
          onPress={() => setExpanded(!expanded)}
        >
          <Text style={[styles.toggle, { color: toggleColor }]}>{expanded ? "Less" : "More"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2, alignItems: "flex-start" },
  toggle: { fontSize: 14, fontWeight: "600", lineHeight: 21 },
});
