import { eq, inArray, like, or } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { organization, storedFile } from "../../src/db/schema/index.js";
import { PHOTO_BUCKET } from "../../src/lib/photoStorage.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import {
  removePicture,
  setPicture,
  startPictureUpload,
} from "../../src/services/organizationPictureService.js";
import { getDashboardSummary } from "../../src/services/dashboardService.js";
import {
  createOrganizationInvite,
  lookUpOrganizationInvite,
} from "../../src/services/organizationInviteService.js";
import { getOrganization, listOrganizations } from "../../src/services/organizationService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
const organizationIds: string[] = [];

const IMAGE = Buffer.from("not really an image, but Storage only checks the declared type");
const JPEG_DETAILS = {
  filename: "banner.jpg",
  mediaType: "image/jpeg" as const,
  byteSize: IMAGE.length,
};

// Stored files outlive the organizations fixtures removes, and would stop their users being deleted.
afterEach(async () => {
  const ids = organizationIds.splice(0);
  if (ids.length > 0) {
    const files = await db
      .select()
      .from(storedFile)
      .where(or(...ids.map((id) => like(storedFile.storageObjectKey, `organizations/${id}/%`))));
    if (files.length > 0) {
      await db.delete(storedFile).where(
        inArray(
          storedFile.id,
          files.map((file) => file.id),
        ),
      );
      await supabaseAdmin.storage
        .from(PHOTO_BUCKET)
        .remove(files.map((file) => file.storageObjectKey));
    }
  }
  await fixtures.cleanup();
});

async function setup() {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization: created } = await fixtures.organizationWithManager(managerId);
  organizationIds.push(created.id);
  return { managerId, organizationId: created.id };
}

