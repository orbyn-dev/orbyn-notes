import type { WorkspaceEntry } from "../workspaces/catalog";

/**
 * The login name a password manager files a Journal passphrase under. Every
 * workspace's Journal and the account share one origin, so each needs its own.
 * The ID's tail is used because its start may only be a timestamp.
 */
export function journalCredentialName(
  workspaceId: string,
  workspaces: readonly WorkspaceEntry[] | undefined,
): string {
  const name = workspaces?.find((item) => item.id === workspaceId)?.name;
  const tail = workspaceId.slice(-4);
  return name ? `Journal · ${name} (${tail})` : `Journal (${tail})`;
}
