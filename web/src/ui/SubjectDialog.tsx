import { useEffect, useId, useRef, useState } from "react";
import { LibraryConflictError, type LibraryMutationResult, type LibrarySnapshot,
  type NotesLibrary, type Subject, type SubjectColor } from "../library/contracts";
import { isExamDate, SUBJECT_COLORS } from "../library/subjects";
import { useLibraryAction } from "./libraryAction";
import { Dialog } from "./primitives";
import "../styles/subject-nav.css";

type Props = {
  library: Pick<NotesLibrary, "createSubject" | "updateSubject" | "deleteSubject">;
  snapshot: LibrarySnapshot;
  onSaved: (result: LibraryMutationResult) => void;
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
} & ({ subject?: Subject; deleting?: false } | { subject: Subject; deleting: true });

// design: notes-subjects/subjects-create
// design: notes-subjects/subjects-create-error
// design: notes-subjects/subjects-create-phone
// design: notes-subjects/subjects-create-error-phone
export function SubjectDialog(props: Props) {
  return <Editor key={JSON.stringify([props.snapshot.token.epoch, props.subject?.id, !!props.deleting])} {...props} />;
}

function deletionMessage(source: LibrarySnapshot, subject: Subject) {
  const belongs = (row: { subjectId: string }) => row.subjectId === subject.id;
  const materials = source.materials.filter(belongs);
  const notes = source.memberships.filter(belongs);
  const count = (n: number, noun: string, plural = noun + "s") =>
    n ? `${n} ${n === 1 ? noun : plural}` : "";
  const lost = new Intl.ListFormat("en").format([
    count(materials.filter(m => m.kind === "pdf").length, "PDF"),
    count(materials.filter(m => m.kind === "link").length, "link"),
    count(materials.filter(m => m.kind === "homework").length, "homework item"),
    count(source.quizzes.filter(belongs).length, "saved quiz", "saved quizzes"),
    count(source.attempts.filter(a => belongs(a.quiz)).length, "result"),
  ].filter(Boolean));
  const warning = lost ? `Deleting “${subject.name}” will delete ${lost}.` : `Delete “${subject.name}”?`;
  if (!notes.length) return warning;
  const topics = notes.some(n => n.topicId)
    ? notes.length === 1 ? ", but the note will lose its topic" : ", but topics will be removed from the notes"
    : "";
  return `${warning} You’ll keep ${count(notes.length, "note")} and any flashcards${topics}.`;
}

