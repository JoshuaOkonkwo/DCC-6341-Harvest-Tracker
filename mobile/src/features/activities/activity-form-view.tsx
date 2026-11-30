import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DateField } from "@/components/ui/date-field";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import {
  emptyActivity,
  emptyRequirement,
  MAX_INSTRUCTIONS_LENGTH,
  MAX_METRIC_LENGTH,
  MAX_REQUIREMENT_INSTRUCTIONS_LENGTH,
  MAX_REQUIREMENTS,
  MAX_TITLE_LENGTH,
  MAX_UNIT_LENGTH,
  REQUIREMENT_TYPES,
  requirementLabel,
  validateActivity,
  type ActivityErrors,
  type ActivityFields,
  type ActivityValues,
  type RequirementFields,
  type SaveIntent,
} from "./activity-form";
import { LinkField } from "./link-field";
import type { RequirementType } from "./types";

type SubmitButton = { intent: SaveIntent; label: string; variant?: "primary" | "secondary" };

type ActivityFormViewProps = {
  classroomId: string;
  initial?: ActivityFields;
  // The due date the activity already has, which may have passed and is kept if left alone.
  dueAtBefore?: string;
  // Once a student has started, requirements and the garden can't change, so they're only shown.
  evidenceLocked?: boolean;
  // A new activity can be saved as a draft or published; an existing one is saved.
  buttons: SubmitButton[];
  // Gets the checked values and which button was pressed. If it rejects, the reason is shown and
  // what was entered stays.
  onSubmit: (values: ActivityValues, intent: SaveIntent) => Promise<unknown>;
  onCancel?: () => void;
};

// The form for an activity: what to do, when it's due, what it's about, and what evidence students
// must submit. It checks everything before asking the server, and keeps what was entered after any
// error.
export function ActivityFormView({
  classroomId,
  initial,
  dueAtBefore,
  evidenceLocked,
  buttons,
  onSubmit,
  onCancel,
}: ActivityFormViewProps) {
  const [fields, setFields] = useState<ActivityFields>(() => initial ?? emptyActivity());
  const [errors, setErrors] = useState<ActivityErrors>({});
  const [pressed, setPressed] = useState<SaveIntent>();
  const nextKey = useRef(fields.requirements.length);
  const submitting = useAction();

  const set = (change: Partial<ActivityFields>) =>
    setFields((current) => ({ ...current, ...change }));

  function addRequirement(type: RequirementType) {
    nextKey.current += 1;
    const row = emptyRequirement(`n${nextKey.current}`, type);
    setFields((current) => ({ ...current, requirements: [...current.requirements, row] }));
  }

  function changeRequirement(key: string, change: Partial<RequirementFields>) {
    setFields((current) => ({
      ...current,
      requirements: current.requirements.map((row) =>
        row.key === key ? { ...row, ...change } : row,
      ),
    }));
  }

  function removeRequirement(key: string) {
    setFields((current) => ({
      ...current,
      requirements: current.requirements.filter((row) => row.key !== key),
    }));
  }

  async function submit(intent: SaveIntent) {
    const checked = validateActivity(fields, { intent, dueAtBefore });
    if ("errors" in checked) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    setPressed(intent);
    await submitting.run(() => onSubmit(checked.values, intent));
  }

  return (
    <View style={styles.form}>
      <TextField
        label="Title"
        placeholder="e.g. Measure the tomatoes"
        maxLength={MAX_TITLE_LENGTH}
        value={fields.title}
        onChangeText={(title) => set({ title })}
        error={errors.title}
      />
      <TextField
        label="Instructions"
        multiline
        placeholder="What should students do?"
        maxLength={MAX_INSTRUCTIONS_LENGTH}
        value={fields.instructions}
        onChangeText={(instructions) => set({ instructions })}
        error={errors.instructions}
      />
      <DateField
        label="Due date"
        value={fields.dueOn}
        onChangeText={(dueOn) => set({ dueOn })}
        error={errors.dueOn}
      />
      <DateField
        label="Due time"
        mode="time"
        value={fields.dueTime}
        onChangeText={(dueTime) => set({ dueTime })}
        error={errors.dueTime}
      />

      {evidenceLocked ? (
        <LockedEvidence fields={fields} />
      ) : (
        <>
          <LinkField
            classroomId={classroomId}
            value={fields.link}
            onChange={(link) => set({ link })}
          />
          <View style={styles.section}>
            <Text style={styles.label}>Requirements</Text>
            <Text style={styles.helper}>
              The evidence each student must submit. Students record it on a planting.
            </Text>
            {fields.requirements.map((row, index) => (
              <RequirementRow
                key={row.key}
                index={index}
                row={row}
                errors={errors.requirements?.[row.key] ?? {}}
                disabled={submitting.busy}
                onChange={(change) => changeRequirement(row.key, change)}
                onRemove={() => removeRequirement(row.key)}
              />
            ))}
            {fields.requirements.length < MAX_REQUIREMENTS ? (
              <View style={styles.chips}>
                {REQUIREMENT_TYPES.map((type) => (
                  <Chip
                    key={type.value}
                    label={`+ ${type.label}`}
                    accessibilityLabel={`Add a ${type.label.toLocaleLowerCase()} requirement`}
                    onPress={() => addRequirement(type.value)}
                  />
                ))}
              </View>
            ) : null}
            {errors.requirementList ? <ErrorNote message={errors.requirementList} /> : null}
          </View>
        </>
      )}

      {submitting.error ? <ErrorNote message={submitting.error} /> : null}
      {buttons.map((button) => (
        <Button
          key={button.intent}
          label={button.label}
          variant={button.variant}
          loading={submitting.busy && pressed === button.intent}
          disabled={submitting.busy && pressed !== button.intent}
          onPress={() => submit(button.intent)}
        />
      ))}
      {onCancel ? (
        <Button label="Cancel" variant="secondary" disabled={submitting.busy} onPress={onCancel} />
      ) : null}
    </View>
  );
}

