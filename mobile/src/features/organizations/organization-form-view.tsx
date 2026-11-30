import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { ErrorNote } from "@/components/ui/error-note";
import { FormSection } from "@/components/ui/form-section";
import { OptionPicker } from "@/components/ui/option-picker";
import { Pill } from "@/components/ui/pill";
import { SuccessNote } from "@/components/ui/success-note";
import { TextField, type TextFieldInput } from "@/components/ui/text-field";
import { Toggle } from "@/components/ui/toggle";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import {
  EMPTY_ORGANIZATION_FIELDS,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  validateOrganization,
  type OrganizationFieldErrors,
  type OrganizationFields,
  type OrganizationValues,
} from "./organization-form";
import type { OrganizationType } from "./types";

const TYPE_OPTIONS: { value: OrganizationType; label: string; description: string }[] = [
  {
    value: "standard",
    label: "Standard",
    description: "For community gardens, clubs, and families.",
  },
  {
    value: "educational",
    label: "Educational",
    description:
      "For schools. Adds classrooms, where educators run garden activities with students.",
  },
];

type OrganizationFormProps = {
  initial?: OrganizationFields;
  // The organization is already educational, which can't be undone, so the type is shown but can't
  // be changed.
  typeLocked?: boolean;
  // How many seats are taken, when the organization exists. The limit can't go below it.
  memberCount?: number;
  // The name the organization has now, when it exists. See validateOrganization.
  currentName?: string;
  submitLabel: string;
  // Gets the checked values. If it rejects, the reason is shown and what was typed stays.
  onSubmit: (values: OrganizationValues) => Promise<unknown>;
  onCancel?: () => void;
  // Shown next to the submit button after a save. onEdit is called when anything changes after it,
  // so the screen can take the message away.
  savedMessage?: string;
  onEdit?: () => void;
};

// The settings of an organization, in four short sections: what it's called, what kind it is, who
// can join, and who can find it. Used both to create one and to change one. It checks everything
// before asking the server, and keeps what was typed after any error.
export function OrganizationForm({
  initial = EMPTY_ORGANIZATION_FIELDS,
  typeLocked,
  memberCount,
  currentName,
  submitLabel,
  onSubmit,
  onCancel,
  savedMessage,
  onEdit,
}: OrganizationFormProps) {
  const [fields, setFields] = useState(initial);
  const [errors, setErrors] = useState<OrganizationFieldErrors>({});
  const descriptionInput = useRef<TextFieldInput>(null);
  const submitting = useAction();

  function set<K extends keyof OrganizationFields>(key: K, value: OrganizationFields[K]) {
    setFields((previous) => ({ ...previous, [key]: value }));
    onEdit?.();
  }

  async function submit() {
    const checked = validateOrganization(fields, { memberCount, currentName });
    if ("errors" in checked) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    await submitting.run(() => onSubmit(checked.values));
  }

  const hasFieldErrors = Object.keys(errors).length > 0;
  const becomingEducational =
    !typeLocked &&
    fields.organizationType === "educational" &&
    initial.organizationType !== "educational";

  return (
    <View style={styles.form}>
      <FormSection title="Details" description="How the organization appears to its members.">
        <TextField
          label="Name"
          maxLength={MAX_NAME_LENGTH}
          value={fields.name}
          onChangeText={(value) => set("name", value)}
          error={errors.name}
          onNext={() => descriptionInput.current?.focus()}
        />
        <TextField
          ref={descriptionInput}
          label="Description"
          optional
          multiline
          helper="What the organization grows, and who it's for."
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={fields.description}
          onChangeText={(value) => set("description", value)}
          error={errors.description}
        />
        {fields.color === undefined ? null : (
          <ColorPicker
            label="Colour"
            value={fields.color}
            onChange={(value) => set("color", value)}
          />
        )}
      </FormSection>

      <FormSection title="Type">
        {typeLocked ? (
          <View style={styles.locked}>
            <Pill label="Educational" />
            <Text style={styles.hint}>
              Educational organizations can&apos;t be changed back to standard.
            </Text>
          </View>
        ) : (
          <>
            <OptionPicker
              label="Organization type"
              options={TYPE_OPTIONS}
              value={fields.organizationType}
              onChange={(value) => set("organizationType", value)}
            />
            {becomingEducational ? (
              <Text style={styles.caution}>
                Once an organization is educational, it can&apos;t be changed back to standard.
              </Text>
            ) : null}
          </>
        )}
      </FormSection>

      <FormSection title="Members" description="Invited members count toward the limit.">
        <TextField
          label="Member limit"
          optional
          keyboardType="number-pad"
          placeholder="No limit"
          helper={
            memberCount === undefined
              ? "Leave empty for no limit."
              : `Leave empty for no limit. ${memberCount} ${memberCount === 1 ? "seat is" : "seats are"} taken now.`
          }
          value={fields.memberLimit}
          onChangeText={(value) => set("memberLimit", value)}
          error={errors.memberLimit}
        />
      </FormSection>

      <FormSection title="Visibility">
        <Toggle
          label="Public organization"
          description="Not available yet: public organizations aren't listed anywhere. Your choice is saved for when they are."
          value={fields.isPublic}
          onChange={(value) => set("isPublic", value)}
        />
      </FormSection>

      <View style={styles.actions}>
        {/* The fields above may be scrolled out of sight, so say here that some need fixing. */}
        {hasFieldErrors ? (
          <ErrorNote message="Fix the fields marked above, then try again." />
        ) : null}
        {submitting.error ? <ErrorNote message={submitting.error} /> : null}
        {savedMessage ? <SuccessNote message={savedMessage} /> : null}
        <Button label={submitLabel} loading={submitting.busy} onPress={submit} />
        {onCancel ? (
          <Button
            label="Cancel"
            variant="secondary"
            disabled={submitting.busy}
            onPress={onCancel}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  locked: { gap: 8 },
  hint: { color: Palette.secondaryText, fontSize: 12, lineHeight: 17 },
  caution: {
    color: Palette.warningText,
    backgroundColor: Palette.warningSurface,
    borderRadius: 12,
    padding: 12,
    fontSize: 12,
    lineHeight: 17,
  },
  actions: { gap: 12, marginTop: 4 },
});
