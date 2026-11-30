import { Ionicons } from "@react-native-vector-icons/ionicons";
import * as ImagePicker from "expo-image-picker";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { FormSection } from "@/components/ui/form-section";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionsMenu, type MenuOption } from "@/components/ui/options-menu";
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

// How long the options menu takes to fade away. iOS won't open the photo library or the cropper
// over a sheet that's still closing, so those wait this long first.
const MENU_CLOSING_MS = 350;

const LABEL: Record<OrganizationPicture, string> = { banner: "Banner", logo: "Logo" };

type PicturesSectionProps = {
  organization: OrganizationView;
  // Gets the organization as the server returned it after a change, with links to its pictures.
  onChanged: (organization: OrganizationView) => void;
};

// The banner and logo, on the organization's settings. Each shows as it will look, with a pencil on
// its corner; tapping it opens a menu to choose a photo (positioned in its frame by PictureCropper)
// or remove it, after confirming. The logo can also be cropped from the banner, to pick which part
// of it shows. Without a logo, the middle of the banner stands in for it; without either, the drawn
// pattern does.
export function PicturesSection({ organization, onChanged }: PicturesSectionProps) {
  const [cropping, setCropping] = useState<{ picture: OrganizationPicture; image: PickedImage }>();
  // Which picture's menu is open, and whether it's asking to confirm removing it.
  const [menu, setMenu] = useState<{ picture: OrganizationPicture; confirming: boolean }>();
  const picking = useAction();
  const removing = useAction();

  const hasBanner = organization.bannerUrl !== null;
  const hasLogo = organization.logoUrl !== null;
  const has = { banner: hasBanner, logo: hasLogo };

  // Closes the menu, waits for it to go, then does `next`, showing any error under the pictures.
  async function afterMenu(next: () => Promise<void>) {
    setMenu(undefined);
    await picking.run(async () => {
      await new Promise((resolve) => setTimeout(resolve, MENU_CLOSING_MS));
      await next();
    });
  }

  function choosePhoto(picture: OrganizationPicture) {
    void afterMenu(async () => {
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
  function cropFromBanner() {
    const banner = organization.bannerUrl;
    if (!banner) return;
    void afterMenu(async () => {
      setCropping({ picture: "logo", image: await downloadedBanner(banner) });
    });
  }

  async function remove(picture: OrganizationPicture) {
    if (
      await removing.run(async () =>
        onChanged(await removeOrganizationPicture(organization.id, picture)),
      )
    ) {
      setMenu(undefined);
    }
  }

  function optionsFor(picture: OrganizationPicture): MenuOption[] {
    const options: MenuOption[] = [
      {
        label: has[picture] ? "Choose another photo" : "Choose a photo",
        onPress: () => choosePhoto(picture),
      },
    ];
    if (picture === "logo" && hasBanner) {
      options.push({ label: "Crop from banner", onPress: cropFromBanner });
    }
    if (has[picture]) {
      options.push({
        label: `Remove ${picture}`,
        destructive: true,
        onPress: () => {
          removing.clearError();
          setMenu({ picture, confirming: true });
        },
      });
    }
    return options;
  }

  function openMenu(picture: OrganizationPicture) {
    picking.clearError();
    setMenu({ picture, confirming: false });
  }

  // Read here, not inside callbacks: React Compiler moves a read like cropping!.picture out of a
  // callback into the render, where it may still be undefined.
  const croppingPicture = cropping?.picture ?? "banner";
  const menuPicture = menu?.picture ?? "banner";

  return (
    <FormSection
      title="Pictures"
      description="Shown at the top of the organization's page and next to its name in lists."
    >
      <View style={styles.picture}>
        <Text style={styles.label}>Banner</Text>
        <Editable label="Edit banner" onPress={() => openMenu("banner")} style={styles.banner}>
          <OrganizationBanner organization={organization} />
        </Editable>
      </View>

      <View style={styles.picture}>
        <Text style={styles.label}>Logo</Text>
        <View style={styles.logoRow}>
          <Editable
            label="Edit logo"
            onPress={() => openMenu("logo")}
            style={styles.logo}
            badgeInset={-6}
          >
            <OrganizationThumbnail organization={organization} size={72} />
          </Editable>
          <Text style={styles.note}>
            {hasLogo
              ? "Shown next to the organization's name."
              : hasBanner
                ? "Uses the middle of the banner."
                : "Shows the initials until there's a logo or a banner."}
          </Text>
        </View>
      </View>

      {picking.busy ? <LoadingNote label="Loading picture…" /> : null}
      {picking.error ? <ErrorNote message={picking.error} /> : null}

      <OptionsMenu
        visible={menu !== undefined}
        onClose={() => setMenu(undefined)}
        title={LABEL[menuPicture]}
        options={optionsFor(menuPicture)}
      >
        {menu?.confirming ? (
          <>
            <ConfirmPanel
              question={
                menuPicture === "banner"
                  ? "Remove the banner? The pattern is shown instead."
                  : hasBanner
                    ? "Remove the logo? The middle of the banner is shown instead."
                    : "Remove the logo? The initials are shown instead."
              }
              confirmLabel="Yes, remove"
              confirmAccessibilityLabel={`Yes, remove the ${menuPicture}`}
              cancelAccessibilityLabel={`Keep the ${menuPicture}`}
              busy={removing.busy}
              onConfirm={() => void remove(menuPicture)}
              onCancel={() => setMenu({ picture: menuPicture, confirming: false })}
            />
            {removing.error ? <ErrorNote message={removing.error} /> : null}
          </>
        ) : undefined}
      </OptionsMenu>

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

// A picture that opens its menu when pressed, with a round pencil badge on its bottom-right corner
// so it's clear it can be changed. badgeInset moves the badge in from the corner, or out past it
// when negative, as on the small logo.
function Editable({
  label,
  onPress,
  style,
  badgeInset = 8,
  children,
}: {
  label: string;
  onPress: () => void;
  style: object;
  badgeInset?: number;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      {children}
      <View style={[styles.badge, { right: badgeInset, bottom: badgeInset }]}>
        <Ionicons name="pencil" size={15} color={Palette.deepGreen} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picture: { gap: 8 },
  label: { color: Palette.forest, fontSize: 14, fontWeight: "600" },
  // The badge sits inside the banner, which clips to its rounded corners.
  banner: { borderRadius: 12, overflow: "hidden" },
  logo: { alignSelf: "flex-start" },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  note: { flex: 1, color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.8 },
  badge: {
    position: "absolute",
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Palette.white,
    shadowColor: Palette.forest,
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
});
