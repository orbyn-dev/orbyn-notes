import type { WorkspaceEntry } from "./catalog";

export type WorkspaceControls = {
  currentId: string;
  items: readonly WorkspaceEntry[];
  /** Rejects, with the current workspace still open, when it cannot switch. */
  switchTo(id: string): Promise<void>;
  create(name: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
};
