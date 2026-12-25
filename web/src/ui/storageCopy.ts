// Keep storage guidance tied to the actual runtime, without implying sync or backup.
const browserCopy = {
  entry: "Encrypted notes in this browser.",
  account: "Your Orbyn account, one browser at a time.",
  warning: "This beta does not sync. Clearing browser data removes your notes. Export a copy to keep them.",
  approvalHeading: "This browser needs approval before Notes can open.",
  approvalHelp: "Approve this browser from a trusted device.",
  saved: "Saved in this browser",
  encryptedHelp: "Notes stay encrypted in this browser. This beta does not sync.",
  offline: "You’re offline. Notes still save in this browser. This beta does not sync.",
  signOut: "Your encrypted notes stay in this browser. Sign in to the same account in this browser to open them again. They are not backed up or synced.",
  eraseTitle: "Erase notes from this browser?",
  eraseLabel: "Erase this browser",
  exportWarning: "Local only. Clearing browser data removes your notes. Export a copy first.",
  openingError: "Notes needs working browser storage and encryption. Nothing was opened or changed. Try another browser or allow this site to store data.",
};

const desktopCopy: typeof browserCopy = {
  entry: "Encrypted notes in this app on this device.",
  account: "Your Orbyn account, on this device.",
  warning: "This beta does not sync. Clearing this app’s data removes your notes. Export a copy to keep them.",
  approvalHeading: "This app needs approval before Notes can open.",
  approvalHelp: "Approve this app from a trusted device.",
  saved: "Saved on this device",
  encryptedHelp: "Notes stay encrypted in this app on this device. This beta does not sync.",
  offline: "You’re offline. Notes still save in this app on this device. This beta does not sync.",
  signOut: "Your encrypted notes stay in this app on this device. Sign in to the same account in this app to open them again. They are not backed up or synced.",
  // The desktop step names the open workspace instead: see workspaces/eraseCopy.ts.
  eraseTitle: "Erase everything in this workspace?",
  eraseLabel: "Erase this workspace",
  exportWarning: "Local only. Clearing this app’s data removes your notes. Export a copy first.",
  openingError: "Notes needs working app storage and encryption. Nothing was opened or changed. Try reopening Notes and check that this app can store data on this device.",
};

export type StorageMode = "local-only" | "account-sync-test";

export function storageCopy(desktop: boolean, mode: StorageMode = "local-only") {
  const copy = desktop ? desktopCopy : browserCopy;
  if (mode === "local-only") return copy;
  const place = desktop ? "this app on this device" : "this browser";
  return {
    ...copy,
    entry: `${copy.entry} Account sync test.`,
    account: "Your Orbyn account · account sync test.",
    warning: "Development sync test. After sign-in and device approval, existing and new notes may sync with your account. Journal, Study, Clips, pins and version history stay local. Export a copy before testing.",
    encryptedHelp: `Notes save encrypted in ${place} and can sync with your account in this test. Export a copy before clearing ${desktop ? "app" : "browser"} data.`,
    offline: `You’re offline. Notes still save in ${place}. Account sync is unavailable while offline.`,
    signOut: `Signing out pauses account sync on this device. Your encrypted notes stay in ${place}. Copies already uploaded remain with your account. Export a copy before clearing ${desktop ? "app" : "browser"} data.`,
    exportWarning: `Export a copy before clearing ${desktop ? "app" : "browser"} data. Journal, Study, Clips, pins and version history stay local. This sync test is not a backup.`,
  };
}
