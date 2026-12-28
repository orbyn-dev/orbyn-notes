import { useState } from "react";
import type { LibrarySnapshot } from "../library/contracts";
import { Note, Search, X } from "./icons";
import { Dialog } from "./primitives";
import "../styles/note-subject.css";

type Props = {
  snapshot: LibrarySnapshot;
  phone: boolean;
  onClose: () => void;
  onInsert: (noteId: string) => void;
  returnFocusTo?: HTMLElement | null;
} & ({ noteId: string } | { draftSubjectId: string | null });

// design: notes-subjects/note-sources
// design: notes-subjects/note-sources-phone
// design: notes-subjects/note-new-sources-phone
export function NoteSourcesPanel(props: Props) {
  const { snapshot, phone, onClose } = props;
  const noteId = "noteId" in props ? props.noteId : undefined;
  const id = "noteId" in props ?
    snapshot.memberships.find(row => row.noteId === noteId)?.subjectId : props.draftSubjectId;
  const subject = snapshot.subjects.find(s => s.state === "active" && s.id === id);
  function hide() {
    if (!phone) props.returnFocusTo?.focus();
    onClose();
  }
  const content = <>
    <button type="button" className="filing-close" aria-label="Hide sources" onClick={hide}><X /></button>
    {subject ? <SourceList key={subject.id} name={subject.name}
      snapshot={snapshot} subjectId={subject.id} exclude={noteId}
      insert={target => {
        props.onInsert(target);
        if (phone) onClose();
      }} /> : <p role="status">Choose a subject to see its notes.</p>}
  </>;
  return phone ? (
    <Dialog title="Sources" className="note-sources" onClose={onClose} returnFocusTo={props.returnFocusTo}>
      {content}
    </Dialog>
  ) : (
    <aside className="note-sources" aria-label="Sources">
      <h2>Sources</h2>
      {content}
    </aside>
  );
}

function SourceList({ snapshot, subjectId, name, exclude, insert }: {
  snapshot: LibrarySnapshot; subjectId: string; name: string;
  exclude?: string; insert: Props["onInsert"];
}) {
  const [query, setQuery] = useState("");
  const ids = new Set(snapshot.memberships.filter(m => m.subjectId === subjectId).map(m => m.noteId));
  const search = query.trim().toLocaleLowerCase();
  const notes = snapshot.notes.filter(note => note.id !== exclude && !note.trashedAt &&
    ids.has(note.id) && (note.title || "Untitled").toLocaleLowerCase().includes(search));
  return <>
    <label>
      <Search />
      <input type="search" aria-label={"Search " + name} placeholder="Search notes"
        value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <div>
      <h3>In {name}</h3>
      <span role="status" className={notes.length ? "source-count" : undefined}>
        {notes.length ? notes.length + (notes.length === 1 ? " note" : " notes") :
          search ? "No matching notes" : "No other notes"}
      </span>
      {notes.map(note => (
        <button key={note.id} type="button" onClick={() => insert(note.id)}
          aria-label={"Link in text: " + (note.title || "Untitled")}>
          <Note /><b>{note.title || "Untitled"}</b><span>Note</span>
        </button>
      ))}
    </div>
  </>;
}
