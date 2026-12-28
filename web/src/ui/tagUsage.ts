import type { LibrarySnapshot } from "../library/contracts";

/** How many live notes carry a tag, and when they were last edited. */
export type TagUsage = {
  count: number;
  /**
   * The latest `updatedAt` of those notes, -Infinity when the tag has no
   * notes, and NaN when one of them carries no usable date.
   */
  last: number;
};
/** Tag id to usage. Tags without notes are absent. */
export type TagUsageIndex = Map<string, TagUsage>;

/**
 * Counts the live notes per tag in one pass over the snapshot. The Tags page
 * keeps the result for as long as the snapshot is unchanged.
 */
export function buildTagUsageIndex(snapshot: LibrarySnapshot): TagUsageIndex {
  // A note carries a tag when any of its metadata rows lists it, so the rows
  // of a note are unioned first and each note counts once per tag.
  const tagsByNote = new Map<string, Set<string>>();
  for (const meta of snapshot.metadata) {
    let ids = tagsByNote.get(meta.noteId);
    if (!ids) {
      ids = new Set<string>();
      tagsByNote.set(meta.noteId, ids);
    }
    for (const id of meta.tagIds) ids.add(id);
  }
  const index: TagUsageIndex = new Map();
  for (const note of snapshot.notes) {
    if (note.trashedAt) continue;
    const ids = tagsByNote.get(note.id);
    if (!ids) continue;
    for (const id of ids) {
      const usage = index.get(id);
      const last = Math.max(
        usage ? usage.last : -Infinity,
        Date.parse(note.updatedAt),
      );
      if (usage) {
        usage.count += 1;
        usage.last = last;
      } else {
        index.set(id, { count: 1, last });
      }
    }
  }
  return index;
}
