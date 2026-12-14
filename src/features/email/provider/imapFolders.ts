import {
  IMAP_INBOX_FOLDER,
  IMAP_SENT_FOLDER_NAMES,
  IMAP_TRASH_FOLDER_NAMES,
} from "@/constants/email";

export interface ListedImapFolder {
  name: string;
  attributes: readonly string[];
}

export interface ImapFolderRoles {
  inbox: string;
  sent: string | null;
  trash: string | null;
}

function lastSegment(name: string): string {
  const parts = name.split("/");
  return parts[parts.length - 1] ?? "";
}

function bySpecialUse(listed: readonly ListedImapFolder[], attribute: string): string | null {
  for (const folder of listed) {
    if (folder.attributes.includes(attribute)) return folder.name;
  }
  return null;
}

function byName(listed: readonly ListedImapFolder[], candidates: readonly string[]): string | null {
  const lowered = candidates.map((c) => c.toLowerCase());
  for (const folder of listed) {
    const segment = lastSegment(folder.name).toLowerCase();
    if (lowered.includes(segment)) return folder.name;
  }
  return null;
}

export function resolveImapFolderRoles(listed: readonly ListedImapFolder[]): ImapFolderRoles {
  return {
    inbox: IMAP_INBOX_FOLDER,
    sent: bySpecialUse(listed, "\\Sent") ?? byName(listed, IMAP_SENT_FOLDER_NAMES),
    trash: bySpecialUse(listed, "\\Trash") ?? byName(listed, IMAP_TRASH_FOLDER_NAMES),
  };
}
