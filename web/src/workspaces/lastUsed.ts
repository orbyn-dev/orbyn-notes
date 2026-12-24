const KEY = "orbyn-notes.workspace.";

/** Holds a random workspace ID only. Names stay in encrypted storage. */
export function lastWorkspace(ownerId: string): string | null {
  try {
    return localStorage.getItem(KEY + ownerId);
  } catch {
    return null;
  }
}
export function rememberWorkspace(ownerId: string, id: string): boolean {
  try {
    localStorage.setItem(KEY + ownerId, id);
    return true;
  } catch {
    return false;
  }
}
