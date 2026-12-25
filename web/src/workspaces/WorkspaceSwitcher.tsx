import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Check, Pencil, Plus } from "../ui/icons";
import { SwitchBlocked, type WorkspaceControls } from "./controls";
import "./workspaces.css";

/** A normal switch is quicker than this and shows nothing. */
export const OPENING_DELAY = 400;
type Form = "create" | "rename";
type Problem = { text: string; blocked: boolean };

const currentName = (controls: WorkspaceControls) =>
  controls.items.find((item) => item.id === controls.currentId)?.name ?? "";
const nameProblem = (error: unknown) =>
  error instanceof Error && error.name === "WorkspaceError"
    ? error.message
    : "Workspaces can’t be changed right now. Your notes were not changed.";

export function WorkspaceTile({ name }: { name: string }) {
  const first = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name)[Symbol.iterator]().next().value;
  return <span className="ws-tile" aria-hidden="true">{first?.segment.toLocaleUpperCase()}</span>;
}

/**
 * Lives with the profile button, not the menu, so a switch that fails after
 * the menu was closed is still reported.
 */
export function useWorkspaceSwitcher(
  controls: WorkspaceControls | undefined,
  { open, close, onNotice, onSwitching }: {
    open: boolean;
    close: () => void;
    onNotice: (notice: string) => void;
    /** The name being opened, or null when the switch did not happen. */
    onSwitching: (name: string | null) => void;
  },
) {
  const [form, setForm] = useState<Form | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [formError, setFormError] = useState("");
  const busy = useRef(false);
  const isOpen = useRef(open);
  isOpen.current = open;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!open) { setForm(null); setFormError(""); setProblem(null); }
  }, [open]);

  async function openWorkspace(id: string, name: string) {
    if (!controls) return;
    const from = currentName(controls);
    setProblem(null);
    const timer = setTimeout(() => setOpening(id), OPENING_DELAY);
    onSwitching(name);
    try {
      await controls.switchTo(id);
      if (mounted.current) close();
    } catch (error) {
      onSwitching(null);
      if (!mounted.current) return;
      const blocked = error instanceof SwitchBlocked;
      const text = blocked ? error.message : `Couldn’t open ${name}. You’re still in ${from}.`;
      if (isOpen.current) setProblem({ text, blocked });
      else onNotice(text);
    } finally {
      clearTimeout(timer);
      setOpening(null);
    }
  }
  async function exclusively(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    try { await action(); } finally { busy.current = false; }
  }
  return {
    controls, form, opening, problem, formError,
    showForm(next: Form | null) {
      if (busy.current) return;
      setFormError("");
      setProblem(null);
      setForm(next);
    },
    choose(id: string, name: string) {
      if (id === controls?.currentId) { if (!busy.current) close(); return; }
      void exclusively(() => openWorkspace(id, name));
    },
    submit(name: string) {
      void exclusively(async () => {
        if (!controls || !form) return;
        setFormError("");
        let entry;
        try {
          if (form === "create") entry = await controls.create(name);
          else await controls.rename(controls.currentId, name);
        } catch (error) {
          if (!mounted.current) return;
          if (isOpen.current) setFormError(nameProblem(error));
          else onNotice(nameProblem(error));
          return;
        }
        setForm(null);
        if (entry) await openWorkspace(entry.id, entry.name);
      });
    },
  };
}
type Switcher = ReturnType<typeof useWorkspaceSwitcher>;

function NameForm({ kind, initial, error, onSubmit, onCancel }: {
  kind: Form; initial: string; error: string; onSubmit: (name: string) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  useEffect(() => { if (error) input.current?.focus(); }, [error]);
  const submit = (event: FormEvent) => { event.preventDefault(); onSubmit(name); };
  return <form className="ws-form" onSubmit={submit}>
    <label htmlFor="ws-field">{kind === "create" ? "Workspace name" : "Rename workspace"}</label>
    <input id="ws-field" ref={input} type="text" autoComplete="off" value={name} onChange={event => setName(event.target.value)}
      aria-invalid={!!error || undefined} aria-describedby={error ? "ws-error" : undefined} />
    {error && <p id="ws-error" className="ws-message" role="alert">{error}</p>}
    <div className="ws-actions"><button type="button" onClick={onCancel}>Cancel</button><button type="submit" className="ws-save">{kind === "create" ? "Create" : "Save"}</button></div>
  </form>;
}

export function WorkspaceList({ switcher }: { switcher: Switcher }) {
  const { controls, form, opening, problem, formError } = switcher;
  const pencil = useRef<HTMLButtonElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const last = useRef<Form | null>(null);
  // The row that a closed name field replaced takes the focus back.
  useLayoutEffect(() => {
    if (!form && last.current) (last.current === "create" ? add : pencil).current?.focus();
    last.current = form;
  }, [form]);
  if (!controls) return null;
  const nameForm = (kind: Form, initial: string) => <NameForm kind={kind} initial={initial} error={formError} onSubmit={switcher.submit} onCancel={() => switcher.showForm(null)} />;
  return <>
    <div className="ws-head"><span id="ws-label">Workspaces</span><span>On this device only</span></div>
    <div className="ws-list" role="group" aria-labelledby="ws-label" aria-busy={opening !== null || undefined}>
      {controls.items.map(({ id, name }) => {
        const active = id === controls.currentId;
        if (active && form === "rename") return <div key={id}>{nameForm("rename", name)}</div>;
        const settled = active && opening === null;
        return <div key={id} className={`ws-row${id === opening ? " is-opening" : ""}`} role="none">
          <button role="menuitemradio" className="ws-open" aria-checked={active} data-current-workspace={active || undefined} title={name} onClick={() => switcher.choose(id, name)}>
            <WorkspaceTile name={name} /><span className="ws-name">{name}</span>
            {settled && <Check size={15} />}{id === opening && <span className="ws-state">Opening…</span>}
          </button>
          {settled && <button ref={pencil} role="menuitem" className="ws-rename" aria-label={`Rename ${name}`} onClick={() => switcher.showForm("rename")}><Pencil size={15} /></button>}
        </div>;
      })}
    </div>
    {problem && <p className={`ws-message${problem.blocked ? " blocked" : ""}`} role="alert">{problem.text}</p>}
    {form === "create" ? nameForm("create", "") : <button ref={add} role="menuitem" onClick={() => switcher.showForm("create")}><Plus size={16} />New workspace</button>}
    <div className="profile-divider" />
  </>;
}
