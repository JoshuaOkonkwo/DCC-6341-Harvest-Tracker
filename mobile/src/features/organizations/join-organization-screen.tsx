import { useRouter, type Href } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { Screen } from "@/components/ui/screen";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import { lookUpInvite } from "./api";
import { invitePath, readInviteCode } from "./invite-link";

// Join by typing a code: an organization's, or a class's. A wrong code is explained here, so the
// person can fix it. A good one goes to the invite's page, the same one a link opens, which asks
// them to confirm.
export function JoinOrganizationScreen() {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [fieldError, setFieldError] = useState<string>();
  const action = useAction();

  async function next() {
    const code = readInviteCode(typed);
    if (code === "") {
      setFieldError("Enter the invite code you were given.");
      return;
    }
    setFieldError(undefined);
    if (await action.run(() => lookUpInvite(code))) router.push(invitePath(code) as Href);
  }

  return (
    <Screen>
      <Card>
        <Text accessibilityRole="header" style={styles.title}>
          Join with an invite code
        </Text>
        <Text style={styles.text}>
          Ask a manager of the organization, or your teacher for a class, for a code. You can paste
          an invite link here too.
        </Text>
        <TextField
          label="Invite code"
          placeholder="ABCD2EFGH3"
          autoCapitalize="characters"
          autoCorrect={false}
          value={typed}
          onChangeText={(value) => {
            setTyped(value);
            setFieldError(undefined);
            action.clearError();
          }}
          error={fieldError}
        />
        {action.error ? <ErrorNote message={action.error} /> : null}
        <Button label="Continue" loading={action.busy} onPress={next} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  text: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
