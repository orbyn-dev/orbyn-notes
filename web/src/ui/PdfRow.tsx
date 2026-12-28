import { useLayoutEffect, useRef, useState } from "react";
import { isDesktop } from "../desktop/window";
import { FileStoreError } from "../files/store";
import type { Material, NotesLibrary } from "../library/contracts";
import type { MaterialEdit } from "./MaterialDialog";
import { Download, FileText, Pencil, Trash2 } from "./icons";
import { Menu } from "./Menu";

function filename(title: string) {
  const stem = title.trim().replace(/\.pdf$/i, "").replace(/[^\p{L}\p{M}\p{N} _()-]/gu, "-")
    .slice(0, 60).replace(/[\uD800-\uDBFF]$/, "").trim() || "Document";
  return (/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i.test(stem) ? "_" : "") + stem + ".pdf";
}

function size(bytes: number) {
  return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.ceil(bytes / 1024) + " KB";
}

export function pdfFileMessage(reason: unknown) {
  const code = reason instanceof FileStoreError && reason.code;
  return code === "missing" ? "This PDF is not on this device or the browser cleared it." :
    code === "unreadable" ? "We can’t read this PDF." :
    code === "storage_blocked" ? "File storage is blocked on this device." : null;
}

export function usePdfActions(item: Extract<Material, { kind: "pdf" }>,
  library: Pick<NotesLibrary, "readPdf">, modify: (deleting?: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    setBusy(false);
    setError("");
    return () => active.current?.abort();
  }, [library, item.id]);

  async function save() {
    if (busy) return;
    active.current?.abort();
    const controller = active.current = new AbortController();
    const { signal } = controller;
    setBusy(true);
    setError("");
    try {
      const bytes = await library.readPdf(item.id, signal);
      try {
        if (signal.aborted) return;
        const a = document.createElement("a");
        a.download = filename(item.title);
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
        const release = () => {
          signal.removeEventListener("abort", release);
          clearTimeout(timer);
          URL.revokeObjectURL(url);
        };
        const timer = setTimeout(release, 1000);
        signal.addEventListener("abort", release);
        a.href = url;
        a.click();
      } finally { bytes.fill(0); }
    } catch (reason) {
      if (signal.aborted) return;
      setError(pdfFileMessage(reason) ?? "Couldn’t save a copy. Try again.");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  // The native save_export command rejects .pdf.
  const copy = !isDesktop() && { label: "Save a copy", icon: <Download />, onSelect: save, disabled: busy };
  const menu = <Menu label={"More for " + item.title} actions={[
    ...(copy ? [copy] : []),
    { label: "Edit", icon: <Pencil />, onSelect: () => modify() },
    { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => modify(true) },
  ]} />;
  const notice = <>
    <span role="status">{busy && "Preparing copy…"}</span>
    {error && <div role="alert">{error}</div>}
  </>;
  return { copy, busy, save, menu, notice };
}

// design: notes-subjects/subject-materials
// design: notes-subjects/subject-materials-phone
// design: notes-subjects/subject-pdf-unreadable
export function PdfRow({ item, library, edit, open }: {
  item: Extract<Material, { kind: "pdf" }>;
  library: Pick<NotesLibrary, "readPdf">;
  open(): void;
  edit(value: MaterialEdit): void;
}) {
  const modify = (deleting = false) => edit({ kind: "pdf", item, deleting });
  const { copy, busy, save, menu, notice } = usePdfActions(item, library, modify);
  return <>
    <div className="sv-row">
      <FileText />
      <button className="sv-note" id={"pdf-" + item.id} onClick={open} aria-label={"Open " + item.title}>
        <strong>{item.title}</strong><small>{size(item.size)}{item.note.trim() && " · Has notes"}</small>
      </button>
      {copy && <button aria-disabled={busy} aria-label={copy.label} onClick={save}>{copy.icon}<span className="sv-copy">{copy.label}</span></button>}
      <button aria-label={"Delete " + item.title} onClick={() => modify(true)}><Trash2 /></button>
      {menu}
    </div>
    {notice}
  </>;
}
