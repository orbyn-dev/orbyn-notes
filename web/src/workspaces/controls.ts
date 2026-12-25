import type { WorkspaceEntry } from "./catalog";

export type WorkspaceControls = {
  currentId: string;
  items: readonly WorkspaceEntry[];
  /** Rejects, with the current workspace still open, when it cannot switch. */
  switchTo(id: string): Promise<void>;
  /** Adds the workspace without opening it. */
  create(name: string): Promise<WorkspaceEntry>;
  rename(id: string, name: string): Promise<void>;
};

/** The person must finish something first; the message says what. */
export class SwitchBlocked extends Error {}
