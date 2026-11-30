import { automaticColor, knownColor, type CardColor } from "@/constants/card-colors";

import type { Organization, OrganizationType } from "./types";

// What the organization form holds while it is being filled in. The member limit is the text in its
// field, so a half-typed or empty value can be kept and explained.
export type OrganizationFields = {
  name: string;
  description: string;
  organizationType: OrganizationType;
  memberLimit: string;
  isPublic: boolean;
  // Only when changing an existing organization. A new one starts with the automatic colour.
  color?: CardColor;
};

// What a valid form hands on: trimmed text, no description if it was left empty, and no member
// limit if that was left empty.
export type OrganizationValues = {
  name: string;
  description: string | undefined;
  organizationType: OrganizationType;
  memberLimit: number | undefined;
  isPublic: boolean;
  color?: CardColor;
};

export type OrganizationFieldErrors = {
  name?: string;
  description?: string;
  memberLimit?: string;
};

type Validated = { values: OrganizationValues } | { errors: OrganizationFieldErrors };

// The API's limit on an organization's name. Gardens and beds allow 100.
export const MAX_NAME_LENGTH = 75;
export const MAX_DESCRIPTION_LENGTH = 500;

// The member limit is stored as a Postgres integer, and the API refuses anything larger.
export const MAX_MEMBER_LIMIT = 2_147_483_647;

export const EMPTY_ORGANIZATION_FIELDS: OrganizationFields = {
  name: "",
  description: "",
  organizationType: "standard",
  memberLimit: "",
  isPublic: false,
};

// The form filled in with an organization's current settings.
export function fieldsFrom(organization: Organization): OrganizationFields {
  return {
    name: organization.name,
    description: organization.description ?? "",
    organizationType: organization.organizationType,
    memberLimit: organization.memberLimit === null ? "" : String(organization.memberLimit),
    isPublic: organization.isPublic,
    color: shownColor(organization),
  };
}

// The colour an organization shows: the one a manager picked, or the one worked out from its id.
export function shownColor(organization: { id: string; color: string | null }): CardColor {
  return knownColor(organization.color ?? automaticColor(organization.id));
}

function seats(count: number) {
  return count === 1 ? "1 current or invited member" : `${count} current and invited members`;
}

// The same rules the API applies (see docs/api.md), written as words that say how to fix each one.
// Lengths are counted after trimming, as the API does. memberCount, when given, is how many seats
// are already taken, since the API refuses a limit below it. currentName, when given, is the name the
// organization has now: it is only checked for length if it changes, so an organization named before
// the limit was lowered can still save its other settings.
export function validateOrganization(
  input: OrganizationFields,
  options: { memberCount?: number; currentName?: string } = {},
): Validated {
  const name = input.name.trim();
  const description = input.description.trim();
  const limitText = input.memberLimit.trim();
  const errors: OrganizationFieldErrors = {};

  if (name === "") errors.name = "Enter a name for the organization.";
  else if (name.length > MAX_NAME_LENGTH && name !== options.currentName) {
    errors.name = `Use ${MAX_NAME_LENGTH} characters or fewer for the name.`;
  }

  if (description.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use ${MAX_DESCRIPTION_LENGTH} characters or fewer for the description.`;
  }

  let memberLimit: number | undefined;
  if (limitText !== "") {
    const parsed = /^\d+$/.test(limitText) ? Number(limitText) : NaN;
    if (!Number.isInteger(parsed) || parsed < 1) {
      errors.memberLimit = "Enter a whole number of 1 or more, or leave it empty for no limit.";
    } else if (parsed > MAX_MEMBER_LIMIT) {
      errors.memberLimit = "That limit is too large. Leave it empty for no limit.";
    } else if (options.memberCount !== undefined && parsed < options.memberCount) {
      errors.memberLimit = `The limit can't be lower than the ${seats(options.memberCount)}.`;
    } else {
      memberLimit = parsed;
    }
  }

  if (Object.keys(errors).length > 0) return { errors };
  return {
    values: {
      name,
      description: description === "" ? undefined : description,
      organizationType: input.organizationType,
      memberLimit,
      isPublic: input.isPublic,
      ...(input.color === undefined ? {} : { color: input.color }),
    },
  };
}

export type OrganizationChanges = {
  name?: string;
  description?: string | null;
  organizationType?: OrganizationType;
  isPublic?: boolean;
  memberLimit?: number | null;
  color?: string;
};

// What to send to change an organization into what the form now holds: only the fields that
// differ. An emptied description or member limit becomes null, which clears it. Empty means nothing
// changed.
export function changesFrom(current: Organization, next: OrganizationValues) {
  const changes: OrganizationChanges = {};
  if (next.name !== current.name) changes.name = next.name;
  if (next.description !== (current.description ?? undefined)) {
    changes.description = next.description ?? null;
  }
  if (next.organizationType !== current.organizationType) {
    changes.organizationType = next.organizationType;
  }
  if (next.isPublic !== current.isPublic) changes.isPublic = next.isPublic;
  if (next.memberLimit !== (current.memberLimit ?? undefined)) {
    changes.memberLimit = next.memberLimit ?? null;
  }
  // Leaving the colour as shown keeps an automatic one automatic.
  if (next.color !== undefined && next.color !== shownColor(current)) changes.color = next.color;
  return changes;
}

// "3 members", or "3 of 25 members" when there is a limit. Invited members count, as they do for
// the limit.
export function membersLabel(organization: { memberCount: number; memberLimit: number | null }) {
  const noun =
    organization.memberCount === 1 && organization.memberLimit === null ? "member" : "members";
  return organization.memberLimit === null
    ? `${organization.memberCount} ${noun}`
    : `${organization.memberCount} of ${organization.memberLimit} ${noun}`;
}

export function typeLabel(type: OrganizationType) {
  return type === "educational" ? "Educational" : "Standard";
}