async function sendFile(uploadUrl: string, contentType = "image/jpeg") {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: new Uint8Array(IMAGE),
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status} ${await res.text()}`);
}

// Uploads a file for the organization, without setting it as anything yet.
async function upload(userId: string, organizationId: string) {
  const { storedFileId, uploadUrl } = await startPictureUpload(
    userId,
    organizationId,
    JPEG_DETAILS,
  );
  await sendFile(uploadUrl);
  return storedFileId;
}

async function fileExists(storedFileId: string) {
  const [file] = await db.select().from(storedFile).where(eq(storedFile.id, storedFileId));
  if (!file) return false;
  const { data } = await supabaseAdmin.storage.from(PHOTO_BUCKET).exists(file.storageObjectKey);
  return Boolean(data);
}

describe("organization pictures", () => {
  it("start with none", async () => {
    const { managerId, organizationId } = await setup();

    const found = await getOrganization(managerId, organizationId);

    expect(found).toMatchObject({ bannerUrl: null, logoUrl: null });
    expect(found).not.toHaveProperty("bannerObjectKey");
  });

  it("sets a banner and a logo, each with a link to view it, in GET and the list", async () => {
    const { managerId, organizationId } = await setup();

    await setPicture(managerId, organizationId, "banner", await upload(managerId, organizationId));
    const after = await setPicture(
      managerId,
      organizationId,
      "logo",
      await upload(managerId, organizationId),
    );
    const listed = await listOrganizations(managerId, { limit: 10 });

    expect(after.bannerUrl).toMatch(/^http/);
    expect(after.logoUrl).toMatch(/^http/);
    expect(after.bannerUrl).not.toBe(after.logoUrl);
    expect(listed.items.find((item) => item.id === organizationId)?.logoUrl).toMatch(/^http/);
  });

  it("stores the files under the organization", async () => {
    const { managerId, organizationId } = await setup();

    const storedFileId = await upload(managerId, organizationId);
    const [file] = await db.select().from(storedFile).where(eq(storedFile.id, storedFileId));

    expect(file?.storageObjectKey).toMatch(
      new RegExp(`^organizations/${organizationId}/[0-9a-f-]{36}\\.jpg$`),
    );
  });

  it("deletes the picture it replaces, file and all", async () => {
    const { managerId, organizationId } = await setup();
    const first = await upload(managerId, organizationId);
    await setPicture(managerId, organizationId, "banner", first);

    await setPicture(managerId, organizationId, "banner", await upload(managerId, organizationId));

    expect(await fileExists(first)).toBe(false);
  });

  it("removes a picture, file and all, and doesn't mind when there's none", async () => {
    const { managerId, organizationId } = await setup();
    const storedFileId = await upload(managerId, organizationId);
    await setPicture(managerId, organizationId, "logo", storedFileId);

    const removed = await removePicture(managerId, organizationId, "logo");
    const again = await removePicture(managerId, organizationId, "logo");

    expect(removed.logoUrl).toBeNull();
    expect(again.logoUrl).toBeNull();
    expect(await fileExists(storedFileId)).toBe(false);
  });

  it("won't use one file for both pictures, or a file that hasn't arrived", async () => {
    const { managerId, organizationId } = await setup();
    const storedFileId = await upload(managerId, organizationId);
    await setPicture(managerId, organizationId, "banner", storedFileId);
    const { storedFileId: notSent } = await startPictureUpload(
      managerId,
      organizationId,
      JPEG_DETAILS,
    );

    expect(await errorStatus(setPicture(managerId, organizationId, "logo", storedFileId))).toBe(
      404,
    );
    expect(await errorStatus(setPicture(managerId, organizationId, "logo", notSent))).toBe(409);
  });

  it("refuses a file that isn't what was promised, and removes it", async () => {
    const { managerId, organizationId } = await setup();
    const { storedFileId, uploadUrl } = await startPictureUpload(
      managerId,
      organizationId,
      JPEG_DETAILS,
    );
    await sendFile(uploadUrl, "image/png");

    expect(await errorStatus(setPicture(managerId, organizationId, "banner", storedFileId))).toBe(
      400,
    );
    expect(await fileExists(storedFileId)).toBe(false);
  });

  it("won't use another organization's upload, or someone else's", async () => {
    const { managerId, organizationId } = await setup();
    const other = await setup();
    const fromOther = await upload(other.managerId, other.organizationId);
    const secondManager = await fixtures.user("Priya", "Nair");
    await fixtures.member(organizationId, secondManager, "Manager");
    const fromColleague = await upload(secondManager, organizationId);

    expect(await errorStatus(setPicture(managerId, organizationId, "banner", fromOther))).toBe(404);
    expect(await errorStatus(setPicture(managerId, organizationId, "banner", fromColleague))).toBe(
      404,
    );
  });

  it("takes manage_organization, and hides the organization from outsiders", async () => {
    const { organizationId } = await setup();
    const viewer = await fixtures.user("Sam", "Chen");
    await fixtures.member(organizationId, viewer, "Viewer");
    const outsider = await fixtures.user("Sue", "Stranger");

    expect(await errorStatus(startPictureUpload(viewer, organizationId, JPEG_DETAILS))).toBe(403);
    expect(await errorMessage(removePicture(viewer, organizationId, "banner"))).toBe(
      "Your role can't change this organization's pictures.",
    );
    expect(await errorStatus(startPictureUpload(outsider, organizationId, JPEG_DETAILS))).toBe(404);
  });

  it("goes back to no picture if its file is deleted", async () => {
    const { managerId, organizationId } = await setup();
    const storedFileId = await upload(managerId, organizationId);
    await setPicture(managerId, organizationId, "banner", storedFileId);

    await db.delete(storedFile).where(eq(storedFile.id, storedFileId));
    const [row] = await db.select().from(organization).where(eq(organization.id, organizationId));

    expect(row?.bannerStoredFileId).toBeNull();
  });
});

describe("the logo outside the organization's page", () => {
  it("is shown on an invite before joining, and on Home's community card", async () => {
    const { managerId, organizationId } = await setup();
    const viewer = await findBuiltInRole(db, "Viewer");
    const invite = await createOrganizationInvite(managerId, organizationId, {
      resourceRoleId: viewer!.id,
    });
    const joiner = await fixtures.user("Sam", "Chen");
    const before = await lookUpOrganizationInvite(joiner, invite.token);

    await setPicture(managerId, organizationId, "logo", await upload(managerId, organizationId));
    const after = await lookUpOrganizationInvite(joiner, invite.token);
    const home = await getDashboardSummary(managerId, "UTC");

    expect(before).toMatchObject({ kind: "organization", logoUrl: null });
    expect(after).toMatchObject({ kind: "organization", logoUrl: expect.stringMatching(/^http/) });
    expect(home.community).toMatchObject({
      id: organizationId,
      logoUrl: expect.stringMatching(/^http/),
    });
  });
});
