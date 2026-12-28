import { useRef, useState } from "react";
import type { Note } from "../domain/contracts";
import { LibraryCapacityError, LibraryConflictError, type Material, type MaterialInput, type Subject } from "../library/contracts";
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
export function MaterialDialog({ library, snapshot, onSnapshot, subject, notes, edit, close }: Props) {
  const { kind, item, deleting } = edit;
  const action = useLibraryAction();
  const [problem, setProblem] = useState("");
  const [token, setToken] = useState(snapshot.token);
  const [topic, setTopic] = useState(item?.topicId ?? edit.topicId ?? "");
  const receipt = useRef<{ id: string; input: MaterialInput } | null>(null);
  const link = kind === "link";
  const title = deleting ? `Delete ${kind}?` : item ? `Edit ${kind}` : link ? "Add a link" : "Add homework";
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
    const input: MaterialInput = link ? { ...common, kind, url }
      : { ...common, kind, dueDate: field("due") || null, noteIds };
    action.dismiss();
    setProblem("");
    action.start(async next => {
      // An uncertain write must replay with the same token, arguments and operation ID.
      const op = receipt.current ??= { id: next, input };
      const args = [token, op.id] as const;
      try {
        if (item && deleting) return await library.deleteMaterial(item.id, ...args);
        return await (item ? library.updateMaterial(item.id, op.input, ...args) : library.createMaterial(op.input, ...args));
      } catch (error) {
        if (error instanceof LibraryConflictError && error.current.token.epoch === token.epoch) {
          receipt.current = null;
          const current = error.current.token.revision < snapshot.token.revision ? snapshot : error.current;
          onSnapshot(current);
          setToken(current.token);
        }
        if (error instanceof LibraryCapacityError || (error instanceof Error && error.name === "QuotaExceededError"))
          setProblem("The library is full. Free up space, then try again.");
        throw error;
      }
    }, result => { onSnapshot(result.snapshot); close(true); });
  }

  return <Dialog title={title} className="subject-dialog sv-editor" onClose={() => !action.busy && close(false)}>
    <form onSubmit={e => { e.preventDefault(); submit(e.currentTarget); }}
      onChange={() => { receipt.current = null; setProblem(""); action.dismiss(); }}>
      {deleting ? <p>Delete “{item?.title}”?</p> : <fieldset disabled={action.busy}>
        <label>Title<input name="title" required pattern=".*\S.*" maxLength={limits.materialTitle} defaultValue={item?.title} /></label>
        {link && <label>Address<input name="url" autoComplete="off" spellCheck={false} inputMode="url" required maxLength={limits.materialUrl}
          defaultValue={item?.kind === "link" ? item.url : ""} /></label>}
        <label>Topic<select value={topic} onChange={e => setTopic(e.target.value)}>
          {missing && <option disabled value={topic}>Topic no longer available</option>}
          <option value="">No topic</option>
          {subject.topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
        {!link && <label>Due date<input type="date" name="due" max="9999-12-31"
          defaultValue={item?.kind === "homework" ? item.dueDate ?? "" : ""} /></label>}
        <label>Note<textarea name="note" maxLength={limits.materialNote} defaultValue={item?.note} /></label>
        {!link && !!notes.length && <fieldset className="sv-choices"><legend>Materials for this homework</legend>
          {notes.map(n => <label key={n.id}><input type="checkbox" name="notes" value={n.id}
            defaultChecked={item?.kind === "homework" && item.noteIds.includes(n.id)} />{n.title || "Untitled"}</label>)}
        </fieldset>}
      </fieldset>}
      <small role="alert">{blocked ? "This item changed elsewhere. Reopen it to review the latest version." :
        problem || (action.clockBehind ? action.error : action.conflict ? "The library changed elsewhere. Review your changes and try again." :
          action.error && "Couldn’t confirm the change. Try again.")}</small>
      <footer>
        <button type="button" disabled={action.busy} onClick={() => close(false)}>Cancel</button>
        <button className="subject-primary" disabled={action.busy || !!blocked || !!missing}>
          {action.busy ? "Saving…" : deleting ? "Delete" : "Save"}</button>
      </footer>
    </form>
  </Dialog>;
}
