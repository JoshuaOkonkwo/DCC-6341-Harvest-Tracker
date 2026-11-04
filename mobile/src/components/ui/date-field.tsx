import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { Palette } from "@/constants/palette";
import { fromDateText, toDateText } from "@/lib/date-text";

import { Button } from "./button";
import { Sheet } from "./sheet";
import { TextField } from "./text-field";

type DateFieldProps = {
  label: string;
  // The typed text, "YYYY-MM-DD".
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  helper?: string;
  optional?: boolean;
};

// A date that can be typed or picked from a calendar. The text is what counts: picking a day just
// writes it into the field. The web has no native picker, so there it is typed only.
export function DateField({ label, value, onChangeText, error, helper, optional }: DateFieldProps) {
  const [pickingOnIos, setPickingOnIos] = useState(false);
  // The day shown in the iOS sheet while it is open. It is only written to the field on Done.
  const [draft, setDraft] = useState<Date>(new Date());
  const canPick = Platform.OS !== "web";

  function openPicker() {
    const start = fromDateText(value) ?? new Date();
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: start,
        mode: "date",
        onValueChange: (_event, picked) => onChangeText(toDateText(picked)),
      });
      return;
    }
    setDraft(start);
    setPickingOnIos(true);
  }

  return (
    <View style={styles.field}>
      <View style={styles.row}>
        <View style={styles.input}>
          <TextField
            label={label}
            optional={optional}
            helper={helper}
            error={error}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            value={value}
            onChangeText={onChangeText}
          />
        </View>
        {canPick ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Choose ${label.toLowerCase()} from a calendar`}
            hitSlop={4}
            onPress={openPicker}
            style={({ pressed }) => [styles.calendar, pressed && styles.pressed]}
          >
            <Ionicons name="calendar-outline" size={22} color={Palette.deepGreen} />
          </Pressable>
        ) : null}
      </View>

      {Platform.OS === "ios" ? (
        <Sheet visible={pickingOnIos} onClose={() => setPickingOnIos(false)}>
          <DateTimePicker
            testID="date-field-picker"
            value={draft}
            mode="date"
            display="inline"
            // The card is always white, so a phone in dark mode mustn't draw white days on it.
            themeVariant="light"
            accentColor={Palette.actionGreen}
            onValueChange={(_event, picked) => setDraft(picked)}
          />
          <Button
            label="Done"
            onPress={() => {
              onChangeText(toDateText(draft));
              setPickingOnIos(false);
            }}
          />
          <Button label="Cancel" variant="secondary" onPress={() => setPickingOnIos(false)} />
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  // The button lines up with the text box, below the label.
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  input: { flex: 1 },
  calendar: {
    marginTop: 22,
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { backgroundColor: Palette.paleGreen },
});
