import type { LibrarySnapshot } from "../library/contracts";
import type { SidebarSelectionController } from "./SidebarSelection";
import { Plus } from "./icons";
import "../styles/subject-nav.css";

export const subjectKey = (id: string) => "subject:" + id;

type Props = {
  snapshot: Pick<LibrarySnapshot, "subjects" | "notes" | "memberships">;
  selection: SidebarSelectionController;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
};

// design: notes-subjects/subjects-graph
// design: notes-subjects/subjects-graph-empty
export function SubjectNav({ snapshot, selection, selectedId, onSelect, onAdd }: Props) {
  const subjects = snapshot.subjects.filter(s => s.state === "active").sort((a, b) => a.order - b.order);
  const live = new Set(snapshot.notes.filter(n => !n.trashedAt).map(n => n.id));
  const counts = new Map<string, number>();
  for (const { subjectId, noteId } of snapshot.memberships)
    if (live.has(noteId)) counts.set(subjectId, (counts.get(subjectId) ?? 0) + 1);

  return <>
    <div className="group subject-heading">
      <h3>Subjects</h3>
      <button type="button" aria-label="New subject" onClick={onAdd}><Plus size={16} /></button>
    </div>
    {!subjects.length && <>
      <div className="nav subject-none"><span className="nav-label">No subjects yet</span></div>
      <button type="button" className="nav" onClick={onAdd}>
        <Plus size={16} /><span className="nav-label">New subject</span>
      </button>
    </>}
    {subjects.map(s => {
      const count = counts.get(s.id) ?? 0;
      const selected = selectedId === s.id;
      return <button type="button" key={s.id} ref={selection.rowRef(subjectKey(s.id))}
        aria-label={`${s.name}, ${count} ${count === 1 ? "note" : "notes"}`}
        aria-current={selected ? "page" : undefined} className={selected ? "nav active" : "nav"}
        onClick={() => onSelect(s.id)}>
        <i className="subject-dot" data-color={s.color} />
        <span className="nav-label" title={s.name}>{s.name}</span>
        <span>{count}</span>
      </button>;
    })}
  </>;
}

// design: notes-subjects/subjects-graph-empty
// design: notes-subjects/subjects-graph-empty-phone
export function SubjectGraphEmpty({ onAdd }: Pick<Props, "onAdd">) {
  return <div className="subject-empty">
    <b>No subjects yet</b>
    <p>A subject keeps its notes together, apart from your other subjects.</p>
    <button type="button" className="subject-primary" onClick={onAdd}><Plus size={16} />New subject</button>
  </div>;
}
