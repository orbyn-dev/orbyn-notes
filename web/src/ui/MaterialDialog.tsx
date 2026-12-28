import { FileStoreError } from "../files/store";
import { useLayoutEffect, useRef, useState } from "react";
import type { Note } from "../domain/contracts";
import { LibraryCapacityError, LibraryConflictError, type Material, type PdfInput, type MaterialInput, type Subject } from "../library/contracts";
import { LIBRARY_LIMITS as limits } from "../library/validation";
import { useLibraryAction } from "./libraryAction";
import { Dialog } from "./primitives";
import type { SubjectViewProps } from "./SubjectView";
import "../styles/subject-nav.css";

export type MaterialEdit = {
  kind: Material["kind"];
  item?: Material;
  deleting?: boolean;
  topicId?: string | null;
};

export function webAddress(value: string) {
  if (!/^https?:\/\/[^/?#]+/i.test(value) || /[\s\\\x00-\x1f\x7f]/.test(value) ||
      value.split(/[/?#]/)[2]?.includes("@")) return null;
  try { return new URL(value); } catch { return null; }
}

type Props = Pick<SubjectViewProps, "library" | "snapshot" | "onSnapshot"> & {
  subject: Subject;
  notes: Note[];
  edit: MaterialEdit;
  close(saved: boolean): void;
};

// design: notes-subjects/subjects-create
// design: notes-subjects/subjects-create-phone
// design: notes-subjects/subject-homework-item
// design: notes-subjects/subject-homework-item-phone
// design: notes-subjects/subject-storage-full
// design: notes-subjects/subject-storage-full-phone
// design: notes-subjects/subject-pdf-unreadable
// design: notes-subjects/subject-pdf-unreadable-phone
export function MaterialDialog({ library, snapshot, onSnapshot, subject, notes, edit, close }: Props) {
  const { kind, item, deleting } = edit;
  const action = useLibraryAction();
  const [problem, setProblem] = useState("");
  const [fileError, setFileError] = useState<FileStoreError["code"]>();
  const chooseAgain = fileError === "unreadable" || fileError === "not_pdf" || fileError === "too_large";
  const full = fileError === "storage_full";
  const [token, setToken] = useState(snapshot.token);
  const [topic, setTopic] = useState(item?.topicId ?? edit.topicId ?? "");
  const receipt = useRef<{
    id: string; input: MaterialInput; token: typeof token;
    pdf?: { fields: PdfInput; file: File };
  } | null>(null);
  const link = kind === "link";
  const addingPdf = kind === "pdf" && !item;
  const picker = useRef<HTMLInputElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const previousTitle = useRef("");
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  function cancel() {
    if (action.busy && !addingPdf) return;
    pending.current?.abort();
    close(false);
  }
  const noun = kind === "pdf" ? "PDF" : kind;
  const title = deleting ? `Delete ${noun}?` : item ? `Edit ${noun}` : addingPdf ? "Add a PDF" : link ? "Add a link" : "Add homework";
  const missing = !deleting && topic && !subject.topics.some(t => t.id === topic);
  const changed = item && snapshot.materials.find(m => m.subjectId === subject.id && m.id === item.id)?.revision !== item.revision;
  const blocked = changed && !receipt.current;

  function submit(form: HTMLFormElement) {
    if (action.busy || blocked || missing) return;
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key) ?? "");
    const common = { title: field("title").trim(), topicId: topic || null, subjectId: subject.id, note: field("note") };
    const url = field("url").trim();
    const noteIds = data.getAll("notes").map(String);
    if (!deleting && link && !webAddress(url)) return setProblem("Enter a valid http:// or https:// address without sign-in details.");
    if (noteIds.length > limits.homeworkNotes) return setProblem(`Choose up to ${limits.homeworkNotes} notes.`);
    const file = picker.current?.files?.[0];
    if (addingPdf && !file) return setProblem("Choose a PDF.");
    const input: MaterialInput = kind === "pdf" ? { ...common, kind } : link ? { ...common, kind, url }
      : { ...common, kind, dueDate: field("due") || null, noteIds };
    action.dismiss();
    setProblem("");
    setFileError(undefined);
    action.start(async next => {
      // An uncertain write must replay with the same token, arguments and operation ID.
      const op = receipt.current ??= {
        id: next, input, token, pdf: addingPdf && file ? { fields: common, file } : undefined,
      };
      const args = [op.token, op.id] as const;
      try {
        if (op.pdf) {
          const controller = pending.current = new AbortController();
          return await library.addPdf(op.pdf.fields, op.pdf.file, ...args, controller.signal);
        }
        if (item && deleting) return await library.deleteMaterial(item.id, ...args);
        return await (item ? library.updateMaterial(item.id, op.input, ...args) : library.createMaterial(op.input, ...args));
      } catch (error) {
        if (pending.current?.signal.aborted) throw error;
        if (error instanceof LibraryConflictError && error.current.token.epoch === token.epoch) {
          receipt.current = null;
          const current = error.current.token.revision < snapshot.token.revision ? snapshot : error.current;
          onSnapshot(current);
          setToken(current.token);
        }
        if (addingPdf && error instanceof LibraryCapacityError &&
            snapshot.materials.filter(m => m.kind === "pdf").length >= limits.pdfs)
          setProblem("This library has reached the limit of 100 PDFs.");
        else if (addingPdf && (error instanceof FileStoreError || (error instanceof Error && error.name === "QuotaExceededError"))) {
          const code = error instanceof FileStoreError ? error.code : "storage_full";
          setFileError(code);
          setProblem({
            too_large: "This file is larger than 25 MB. Choose a smaller PDF.",
            not_pdf: "This file is not a PDF. Choose another file.",
            storage_full: "Nothing was added. Free up space on this device, then try again.",
            storage_blocked: "File storage is blocked on this device. Allow browser storage and try again.",
            missing: "Choose the file again.",
            unreadable: "We can’t read this PDF. Nothing was added. Choose another file.",
          }[code]);
        } else if (error instanceof LibraryCapacityError || (error instanceof Error && error.name === "QuotaExceededError"))
          setProblem("The library is full. Free up space, then try again.");
        else if (addingPdf && !(error instanceof LibraryConflictError) && error instanceof Error && !error.message)
          setProblem("Couldn’t confirm the change. Try again.");
        throw error;
      }
    }, result => { onSnapshot(result.snapshot); close(true); });
  }

  return <Dialog title={title} className="subject-dialog sv-editor" onClose={cancel}>
    <form onSubmit={e => { e.preventDefault(); submit(e.currentTarget); }}
      onChange={() => { receipt.current = null; setProblem(""); setFileError(undefined); action.dismiss(); }}>
      {deleting ? <p>Delete “{item?.title}”?</p> : <fieldset disabled={action.busy}>
        {addingPdf && <>
          <label>PDF file<input ref={picker} type="file" aria-required="true" accept=".pdf,application/pdf" onChange={e => {
            const file = e.currentTarget.files?.[0];
            const title = titleInput.current;
            if (!file || !title) return;
            const stem = file.name.replace(/\.pdf$/i, "").slice(0, limits.materialTitle).replace(/[\uD800-\uDBFF]$/, "");
            if (!title.value || title.value === previousTitle.current) title.value = stem;
            previousTitle.current = stem;
          }} /></label>
          <p>The PDF stays on this device. Clearing browser data deletes it.</p>
        </>}
        <label>Title<input ref={titleInput} name="title" required pattern=".*\S.*" maxLength={limits.materialTitle} defaultValue={item?.title} /></label>
        {link && <label>Address<input name="url" autoComplete="off" spellCheck={false} inputMode="url" required maxLength={limits.materialUrl}
          defaultValue={item?.kind === "link" ? item.url : ""} /></label>}
        <label>Topic<select value={topic} onChange={e => setTopic(e.target.value)}>
          {missing && <option disabled value={topic}>Topic no longer available</option>}
          <option value="">No topic</option>
          {subject.topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
        {kind === "homework" && <label>Due date<input type="date" name="due" max="9999-12-31"
          defaultValue={item?.kind === "homework" ? item.dueDate ?? "" : ""} /></label>}
        <label>Note<textarea name="note" maxLength={limits.materialNote} defaultValue={item?.note} /></label>
        {kind === "homework" && !!notes.length && <fieldset className="sv-choices"><legend>Materials for this homework</legend>
          {notes.map(n => <label key={n.id}><input type="checkbox" name="notes" value={n.id}
            defaultChecked={item?.kind === "homework" && item.noteIds.includes(n.id)} />{n.title || "Untitled"}</label>)}
        </fieldset>}
      </fieldset>}
      <small role="alert" className={fileError ? "sv-file-error" : undefined}>
        {full && <strong>Not enough space for {receipt.current?.pdf?.file.name}</strong>}
        {fileError === "unreadable" && <strong>Couldn’t read {receipt.current?.pdf?.file.name}</strong>}
        {blocked ? "This item changed elsewhere. Reopen it to review the latest version." :
        problem || (action.clockBehind ? action.error : action.conflict ? "The library changed elsewhere. Review your changes and try again." :
          action.error && "Couldn’t confirm the change. Try again.")}</small>
      {addingPdf && <span role="status">{action.busy && "Adding PDF"}</span>}
      <footer>
        <button type="button" disabled={action.busy && !addingPdf} onClick={cancel}>{full || chooseAgain ? "Close" : "Cancel"}</button>
        {chooseAgain ? <button type="button" className="subject-primary" onClick={() => picker.current?.click()}>
          Choose another file</button> :
        <button className="subject-primary" disabled={action.busy || !!blocked || !!missing}>
          {action.busy ? addingPdf ? "Adding PDF…" : "Saving…" : deleting ? "Delete" : full ? "Try again" : addingPdf ? "Add PDF" : "Save"}</button>}
      </footer>
    </form>
  </Dialog>;
}
