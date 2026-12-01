import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { choosePhotos, takePhoto, type PickedPhoto } from "@/features/plantings/photo-picker";
import { useAction } from "@/hooks/use-action";
import { leaveFlash } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";

import { createPost, getPost, updatePost, uploadDiscussionPhoto, type PostChanges } from "./api";
import { boardFlashKey } from "./board-screen";
import {
  canAddLink,
  linksToSend,
  newLinkTargets,
  validateComposer,
  type ComposerLink,
  type ComposerPhoto,
  type ComposerValues,
} from "./composer-form";
import {
  linkDetail,
  linkTitle,
  lockedLabel,
  MAX_POST_LENGTH,
  MAX_POST_LINKS,
  MAX_POST_PHOTOS,
  targetOf,
} from "./format";
import { LinkPicker } from "./link-picker";
import type { DiscussionPost } from "./types";

// Writing a new post on an organization's board.
export function NewPostScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  return (
    <ComposerForm
      organizationId={organizationId}
      initial={{ body: "", photos: [], links: [] }}
      saveLabel="Post"
      onSave={async ({ body, photoIds, links }) => {
        await createPost(organizationId, { body, photoIds, links: newLinkTargets(links) });
        leaveFlash(boardFlashKey(organizationId), "Posted.");
        router.back();
      }}
    />
  );
}

// Changing your own post: its text, photos, and links.
export function EditPostScreen({ postId }: { postId: string }) {
  const router = useRouter();
  const load = useCallback(() => getPost(postId), [postId]);
  const post = useResource(load);

  if (!post.data) {
    return (
      <Screen>
        {post.error ? (
          <LoadFailed message={post.error.message} onRetry={post.reload} />
        ) : (
          <LoadingNote label="Loading post…" />
        )}
      </Screen>
    );
  }

  const saved = post.data;
  const initial = valuesOf(saved);
  return (
    <ComposerForm
      organizationId={saved.organizationId}
      initial={initial}
      saveLabel="Save"
      onSave={async (input) => {
        const changes = changesFrom(initial, input);
        if (Object.keys(changes).length > 0) await updatePost(postId, changes);
        router.back();
      }}
    />
  );
}

function valuesOf(post: DiscussionPost): ComposerValues {
  return {
    body: post.body,
    photos: post.photos.map((photo) => ({ kind: "saved", photo })),
    links: post.links.map((link) => ({
      key: link.id,
      savedId: link.id,
      target: targetOf(link) ?? null,
      title: link.locked ? lockedLabel(link.kind) : linkTitle(link),
      detail: link.locked ? undefined : linkDetail(link),
    })),
  };
}

// Only what changed is sent, since each field sent replaces the whole of it. Saved links are sent
// by their id, which keeps links to gardens the author can't see any more.
function changesFrom(initial: ComposerValues, input: SaveInput) {
  const changes: PostChanges = {};
  if (input.body !== initial.body.trim()) changes.body = input.body;
  const before = initial.photos.flatMap((p) => (p.kind === "saved" ? [p.photo.storedFileId] : []));
  const after = input.photoIds ?? [];
  if (before.length !== after.length || before.some((id, i) => id !== after[i])) {
    changes.photoIds = after;
  }
  if (input.linksChanged) changes.links = linksToSend(input.links);
  return changes;
}

type ComposerFormProps = {
  organizationId: string;
  initial: ComposerValues;
  saveLabel: string;
  onSave: (input: SaveInput) => Promise<void>;
};

type SaveInput = { body: string; photoIds: string[]; links: ComposerLink[]; linksChanged: boolean };

