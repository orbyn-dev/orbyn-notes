import { useEffect, useRef, useState, type RefObject } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openQuickNote } from "./capture";
import type { DesktopProfile } from "./DesktopShell";
import { ChevronDown, Laptop, User, LogOut, Settings, Note, X } from "../ui/icons";
import { hasPrimaryModifier, isApple, shortcutLabel } from "../ui/shortcuts";

export function ProfileMenu({ profile, buttonRef, openSettings, onNotice }: { profile: DesktopProfile; buttonRef: RefObject<HTMLButtonElement | null>; openSettings: () => void; onNotice: (notice: string) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); buttonRef.current?.focus(); }
      else if (hasPrimaryModifier(event) && !event.altKey && ["n", "k", ","].includes(event.key.toLowerCase())) setOpen(false);
    };
    const focus = (event: FocusEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"], [role="menuitemradio"]')?.focus();
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", key, true); document.addEventListener("focusin", focus);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key, true); document.removeEventListener("focusin", focus); };
  }, [open, buttonRef]);
  const run = (action: () => void) => { buttonRef.current?.focus(); setOpen(false); action(); };
  return <div className="desktop-profile-anchor" ref={root}>
    <button ref={buttonRef} className="desktop-chrome desktop-profile-button" aria-label="Profile menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}><span className={`profile-avatar ${profile.kind}`}>{profile.kind === "local" ? <Laptop size={15} /> : profile.initial}</span><span className="profile-kind">{profile.kind === "local" ? "Local" : "Account"}</span><ChevronDown size={13} /></button>
    {open && <div className="action-menu desktop-profile-menu" role="menu" aria-label="Profile menu" onKeyDown={event => {
      if (["ArrowLeft", "ArrowRight"].includes(event.key) && (event.target as HTMLElement).getAttribute("role") === "menuitemradio") {
        event.preventDefault();
        const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
        const index = radios.indexOf(event.target as HTMLButtonElement);
        radios[(index + (event.key === "ArrowRight" ? 1 : -1) + radios.length) % radios.length]?.focus();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      event.preventDefault(); const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"], [role="menuitemradio"]')); const index = items.indexOf(document.activeElement as HTMLButtonElement);
      items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : event.key === "ArrowDown" ? (index + 1) % items.length : (index - 1 + items.length) % items.length]?.focus();
    }}>
      <div className="profile-identity"><span className={`profile-avatar ${profile.kind}`}>{profile.kind === "local" ? <Laptop size={18} /> : profile.initial}</span><div><strong title={profile.label}>{profile.label}</strong><small>{profile.status}</small></div></div>
      {profile.kind === "local" && <button role="menuitem" onClick={() => run(profile.signOut)}><User size={16} />Sign in</button>}
      <div className="profile-divider" />
      <div className="profile-theme-row"><span className="profile-theme-label">Theme</span><div className="profile-theme-options" role="group" aria-label="Theme">{(["system", "light", "dark", "dim"] as const).map(theme => <button key={theme} role="menuitemradio" aria-checked={profile.theme === theme} onClick={() => profile.setTheme(theme)}>{theme[0]!.toUpperCase() + theme.slice(1)}</button>)}</div></div>
      <button role="menuitem" onClick={() => run(() => { void openQuickNote().catch(() => onNotice("Quick note could not open. Try again.")); })}><Note size={16} />Quick note <kbd data-apple={isApple()}>{shortcutLabel("N", true)}</kbd></button>
      <button role="menuitem" onClick={() => run(openSettings)}><Settings size={16} />Settings <kbd data-apple={isApple()}>{shortcutLabel(",")}</kbd></button>
      <div className="profile-divider" />
      {profile.kind === "account" && <button role="menuitem" onClick={() => run(profile.signOut)}><LogOut size={16} />Sign out</button>}
      <button role="menuitem" onClick={() => run(() => { void invoke("capture_quit").catch(() => onNotice("Notes could not quit. Try again.")); })}><X size={16} />Quit Notes</button>
    </div>}
  </div>;
}
