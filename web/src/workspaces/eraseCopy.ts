import type { WorkspaceControls } from "./controls";

// design: notes/notes-ws-erase
/** Erase empties only the open workspace, so the desktop step names it and says what stays. */
export function eraseCopy(workspaces: WorkspaceControls | null | undefined) {
  const name = workspaces?.items.find((item) => item.id === workspaces.currentId)?.name;
  return {
    title: name ? `Erase everything in “${name}”?` : "Erase everything in this workspace?",
    // Without a readable list there may still be others, so never suggest that all of them go.
    stays: workspaces?.items.length === 1
      ? "The workspace name stays on this device."
      : "Your other workspaces and all workspace names stay on this device.",
  };
}
