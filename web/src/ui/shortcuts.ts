export const isApple = () => /Mac|iPhone|iPad/.test(navigator.platform);
export function shortcutLabel(key: string, shift = false): string {
  return isApple() ? `${shift ? "\u21e7" : ""}\u2318${key}` : `Ctrl ${shift ? "Shift " : ""}${key}`;
}
export function hasPrimaryModifier(event: KeyboardEvent): boolean {
  return isApple() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

export function hasWorkspaceModifier(event: KeyboardEvent, desktop: boolean): boolean {
  return desktop ? hasPrimaryModifier(event) : event.ctrlKey || event.metaKey;
}
