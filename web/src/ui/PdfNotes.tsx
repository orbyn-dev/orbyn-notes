import { useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { trackOperation } from "../desktop/closeGuard";
import { CLOCK_BEHIND, ClockBehindError } from "../data/stage";
import { LibraryConflictError, type LibrarySnapshot, type Material, type NotesLibrary } from "../library/contracts";
import { LIBRARY_LIMITS } from "../library/validation";
import { FileText, Quote } from "./icons";
import "../styles/pdf-notes.css";

export type PdfNotesHandle = { flush(): Promise<boolean> };
export type PdfNotesStatus = "saved" | "saving" | "unsaved";
type Props = {
  ref?: React.Ref<PdfNotesHandle>;
  item: Extract<Material, { kind: "pdf" }>;
  snapshot: LibrarySnapshot;
  library: Pick<NotesLibrary, "read" | "updateMaterial">;
  onSnapshot(snapshot: LibrarySnapshot): void;
  page: number;
  pages: number | null;
  quote(): string;
  canQuote: boolean;
  onPage(page: number): void;
  onStatus(status: PdfNotesStatus): void;
  onDetached?(text: string): void;
  onDirty?(dirty: boolean): void;
};
const limit = LIBRARY_LIMITS.materialNote;
const unavailable = "This PDF is unavailable. Copy your notes before leaving.";
export function CopyNotes({ text, close }: { text: string; close?: () => void }) {
  const [result, setResult] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Copied");
    } catch { setResult("Couldn’t copy. Select and copy the text manually."); }
  }
  return <>
    <button type="button" onClick={copy}>Copy</button>
    <span role="status">{result}</span>
    {close && result === "Copied" && <button type="button" onClick={close}>Close</button>}
  </>;
}
type View = { text: string; status: PdfNotesStatus; error?: string; conflict?: boolean };

