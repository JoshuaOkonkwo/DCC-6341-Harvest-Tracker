import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { FormSection } from "@/components/ui/form-section";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import {
  removeOrganizationPicture,
  uploadOrganizationPicture,
  type OrganizationPicture,
} from "./api";
import { OrganizationBanner, OrganizationThumbnail } from "./organization-art";
import { downloadedBanner, measured, PictureCropper, type PickedImage } from "./picture-cropper";
import type { OrganizationView } from "./types";

type PicturesSectionProps = {
  organization: OrganizationView;
  // Gets the organization as the server returned it after a change, with links to its pictures.
  onChanged: (organization: OrganizationView) => void;
};

// The banner and logo, on the organization's settings. Each can be chosen from the photo library,
// positioned in its frame (PictureCropper), and removed. The logo can also be cropped from the
// banner, to pick which part of it shows. Without a logo, the middle of the banner stands in for it;
// without either, the drawn pattern does.
export function PicturesSection({ organization, onChanged }: PicturesSectionProps) {
  const [cropping, setCropping] = useState<{ picture: OrganizationPicture; image: PickedImage }>();
  const [confirmingRemove, setConfirmingRemove] = useState<OrganizationPicture>();
  const picking = useAction();
  const removing = useAction();

  async function choose(picture: OrganizationPicture) {
    setConfirmingRemove(undefined);
    await picking.run(async () => {
      // Photos can reveal a home location (docs/security.md), so EXIF data is never asked for.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        exif: false,
        quality: 1,
      });
      const [asset] = result.canceled ? [] : result.assets;
      if (!asset) return;
      setCropping({ picture, image: await measured(asset) });
    });
  }

  // Opens the cropper on the banner itself, to make part of it the logo.
  async function cropFromBanner() {
    const banner = organization.bannerUrl;
    if (!banner) return;
    setConfirmingRemove(undefined);
    await picking.run(async () => {
      setCropping({ picture: "logo", image: await downloadedBanner(banner) });
    });
  }

  async function remove(picture: OrganizationPicture) {
    if (
      await removing.run(async () =>
        onChanged(await removeOrganizationPicture(organization.id, picture)),
      )
    ) {
      setConfirmingRemove(undefined);
    }
  }

  // Read here, not inside the cropper's callbacks: React Compiler moves a read like cropping!.picture
  // out of a callback into the render, where `cropping` is still undefined before anything is picked.
  const croppingPicture = cropping?.picture ?? "banner";
  const hasBanner = organization.bannerUrl !== null;
  const hasLogo = organization.logoUrl !== null;

  return (
    <FormSection
      title="Pictures"
      description="Shown at the top of the organization's page and next to its name in lists."
    >
      <View style={styles.picture}>
        <Text style={styles.label}>Banner</Text>
        <View style={styles.bannerPreview}>
          <OrganizationBanner organization={organization} />
        </View>
        {!hasBanner ? (
          <Text style={styles.note}>No banner yet. The pattern is shown instead.</Text>
        ) : null}
        {confirmingRemove === "banner" ? (
          <ConfirmPanel
            question="Remove the banner? The pattern is shown instead."
            confirmLabel="Yes, remove"
            confirmAccessibilityLabel="Yes, remove the banner"
            cancelAccessibilityLabel="Keep the banner"
            busy={removing.busy}
            onConfirm={() => void remove("banner")}
            onCancel={() => setConfirmingRemove(undefined)}
          />
        ) : (
          <View style={styles.buttons}>
            <Button
              label={hasBanner ? "Change banner" : "Choose banner"}
              variant="secondary"
              icon="image-outline"
              loading={picking.busy}
              onPress={() => void choose("banner")}
            />
            {hasBanner ? (
              <Button
                label="Remove banner"
                variant="secondary"
                onPress={() => {
                  removing.clearError();
                  setConfirmingRemove("banner");
                }}
              />
            ) : null}
          </View>
        )}
      </View>

      <View style={styles.picture}>
        <Text style={styles.label}>Logo</Text>
        <View style={styles.logoRow}>
          <OrganizationThumbnail organization={organization} size={72} />
          <Text style={styles.logoNote}>
            {hasLogo
              ? "Shown next to the organization's name."
              : hasBanner
                ? "Uses the middle of the banner."
                : "Shows the initials until there's a logo or a banner."}
          </Text>
        </View>
        {confirmingRemove === "logo" ? (
          <ConfirmPanel
            question={
              hasBanner
                ? "Remove the logo? The middle of the banner is shown instead."
                : "Remove the logo? The initials are shown instead."
            }
            confirmLabel="Yes, remove"
            confirmAccessibilityLabel="Yes, remove the logo"
            cancelAccessibilityLabel="Keep the logo"
            busy={removing.busy}
            onConfirm={() => void remove("logo")}
            onCancel={() => setConfirmingRemove(undefined)}
          />
        ) : (
          <View style={styles.buttons}>
            <Button
              label={hasLogo ? "Change logo" : "Choose logo"}
              variant="secondary"
              icon="image-outline"
              loading={picking.busy}
              onPress={() => void choose("logo")}
            />
            {hasBanner ? (
              <Button
                label="Crop from banner"
                variant="secondary"
                icon="crop-outline"
                loading={picking.busy}
                onPress={() => void cropFromBanner()}
              />
            ) : null}
            {hasLogo ? (
              <Button
                label="Remove logo"
                variant="secondary"
                onPress={() => {
                  removing.clearError();
                  setConfirmingRemove("logo");
                }}
              />
            ) : null}
          </View>
        )}
      </View>

      {picking.error ? <ErrorNote message={picking.error} /> : null}
      {removing.error ? <ErrorNote message={removing.error} /> : null}

      <PictureCropper
        image={cropping?.image}
        picture={croppingPicture}
        onCancel={() => setCropping(undefined)}
        onDone={async (file) => {
          const updated = await uploadOrganizationPicture(organization.id, croppingPicture, file);
          setCropping(undefined);
          onChanged(updated);
        }}
      />
    </FormSection>
  );
}

const styles = StyleSheet.create({
  picture: { gap: 10 },
  label: { color: Palette.forest, fontSize: 14, fontWeight: "600" },
  bannerPreview: { borderRadius: 12, overflow: "hidden" },
  note: { color: Palette.secondaryText, fontSize: 13 },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logoNote: { flex: 1, color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  buttons: { gap: 8 },
});
