import { useRouter } from "expo-router";
import { useCallback, useState } from "react";

import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { ErrorNote } from "@/components/ui/error-note";
import { useResource } from "@/hooks/use-resource";

import { getOrganization, updateOrganization } from "./api";
import { OrganizationForm } from "./organization-form-view";
import { PicturesSection } from "./pictures-section";
import { changesFrom, fieldsFrom, type OrganizationValues } from "./organization-form";
import type { OrganizationView } from "./types";

// Changes an organization's settings. Only roles with manage_members can, which the API enforces;
// everyone else is told so instead of being shown a form that would be refused.
export function OrganizationSettingsScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const load = useCallback(() => getOrganization(organizationId), [organizationId]);
  const loaded = useResource(load);
  // The organization as the server returned it after a save, which is newer than what was loaded.
  const [saved, setSaved] = useState<OrganizationView>();
  const [savedMessage, setSavedMessage] = useState<string>();
  const organization = saved ?? loaded.data;

  if (loaded.error && !organization) {
    return (
      <Screen>
        <LoadFailed message={loaded.error.message} onRetry={loaded.reload} />
      </Screen>
    );
  }

  if (!organization) {
    return (
      <Screen>
        <LoadingNote label="Loading settings…" />
      </Screen>
    );
  }

  if (!organization.capabilities.includes("manage_organization")) {
    return (
      <Screen>
        <ErrorNote message="Your role can't change this organization's settings." />
      </Screen>
    );
  }

  // Only what changed is sent. The answer has the settings, not the member count or the person's
  // role, so those are kept from before.
  async function save(values: OrganizationValues) {
    const current = organization!;
    const changes = changesFrom(current, values);
    if (Object.keys(changes).length === 0) {
      setSavedMessage("Nothing to save. The settings are already like this.");
      return;
    }
    const updated = await updateOrganization(organizationId, changes);
    setSaved({ ...current, ...updated });
    setSavedMessage("Settings saved.");
  }

  return (
    <Screen>
      <PicturesSection
        organization={organization}
        onChanged={(updated) => setSaved({ ...organization, ...updated })}
      />
      <OrganizationForm
        initial={fieldsFrom(organization)}
        typeLocked={organization.organizationType === "educational"}
        memberCount={organization.memberCount}
        currentName={organization.name}
        submitLabel="Save changes"
        onSubmit={save}
        onCancel={() => router.back()}
        savedMessage={savedMessage}
        onEdit={() => setSavedMessage(undefined)}
      />
    </Screen>
  );
}