// The text, then photos (up to 4, the first shown large on the post), then links to garden records
// (up to 3). New photos upload when the post is saved.
function ComposerForm({ organizationId, initial, saveLabel, onSave }: ComposerFormProps) {
  const [body, setBody] = useState(initial.body);
  const [photos, setPhotos] = useState<ComposerPhoto[]>(initial.photos);
  const [links, setLinks] = useState<ComposerLink[]>(initial.links);
  const [linksChanged, setLinksChanged] = useState(false);
  const [picking, setPicking] = useState(false);
  const [invalid, setInvalid] = useState<string>();
  const saving = useAction();
  const choosing = useAction();
  const photoRoom = MAX_POST_PHOTOS - photos.length;
  const hasLocked = links.some((link) => link.target === null);

  function addPhotos(source: () => Promise<PickedPhoto[]>) {
    return choosing.run(async () => {
      const picked = await source();
      const added = picked.map((photo) => ({ kind: "picked" as const, photo }));
      setPhotos((list) => [...list, ...added].slice(0, MAX_POST_PHOTOS));
    });
  }

  function changeLinks(next: ComposerLink[]) {
    setLinks(next);
    setLinksChanged(true);
  }

  async function save() {
    const problem = validateComposer({ body, photos, links });
    setInvalid(problem);
    if (problem) return;
    await saving.run(async () => {
      const photoIds: string[] = [];
      for (const item of photos) {
        photoIds.push(
          item.kind === "saved"
            ? item.photo.storedFileId
            : await uploadDiscussionPhoto(organizationId, item.photo),
        );
      }
      await onSave({ body: body.trim(), photoIds, links, linksChanged });
    });
  }

  return (
    <Screen>
      <TextField
        label="Post"
        value={body}
        onChangeText={(text) => {
          setBody(text);
          setInvalid(undefined);
        }}
        placeholder="Share something with your organization…"
        multiline
        maxLength={MAX_POST_LENGTH}
      />

      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>Photos</Text>
          <Text
            style={styles.count}
            accessibilityLabel={`${photos.length} of ${MAX_POST_PHOTOS} photos`}
          >{`${photos.length}/${MAX_POST_PHOTOS}`}</Text>
        </View>
        {photos.length > 0 ? (
          <View style={styles.grid}>
            {photos.map((item, index) => {
              const uri = item.kind === "saved" ? item.photo.url : item.photo.uri;
              return (
                <View
                  key={item.kind === "saved" ? item.photo.storedFileId : item.photo.uri}
                  style={styles.tile}
                >
                  {uri ? (
                    <Image
                      source={{ uri }}
                      style={styles.thumbnail}
                      contentFit="cover"
                      accessibilityLabel={`Photo ${index + 1}`}
                    />
                  ) : (
                    <View style={[styles.thumbnail, styles.missing]} />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove photo ${index + 1}`}
                    hitSlop={6}
                    disabled={saving.busy}
                    onPress={() => setPhotos((list) => list.filter((_, i) => i !== index))}
                    style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
                  >
                    <Text style={styles.removeLabel}>Remove</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}
        {photoRoom > 0 ? (
          <View style={styles.buttons}>
            <View style={styles.button}>
              <Button
                label="Choose photos"
                variant="secondary"
                icon="images-outline"
                disabled={saving.busy || choosing.busy}
                onPress={() => addPhotos(() => choosePhotos(photoRoom))}
              />
            </View>
            <View style={styles.button}>
              <Button
                label="Take photo"
                variant="secondary"
                icon="camera-outline"
                disabled={saving.busy || choosing.busy}
                onPress={() =>
                  addPhotos(async () => {
                    const taken = await takePhoto();
                    return taken ? [taken] : [];
                  })
                }
              />
            </View>
          </View>
        ) : null}
        {choosing.error ? <ErrorNote message={choosing.error} /> : null}
      </View>

      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>Linked records</Text>
          <Text
            style={styles.count}
            accessibilityLabel={`${links.length} of ${MAX_POST_LINKS} links`}
          >{`${links.length}/${MAX_POST_LINKS}`}</Text>
        </View>
        {links.map((link, index) => (
          <View key={link.key} style={styles.link}>
            <Ionicons
              name={link.target ? "link-outline" : "lock-closed-outline"}
              size={18}
              color={Palette.deepGreen}
            />
            <View style={styles.linkText}>
              <Text style={styles.linkTitle} numberOfLines={2}>
                {link.title}
              </Text>
              {link.detail ? <Text style={styles.linkDetail}>{link.detail}</Text> : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove link ${index + 1}`}
              hitSlop={6}
              disabled={saving.busy}
              onPress={() => changeLinks(links.filter((_, i) => i !== index))}
              style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
            >
              <Text style={styles.removeLabel}>Remove</Text>
            </Pressable>
          </View>
        ))}
        {hasLocked ? (
          <Text style={styles.note}>
            {"A locked link is to a garden you can't see any more. It stays unless you remove it."}
          </Text>
        ) : null}
        {links.length < MAX_POST_LINKS ? (
          <Button
            label="Link a planting, observation, or harvest"
            variant="secondary"
            icon="link-outline"
            disabled={saving.busy}
            onPress={() => setPicking(true)}
          />
        ) : null}
      </View>

      {invalid ? <ErrorNote message={invalid} /> : null}
      {saving.error ? <ErrorNote message={saving.error} /> : null}
      <Button label={saveLabel} loading={saving.busy} onPress={save} />

      <LinkPicker
        organizationId={organizationId}
        visible={picking}
        onClose={() => setPicking(false)}
        canAdd={(target) => canAddLink(links, target)}
        onPick={(link) =>
          changeLinks([...links, { ...link, key: `${link.target?.kind}-${link.target?.id}` }])
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  labelRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  count: { marginLeft: "auto", color: Palette.secondaryText, fontSize: 11 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: 96, gap: 4 },
  thumbnail: { width: 96, height: 96, borderRadius: 12 },
  missing: { backgroundColor: Palette.paleGreen },
  remove: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  pressed: { backgroundColor: Palette.paleGreen },
  removeLabel: { color: Palette.deepGreen, fontSize: 13, fontWeight: "600" },
  buttons: { flexDirection: "row", gap: 8 },
  button: { flex: 1 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 12,
    paddingRight: 4,
    borderRadius: 12,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  linkText: { flex: 1, gap: 2, paddingVertical: 8 },
  linkTitle: { color: Palette.forest, fontSize: 14, fontWeight: "600" },
  linkDetail: { color: Palette.secondaryText, fontSize: 12 },
  note: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
});