function RequirementRow({
  index,
  row,
  errors,
  disabled,
  onChange,
  onRemove,
}: {
  index: number;
  row: RequirementFields;
  errors: Partial<Record<keyof RequirementFields, string>>;
  disabled: boolean;
  onChange: (change: Partial<RequirementFields>) => void;
  onRemove: () => void;
}) {
  const type = REQUIREMENT_TYPES.find((option) => option.value === row.requirementType);
  return (
    <View accessibilityLabel={`Requirement ${index + 1}`} style={styles.row}>
      <Text style={styles.rowTitle}>{type?.label}</Text>
      <Text style={styles.helper}>{type?.description}</Text>
      {row.requirementType === "measurement" ? (
        <View style={styles.pair}>
          <View style={styles.wide}>
            <TextField
              label="What to measure"
              placeholder="e.g. height"
              maxLength={MAX_METRIC_LENGTH}
              value={row.metricName}
              onChangeText={(metricName) => onChange({ metricName })}
              error={errors.metricName}
            />
          </View>
          <View style={styles.narrow}>
            <TextField
              label="Unit"
              optional
              placeholder="e.g. cm"
              autoCapitalize="none"
              maxLength={MAX_UNIT_LENGTH}
              value={row.expectedUnit}
              onChangeText={(expectedUnit) => onChange({ expectedUnit })}
              error={errors.expectedUnit}
            />
          </View>
        </View>
      ) : null}
      <TextField
        label="At least"
        keyboardType="number-pad"
        maxLength={2}
        value={row.minimumCount}
        onChangeText={(minimumCount) => onChange({ minimumCount })}
        error={errors.minimumCount}
      />
      <TextField
        label="Note for students"
        optional
        placeholder="e.g. One photo from above"
        maxLength={MAX_REQUIREMENT_INSTRUCTIONS_LENGTH}
        value={row.instructions}
        onChangeText={(instructions) => onChange({ instructions })}
        error={errors.instructions}
      />
      <Button
        label="Remove"
        accessibilityLabel={`Remove requirement ${index + 1}`}
        variant="secondary"
        disabled={disabled}
        onPress={onRemove}
      />
    </View>
  );
}

// Requirements and the garden, shown but not editable, once students have started.
function LockedEvidence({ fields }: { fields: ActivityFields }) {
  return (
    <View style={styles.section}>
      <Text style={styles.label}>Requirements and garden</Text>
      <Text style={styles.helper}>
        Students have started this activity, so its requirements and garden can&apos;t change.
      </Text>
      {fields.requirements.map((row) => (
        <Text key={row.key} style={styles.locked}>
          {`• ${requirementLabel({
            requirementType: row.requirementType,
            metricName: row.metricName || null,
            expectedUnit: row.expectedUnit || null,
            minimumCount: Number(row.minimumCount),
          })}`}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  section: { gap: 10 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  helper: { color: Palette.secondaryText, fontSize: 12, lineHeight: 17 },
  row: {
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  rowTitle: { color: Palette.forest, fontSize: 14, fontWeight: "700" },
  pair: { flexDirection: "row", gap: 8 },
  wide: { flex: 3 },
  narrow: { flex: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  locked: { color: Palette.forest, fontSize: 14 },
});
