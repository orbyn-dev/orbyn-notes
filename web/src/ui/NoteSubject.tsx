import { ClockBehindError } from "../data/stage";
import { useRef, useState } from "react";
import type { LibrarySnapshot, NotesLibrary } from "../library/contracts";
import { ChevronDown, X } from "./icons";
import { Dialog } from "./primitives";
import "../styles/note-subject.css";

export type NoteFiling = Parameters<NotesLibrary["setNoteSubject"]>[1];
type Props = { snapshot: LibrarySnapshot; disabled?: boolean } & (
  | { value: NoteFiling; onChange: (value: NoteFiling) => void }
  | { noteId: string; library: Pick<NotesLibrary, "setNoteSubject">;
      onSaved: (snapshot: LibrarySnapshot) => void }
);

// design: notes-subjects/note-new
// design: notes-subjects/note-new-phone
// design: notes-subjects/note-change-subject
// design: notes-subjects/note-change-subject-phone
export function NoteSubject(props: Props) {
  return <FilingControls key={"noteId" in props ? props.noteId : "draft"} {...props} />;
}

function FilingControls(props: Props) {
  const { snapshot } = props;
  const value = "noteId" in props ?
    snapshot.memberships.find(row => row.noteId === props.noteId) : props.value;
  const subjects = snapshot.subjects.filter(s => s.state === "active");
  const subject = subjects.find(s => s.id === value?.subjectId);
  const topic = subject?.topics.find(t => t.id === value?.topicId);
  const trigger = useRef<HTMLSelectElement>(null);
  const [move, setMove] = useState<{ to: string; from: string; topic?: string }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const destination = subjects.find(s => s.id === move?.to);
  const cancel = () => setMove(undefined);

  async function apply(next: NoteFiling) {
    cancel();
    setMessage("");
    if (!("noteId" in props)) {
      props.onChange(next);
      return;
    }
    setBusy(true);
    try {
      const result = await props.library.setNoteSubject(
        props.noteId, next, snapshot.token, crypto.randomUUID(),
      );
      props.onSaved(result.snapshot);
      setMessage("Saved");
    } catch (error) {
      setMessage(error instanceof ClockBehindError ? error.message : "Couldn’t save the subject or topic. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="note-filing">
      <label>
        {subject && <i data-color={subject.color} />}
        <select ref={trigger} aria-label="Subject" value={subject?.id ?? ""}
          disabled={props.disabled || !subjects.length} aria-disabled={busy}
          onChange={event => {
            const to = event.target.value;
            if (busy || to === subject?.id) return;
            if (subject) setMove({ to, from: subject.id, topic: topic?.id });
            else if (to) void apply({ subjectId: to, topicId: null });
          }}>
          <option value="">No subject</option>
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <ChevronDown size={12} />
      </label>
      <label>
        <select aria-label="Topic" value={topic?.id ?? ""}
          disabled={props.disabled || !subject?.topics.length} aria-disabled={busy}
          onChange={event => {
            if (subject && !busy)
              void apply({ subjectId: subject.id, topicId: event.target.value || null });
          }}>
          <option value="">No topic</option>
          {subject?.topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <ChevronDown size={12} />
      </label>
      <span role="status">{busy ? "Saving…" : message}</span>
      {move && subject && move.from === subject.id && move.topic === topic?.id &&
        (!move.to || destination) && !props.disabled && (
        <Dialog title={destination ? "Move to " + destination.name + "?" : "Remove subject?"}
          className="filing-dialog" onClose={cancel} returnFocusTo={trigger.current}>
          <button type="button" className="filing-close" aria-label="Close" onClick={cancel}><X /></button>
          <p>This note will leave {subject.name}.{topic && " Its topic will be cleared."} Your text stays intact.</p>
          <div>
            <button type="button" onClick={cancel}>Cancel</button>
            <button type="button" className="primary" onClick={() => void apply(
              destination ? { subjectId: destination.id, topicId: null } : null
            )}>{destination ? "Move note" : "Remove subject"}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
