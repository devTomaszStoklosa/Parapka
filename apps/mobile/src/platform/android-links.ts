import { parseInvitationLink } from "../pairing/invitation-link";

export const APP_URL = "parapka://app";

export function androidInvitation(url: string | null): string | null {
  if (!url?.startsWith(APP_URL + "/pair#") || url.length > 4096) return null;
  return parseInvitationLink(url);
}