// One writer per mounted PDF. Keep the merge base separate from both the
// latest library snapshot and the draft, which can change during any await.
function writer(initial: Props, render: (view: View) => void) {
  let props = initial, latest = props.snapshot;
  const { id, subjectId } = props.item;
  const { epoch } = latest.token;
  let base = props.item.note, text = base;
  let timer: number | undefined, pending: Promise<boolean> | undefined;
  let status: PdfNotesStatus = "saved", mounted = false;

  function current() {
    return latest.materials.find(m => m.kind === "pdf" && m.id === id && m.subjectId === subjectId);
  }
  function report(next: PdfNotesStatus, error?: string, conflict = false) {
    if (!mounted) return;
    render({ text, status: next, error, conflict });
    if (status !== next) {
      status = next;
      props.onDirty?.(next !== "saved");
      props.onStatus(next);
    }
  }
  function accept(snapshot: LibrarySnapshot) {
    if (snapshot.token.epoch !== epoch) throw new Error("Library changed");
    if (snapshot.token.revision >= latest.token.revision) latest = snapshot;
  }
  function refresh(next: Props) {
    const previous = props.snapshot;
    props = next;
    if (next.snapshot === previous || next.snapshot === latest) return;
    accept(next.snapshot);
    const pdf = current();
    if (pending) return;
    if (!pdf) {
      if (status !== "saved") report("unsaved", unavailable);
      return;
    }
    if (status === "saved" || pdf.note === text) {
      if (base !== pdf.note || text !== pdf.note) {
        base = text = pdf.note;
        report("saved");
      }
    } else if (pdf.note !== base) conflict();
  }
  function conflict() {
    window.clearTimeout(timer);
    report("unsaved", "These notes changed elsewhere.", true);
    return false;
  }
  async function reread() {
    const read = await props.library.read();
    if (read.mode !== "ready") throw new Error("Library unavailable");
    accept(read.snapshot);
  }
  async function save() {
    let retried = false;
    try {
      if (!current()) await reread();
      while (true) {
        const pdf = current();
        if (!pdf) {
          report("unsaved", unavailable);
          if (mounted) props.onSnapshot(latest);
          return false;
        }
        if (pdf.note === text) {
          base = text;
          if (latest !== props.snapshot) props.onSnapshot(latest);
          report("saved");
          return true;
        }
        if (pdf.note !== base) return conflict();
        const note = text;
        try {
          const result = await props.library.updateMaterial(id, {
            kind: "pdf", subjectId, title: pdf.title, topicId: pdf.topicId, note,
          }, latest.token, crypto.randomUUID());
          accept(result.snapshot);
          base = note;
          retried = false;
        } catch (error) {
          if (!(error instanceof LibraryConflictError)) throw error;
          await reread();
          if (retried && current()?.note === base && text !== base) throw error;
          retried = true;
        }
      }
    } catch (error) {
      report("unsaved", error instanceof ClockBehindError ? CLOCK_BEHIND : "Couldn’t save these notes.");
      return false;
    }
  }
  function flush(): Promise<boolean> {
    window.clearTimeout(timer);
    if (pending) return pending;
    if (status === "saved") return Promise.resolve(true);
    const pdf = current();
    if (pdf && pdf.note !== base && pdf.note !== text) return Promise.resolve(conflict());
    report("saving");
    // Assign pending before save can finish synchronously.
    pending = trackOperation(() => Promise.resolve().then(save)).catch(() => {
      report("unsaved", "Couldn’t save these notes.");
      return false;
    }).finally(() => { pending = undefined; });
    return pending;
  }
  function edit(value: string) {
    text = value;
    window.clearTimeout(timer);
    if (pending) return report("saving");
    const pdf = current();
    if (pdf && pdf.note !== base && pdf.note !== text) return conflict();
    if (pdf?.note === text) {
      base = text;
      return report("saved");
    }
    report("saving");
    timer = window.setTimeout(flush, 800);
  }
  function resolve(keep: boolean) {
    const pdf = current();
    if (!pdf) return;
    base = pdf.note;
    if (!keep) {
      text = base;
      return report("saved");
    }
    void flush();
  }
  function mount() {
    mounted = true;
    props.onStatus(status);
    function leaving() { void flush(); }
    function visibility() { if (document.hidden) leaving(); }
    // Blur can start a write between pointerdown and click. Let the normal
    // navigation guards run once that write has settled.
    async function navigate(event: MouseEvent) {
      if (status !== "saving" || !(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLButtonElement>("#notes-sidebar button.nav");
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      if (await flush() && mounted && button.isConnected) button.click();
    }
    document.addEventListener("click", navigate, true);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("beforeunload", leaving);
    return () => {
      document.removeEventListener("click", navigate, true);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("beforeunload", leaving);
      mounted = false;
      if (status !== "saved") {
        // Save first. Hand the text to the subject page only when that fails.
        const { onDetached, onDirty } = props;
        void flush().then(ok => {
          if (mounted) return;
          if (ok) onDirty?.(false);
          else onDetached?.(text);
        });
      }
    };
  }
  return { mount, refresh, edit, resolve, flush };
}

// design: notes-subjects/subject-pdf
// design: notes-subjects/subject-pdf-phone
export function PdfNotes(props: Props) {
  return <Pane key={JSON.stringify([props.snapshot.token.epoch, props.item.subjectId, props.item.id])} {...props} />;
}

function Pane(props: Props) {
  const { page, pages, canQuote, quote, onPage } = props;
  const field = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);
  const [view, render] = useState<View>({ text: props.item.note, status: "saved" });
  const [draft] = useState(() => writer(props, render));
  const [overflow, warn] = useState(false);
  useLayoutEffect(draft.mount, [draft]);
  useLayoutEffect(() => draft.refresh(props));
  useLayoutEffect(() => {
    if (caret.current === null) return;
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [view]);
  useImperativeHandle(props.ref, () => draft, [draft]);

  const { text, status, error, conflict } = view;
  const links = new Set(Array.from(text.matchAll(/\bPage (\d+)\b/g), m => Number(m[1]))
    .filter(n => n > 0 && n <= (pages ?? 0)));
  function change(value: string) {
    warn(value.length > limit);
    if (value.length <= limit) draft.edit(value);
  }
  function insert(quoted: boolean) {
    const input = field.current!;
    const selection = quoted ? quote().trim().replace(/\r\n?/g, "\n") : "";
    if (quoted && !selection) return;
    const left = text.slice(0, input.selectionStart), right = text.slice(input.selectionEnd);
    const prefix = left && !left.endsWith("\n") ? left + "\n" : left;
    const line = prefix + `Page ${page}: ` + (quoted ? `“${selection}”` : "");
    const value = line + (right && !right.startsWith("\n") ? "\n" : "") + right;
    if (value.length <= limit) caret.current = line.length;
    change(value);
    input.focus();
  }
  function recover(keep: boolean) {
    warn(false);
    field.current?.focus();
    if (conflict || !keep) draft.resolve(keep);
    else void draft.flush();
  }
  const valid = page > 0 && page <= (pages ?? 0);
  return <div className="pdf-notes" onBlur={e => {
    if (status === "saving" && !e.currentTarget.contains(e.relatedTarget)) void draft.flush();
  }}>
    <div className="pdf-notes-tools">
      <button type="button" disabled={!canQuote || !valid} onMouseDown={e => e.preventDefault()}
        onClick={() => insert(true)}><Quote size={13} />Quote in notes</button>
      <button type="button" disabled={!valid} onClick={() => insert(false)}><FileText size={13} />Page link</button>
    </div>
    <h5>Reading notes</h5>
    {!!links.size && <div className="pdf-notes-links">
      {[...links].map(n => <button key={n} type="button" onClick={() => onPage(n)}>
        <FileText size={12} />Page {n}
      </button>)}
    </div>}
    <textarea ref={field} aria-label="Notes on this PDF" maxLength={limit} value={text}
      onChange={e => change(e.target.value)}
      onPaste={e => {
        const { selectionStart, selectionEnd } = e.currentTarget;
        if (text.length - selectionEnd + selectionStart + e.clipboardData.getData("text/plain").length > limit) {
          e.preventDefault();
          warn(true);
        }
      }} />
    <div role="status">{overflow ? `That won’t fit. Limit of ${limit} characters. ` : ""}
      {text.length >= limit - 200 && `${text.length} / ${limit}`}</div>
    {error && <div role="alert">{error}{" "}
      <button type="button" onClick={() => recover(true)}>{conflict ? "Keep mine" : "Retry"}</button>
      {!conflict && <><CopyNotes text={text} />
        <button type="button" onClick={() => recover(false)}>Discard changes</button></>}
      {conflict && <button type="button" onClick={() => recover(false)}>Load the other version</button>}
    </div>}
  </div>;
}