function Editor({ library, snapshot, subject, deleting, onSaved, onClose, returnFocusTo }: Props) {
  const [name, setName] = useState(subject?.name ?? "");
  const [color, setColor] = useState<SubjectColor>(() => subject?.color ??
    SUBJECT_COLORS.find(c => !snapshot.subjects.some(s => s.state === "active" && s.color === c)) ?? "green");
  const [date, setDate] = useState(subject?.examDate ?? "");
  const [problem, setProblem] = useState<{ field: "name" | "date"; text: string }>();
  const nameRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const action = useLibraryAction();
  const [original] = useState(subject);
  const [current, setCurrent] = useState(snapshot);
  const source = current.token.revision > snapshot.token.revision ? current : snapshot;
  const latest = original && source.subjects.find(s => s.id === original.id && s.state === "active");
  const revised = latest && latest.revision !== original?.revision;
  const receipt = useRef<{ id: string; token: LibrarySnapshot["token"] } | null>(null);
  // A replay may still resolve an uncertain save even if the subject has since gone.
  const unavailable = original && !latest && (!receipt.current || action.conflict);
  const title = deleting ? "Delete subject?" : subject ? "Edit subject" : "New subject";
  const clash = action.error.startsWith("subject_name_conflict:");
  const duplicate = `You already have a subject called ${name.trim()}.`;
  const nameError = clash ? duplicate : problem?.field === "name" ? problem.text : "";
  const dateError = problem?.field === "date" ? problem.text : "";

  useEffect(() => {
    if (clash || problem?.field === "name") nameRef.current?.focus();
    if (problem?.field === "date") dateRef.current?.focus();
  }, [clash, problem]);

  function changed() {
    receipt.current = null;
    action.dismiss();
    setProblem(undefined);
  }

  function submit() {
    if (action.busy || unavailable) return;
    const input = { name: name.trim(), color, examDate: date || null };
    if (!deleting) {
      if (!input.name) return setProblem({ field: "name", text: "Enter a name." });
      if (!receipt.current && source.subjects.some(s =>
        s.state === "active" && s.id !== subject?.id && s.name === input.name))
        return setProblem({ field: "name", text: duplicate });
      const now = new Date();
      const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      if (dateRef.current?.validity.badInput || (date && (!isExamDate(date) || (date !== subject?.examDate && date < today))))
        return setProblem({ field: "date", text: "Choose today or a later date." });
    }
    action.dismiss();
    action.start(async newId => {
      // An unconfirmed write must replay with the original token as well as the ID.
      const op = receipt.current ??= { id: newId, token: source.token };
      try {
        if (deleting) return await library.deleteSubject(subject.id, op.token, op.id);
        if (subject) return await library.updateSubject(subject.id, input, op.token, op.id);
        return await library.createSubject(input, op.token, op.id);
      } catch (error) {
        if (error instanceof LibraryConflictError && error.current.token.epoch === op.token.epoch) {
          setCurrent(error.current);
          op.token = error.current.token;
          if (!deleting && error.current.subjects.some(s =>
            s.state === "active" && s.id !== subject?.id && s.name === input.name))
            throw new Error("subject_name_conflict:");
        }
        throw error;
      }
    }, result => { onSaved(result); onClose(); });
  }

  return <Dialog title={title} className="subject-dialog" returnFocusTo={returnFocusTo}
    onClose={() => { if (!action.busy) onClose(); }}>
    <form noValidate onSubmit={e => { e.preventDefault(); submit(); }}>
      {deleting ? <p aria-live="polite">{deletionMessage(source, latest ?? subject)}</p> : <>
        <div>
          <label htmlFor={id}>Name</label>
          <input id={id} ref={nameRef} value={name} maxLength={100} readOnly={action.busy}
            aria-invalid={!!nameError} aria-describedby={nameError ? id + "-error" : undefined}
            onChange={e => { changed(); setName(e.target.value); }} />
          {nameError && <small id={id + "-error"} role="alert">{nameError}</small>}
        </div>
        <div role="radiogroup" aria-label="Colour">
          <span>Colour</span>
          <section className="subject-colours">
            {SUBJECT_COLORS.map(c => <label key={c}>
              <input type="radio" name={id} checked={color === c} disabled={action.busy}
                onChange={() => { changed(); setColor(c); }} />
              <i className="subject-dot" data-color={c} />{c[0]!.toUpperCase() + c.slice(1)}
            </label>)}
          </section>
        </div>
        <div>
          <label htmlFor={id + "-date"}>Exam date <span>(optional)</span></label>
          <input type="date" id={id + "-date"} ref={dateRef} value={date} readOnly={action.busy}
            aria-invalid={!!dateError} aria-describedby={dateError ? id + "-past" : undefined}
            onChange={e => { changed(); setDate(e.target.value); }} />
          {dateError && <small id={id + "-past"} role="alert">{dateError}</small>}
        </div>
      </>}
      {revised && <p role="status">
        This subject changed. Saved now: {latest.name}, {latest.color}, {latest.examDate ?? "no exam date"}.
        {!deleting && " Saving will replace these details."}
      </p>}
      {unavailable ? <small role="alert">This subject is unavailable.</small> : action.error && !clash && <small role="alert">{action.clockBehind ? action.error : action.conflict
        ? "The library changed. Review your changes before trying again."
        : "Could not confirm the change. Try again."}</small>}
      <footer>
        <button type="button" disabled={action.busy} onClick={onClose}>Cancel</button>
        <button type="submit" disabled={action.busy || !!unavailable} className="subject-primary">
          {action.busy ? "Saving…" : action.error && !clash ? "Retry" :
            deleting ? "Delete subject" : subject ? "Save changes" : "Create subject"}
        </button>
      </footer>
      <span role="status" style={{ position: "absolute", clipPath: "inset(50%)" }}>
        {action.busy ? "Saving…" : ""}
      </span>
    </form>
  </Dialog>;
}
