import { Share } from "react-native";

import { APP_SCHEME } from "@/lib/app-link";

const INVITE_PREFIX = `${APP_SCHEME}://invites/`;

// What a shared invite link holds. Links outlive app versions, so don't change this format.
export function inviteLink(token: string) {
  return `${INVITE_PREFIX}${encodeURIComponent(token)}`;
}

// The app's own page for an invite.
export function invitePath(token: string) {
  return `/invites/${encodeURIComponent(token)}`;
}

// Reads what someone typed or pasted: a code, or a whole invite link. Messaging apps often don't make
// our links tappable, so people may paste one. Returns the code as it is stored, or "" if nothing
// useful was given.
export function readInviteCode(typed: string) {
  const trimmed = typed.trim();
  const code = trimmed.startsWith(INVITE_PREFIX) ? trimmed.slice(INVITE_PREFIX.length) : trimmed;
  return code.replace(/[\s-]/g, "").toUpperCase();
}

// Includes the code as well as the link, for apps that don't make the link tappable. Sharing isn't
// available everywhere (the web, for one), so callers need to show the code some other way if this
// throws. A class invite says which class.
export function shareInvite(token: string, invitation = "Join us on Harvest Tracker") {
  return Share.share({
    message: `${invitation}: ${inviteLink(token)}\n\nOr enter this code in the app: ${token}`,
  });
}
