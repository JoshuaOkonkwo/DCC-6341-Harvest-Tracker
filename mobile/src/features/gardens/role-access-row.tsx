import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { OptionPicker } from "@/components/ui/option-picker";
import { Pill } from "@/components/ui/pill";
import { Palette } from "@/constants/palette";
import type { Role } from "@/features/organizations/types";
import { useAction } from "@/hooks/use-action";

import { removeGardenRoleAccess, setGardenRoleAccess } from "./api";
import type { GardenRoleAccess } from "./types";

// "usual" is the role's own access, "none" takes the garden away, and anything else is the id of the
// access level to give instead.
type Choice = "usual" | "none" | string;

function choiceOf(access: GardenRoleAccess): Choice {
  if (!access.override) return "usual";
  return access.override.accessRoleId ?? "none";
}

function labelOf(access: GardenRoleAccess) {
  if (!access.override) return "Same as their role";
  return access.override.accessRoleName ?? "No access";
}

type RoleAccessRowProps = {
  gardenId: string;
  access: GardenRoleAccess;
  // The access levels the signed-in person may give.
  accessLevels: Role[];
  onChanged: () => void;
};

// A role's default access on this garden: what everyone holding it gets here, including people who
// join later, unless they have their own access. Choosing applies it straight away. Roles at or
// above the signed-in person's own are shown but can't be changed.
export function RoleAccessRow({ gardenId, access, accessLevels, onChanged }: RoleAccessRowProps) {
  const action = useAction();

  async function choose(choice: Choice) {
    if (choice === choiceOf(access)) return;
    const work =
      choice === "usual"
        ? () => removeGardenRoleAccess(gardenId, access.roleId)
        : () => setGardenRoleAccess(gardenId, access.roleId, choice === "none" ? null : choice);
    if (await action.run(work)) onChanged();
  }

  return (
    <Card testID={`role-access-${access.roleId}`}>
      <View style={styles.heading}>
        <Text style={styles.name}>{`${access.roleName}s`}</Text>
        <Pill label={labelOf(access)} tone={access.override ? "green" : "quiet"} />
      </View>
      {access.canChange ? (
        <OptionPicker
          label={`Default for ${access.roleName}s here`}
          value={choiceOf(access)}
          onChange={choose}
          options={[
            { value: "usual", label: "Same as their role" },
            ...accessLevels.map((level) => ({ value: level.id, label: level.name })),
            { value: "none", label: "No access" },
          ]}
        />
      ) : (
        <Text style={styles.note}>Only someone above this role can change it.</Text>
      )}
      {action.error ? <ErrorNote message={action.error} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  note: { color: Palette.secondaryText, fontSize: 13 },
});
