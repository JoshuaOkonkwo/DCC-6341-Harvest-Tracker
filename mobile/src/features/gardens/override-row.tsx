import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { Pill } from "@/components/ui/pill";
import { Palette } from "@/constants/palette";
import { fullName } from "@/features/organizations/format";
import { useAction } from "@/hooks/use-action";

import { removeGardenOverride } from "./api";
import type { GardenOverride } from "./types";

type OverrideRowProps = {
  gardenId: string;
  override: GardenOverride;
  // Called after the override is removed, so the list can refresh.
  onChanged: () => void;
};

export function OverrideRow({ gardenId, override, onChanged }: OverrideRowProps) {
  const name = fullName(override);
  const action = useAction();

  async function useOrganizationRole() {
    if (await action.run(() => removeGardenOverride(gardenId, override.membershipId))) {
      onChanged();
    }
  }

  return (
    <Card testID={`override-${override.membershipId}`}>
      <View style={styles.heading}>
        <Text style={styles.name}>{name}</Text>
        <Pill label={override.roleName} />
      </View>
      <Button
        label="Use organization role"
        accessibilityLabel={`Use organization role for ${name}`}
        variant="secondary"
        loading={action.busy}
        onPress={useOrganizationRole}
      />
      {action.error ? <ErrorNote message={action.error} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
});
