const KEY = "orbyn-notes.workspace.";

/** Holds a random workspace ID only. Names stay in encrypted storage. */
export function lastWorkspace(ownerId: string): string | null {
  // Only a missing entry selects the first workspace. A failed read must stop both windows.
  return localStorage.getItem(KEY + ownerId);
}
export function rememberWorkspace(ownerId: string, id: string): boolean {
  try {
    // No entry means the first workspace, and removing one works when storage is full.
    if (id === ownerId) localStorage.removeItem(KEY + ownerId);
    else localStorage.setItem(KEY + ownerId, id);
    return true;
  } catch {
    return false;
  }
}
