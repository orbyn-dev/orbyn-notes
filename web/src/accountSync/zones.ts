/** Zone names of account sync. The server sees these names, so they carry only random IDs. */
export const SPACES_ZONE = "notes-spaces";
/** Notes and tags, Study, Clips, Journal. */
export type ContentKind = "w" | "s" | "c" | "j";

const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CONTENT = new RegExp(`^notes-([wscj]):(${ID})$`);

export function contentZone(kind: ContentKind, workspaceId: string): string {
  const zone = `notes-${kind}:${workspaceId}`;
  if (!CONTENT.test(zone)) throw new Error("Invalid workspace ID.");
  return zone;
}

export function parseZone(
  zone: string,
): { kind: "spaces" } | { kind: ContentKind; workspaceId: string } | null {
  if (zone === SPACES_ZONE) return { kind: "spaces" };
  const match = CONTENT.exec(zone);
  return match
    ? { kind: match[1] as ContentKind, workspaceId: match[2]! }
    : null;
}
