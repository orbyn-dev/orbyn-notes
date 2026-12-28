import { ClockBehindError } from "../data/stage";
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Note } from "../domain/contracts";
import { LibraryConflictError, type Material, type LibrarySnapshot, type NotesLibrary, type Subject } from "../library/contracts";
import { MaterialDialog, webAddress, type MaterialEdit } from "./MaterialDialog";
import { useLibraryAction } from "./libraryAction";
import { CheckSquare, Link2, FileText, Graph, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "./icons";
import { plainText } from "./model";
import { CopyNotes } from "./PdfNotes";
import { PdfRow } from "./PdfRow";
import { Menu } from "./Menu";
import { useRouteHeading, type HeadingPresentation } from "./routeHeadingMotion";
import { Dialog } from "./primitives";
import "../styles/subject.css";

function loadReader(retry: () => void) {
  return lazy<typeof import("./PdfReader").default>(() => import("./PdfReader").catch(() => ({
    default: ({ subject, back }) => <div role="alert">
      <button autoFocus onClick={back}>{subject.name}</button>
      The PDF reader is unavailable. It needs a connection the first time.
      <button onClick={retry}>Try again</button>
    </div>,
  })));
}
const missingPdf = "This PDF is no longer available.";

export type SubjectViewProps = {
  snapshot: LibrarySnapshot;
  subjectId: string;
  library: Pick<NotesLibrary, "createTopic" | "renameTopic" | "deleteTopic" | "updateSubject" | "setNoteSubject" |
    "read" | "addPdf" | "readPdf" | "createMaterial" | "updateMaterial" | "deleteMaterial" | "setHomeworkDone">;
  onSnapshot(snapshot: LibrarySnapshot): void;
  onPdfDirty?(dirty: boolean): void;
  onOpen(noteId: string): void;
  onNewNote(subjectId: string, topicId: string | null): void;
  heading?: HeadingPresentation;
  onManage?(action: "edit" | "delete"): void;
  onSearch?(): void;
  onGraph?(subjectId: string): void;
};

type Edit = {
  title: "New topic" | "Rename topic" | "Delete topic" | "Exam date" | "Set topic";
  id: string;
  value: string;
  trigger: HTMLElement;
  token: LibrarySnapshot["token"];
};

function day(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

function dateLabel(date: Date) {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function SubjectView(props: Omit<SubjectViewProps, "snapshot"> & { snapshot: LibrarySnapshot | null }) {
  const { library, subjectId, onPdfDirty } = props;
  const [lost, setLost] = useState<{ library: typeof library; subjectId: string; text: string } | null>(null);
  const returning = useRef(false);
  const owner = useRef<typeof library | null>(null);
  useLayoutEffect(() => {
    owner.current = library;
    setLost(null);
    return () => { owner.current = null; onPdfDirty?.(false); };
  }, [library, subjectId]);
  function detached(text: string) {
    // The text never outlives its workspace: lock, sign-out and switching drop it.
    if (owner.current === library) setLost({ library, subjectId, text });
    else window.alert("Your PDF notes could not be saved.");
  }
  useLayoutEffect(() => {
    if (returning.current) document.getElementById("subject-Materials")?.focus();
    returning.current = false;
  }, [lost]);
  if (lost?.library === library && lost.subjectId === subjectId) {
    function close() {
      returning.current = true;
      setLost(null);
      onPdfDirty?.(false);
    }
    return <section className="pdf-notes pdf-recovery">
      <div role="alert" id="pdf-deleted">This PDF was deleted or changed elsewhere. Your unsaved notes are below.</div>
      <textarea autoFocus readOnly aria-labelledby="pdf-deleted" value={lost.text} />
      <div className="pdf-notes-tools">
        <CopyNotes text={lost.text} close={close} />
        <button type="button" onClick={close}>Discard</button>
      </div>
    </section>;
  }
  if (!props.snapshot) return null;
  const subject = props.snapshot.subjects.find(s => s.id === props.subjectId && s.state === "active");
  return subject ? <Page key={props.snapshot.token.epoch + subject.id} {...props} snapshot={props.snapshot} subject={subject} recovered={returning.current}
    onDetached={detached} /> : <p role="alert">This subject is no longer available.</p>;
}

function Page({ onDetached, recovered, onPdfDirty, heading, onManage, snapshot, subject, library, onSnapshot, onOpen, onNewNote, onSearch, onGraph }: SubjectViewProps & { subject: Subject; recovered: boolean; onDetached(text: string): void }) {
  const { id, name, color, topics, examDate } = subject;
  const headingRef = useRouteHeading(heading, "subject", "target");
  const [materials, setMaterials] = useState(recovered);
  const [attempt, retry] = useState(0);
  const PdfReader = useMemo(() => loadReader(() => retry(n => n + 1)), [attempt]);
  const [reader, setReader] = useState<{ id: string; library: typeof library } | null>(null);
  const returnRow = useRef("");
  const [editor, openEditor] = useState<MaterialEdit | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  function setEditor(next: MaterialEdit) {
    trigger.current = document.activeElement as HTMLElement;
    setStatus("");
    openEditor(next);
  }
  const [filter, setFilter] = useState("All");
  const toggle = useLibraryAction();
  const [edit, setEdit] = useState<Edit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [today, setToday] = useState(() => day(new Date()));
  const addTopic = useRef<HTMLButtonElement>(null);
  const pendingGroup = useRef<string | null>(null);

  useEffect(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = setTimeout(() => setToday(day(new Date())), midnight.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [today]);
  useEffect(() => {
    if (materials && pendingGroup.current) {
      document.getElementById("subject-topic-" + pendingGroup.current)?.focus();
      pendingGroup.current = null;
    }
  }, [materials]);

  const { extras, items, groups, notes, lastTopic, tags, metadata } = useMemo(() => {
    const membership = new Map(snapshot.memberships.filter(m => m.subjectId === id).map(m => [m.noteId, m.topicId]));
    const groups = new Map<string | null, Note[]>(topics.map(t => [t.id, []]));
    groups.set(null, []);
    const notes = snapshot.notes.filter(n => !n.trashedAt && membership.has(n.id))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    for (const note of notes) groups.get(membership.get(note.id) ?? null)?.push(note);
    const last = notes[0];
    const lastTopic = topics.find(t => t.id === membership.get(last?.id ?? ""));
    const tags = new Map(snapshot.tags.filter(t => t.state === "active").map(t => [t.id, t.name]));
    const metadata = new Map(snapshot.metadata.map(m => [m.noteId, m.tagIds]));
    const extras = new Map<string | null, Material[]>([...groups.keys()].map(key => [key, []]));
    const items = snapshot.materials.filter(m => m.subjectId === id);
    for (const m of items) extras.get(m.topicId)?.push(m);
    return { extras, items, groups, notes, lastTopic, tags, metadata };
  }, [snapshot, id, topics]);
  const last = notes[0];
  const edited = last && new Date(last.updatedAt);
  const exam = examDate && new Date(examDate + "T00:00:00");
  const days = exam ? day(exam) - today : 0;
  const target = topics.find(t => t.id === edit?.id);
  const moving = notes.find(n => n.id === edit?.id);

  function start(title: Edit["title"], trigger: HTMLElement, value = "", key = "") {
    setError("");
    setStatus("");
    setEdit({ title, trigger, value, id: key, token: snapshot.token });
  }

  async function save(action: Edit) {
    if (busy) return;
    const { value, id: key, title } = action;
    const args = [action.token, crypto.randomUUID()] as const;
    setBusy(true);
    setError("");
    try {
      const write = () => {
        switch (title) {
          case "Exam date": return library.updateSubject(id, { name, color, examDate: value || null }, ...args);
          case "New topic": return library.createTopic(id, value.trim(), ...args);
          case "Rename topic": return library.renameTopic(id, key, value.trim(), ...args);
          case "Delete topic": return library.deleteTopic(id, key, ...args);
          case "Set topic": return library.setNoteSubject(key, { subjectId: id, topicId: value || null }, ...args);
        }
      };
      const result = await write();
      onSnapshot(result.snapshot);
      setEdit(null);
      setStatus(title === "Delete topic" ? "Topic deleted." : "Saved.");
      if (title === "Delete topic" || title === "Set topic")
        requestAnimationFrame(() => addTopic.current?.focus());
    } catch (reason) {
      if (reason instanceof LibraryConflictError) {
        const current = reason.current.token.revision < snapshot.token.revision ? snapshot : reason.current;
        onSnapshot(current);
        setEdit({ ...action, token: current.token });
        setError("The library changed. Check your changes and try again.");
      } else if (reason instanceof ClockBehindError) setError(reason.message);
      else setError(reason instanceof Error && reason.message.startsWith("topic_name_conflict:")
        ? "This topic already exists." : "Couldn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const newTopic = <button ref={addTopic} onClick={e => start("New topic", e.currentTarget)}><Plus />New topic</button>;
  const add = (topicId: string | null, label = "Add") =>
    <div className="sv-add"><Menu label={label} actions={[
      { label: "Write a note", icon: <FileText />, onSelect: () => onNewNote(id, topicId) },
      { label: "Add a PDF", icon: <FileText />, onSelect: () => setEditor({ kind: "pdf", topicId }) },
      { label: "Add a link", icon: <Link2 />, onSelect: () => setEditor({ kind: "link", topicId }) },
      { label: "Add homework", icon: <CheckSquare />, onSelect: () => setEditor({ kind: "homework", topicId }) },
    ]} /></div>;
  const empty = !last && !topics.length && !items.length;
  const homework = items.filter(m => m.kind === "homework");
  const upcoming = homework.filter(m => !m.doneAt)
    .sort((a, b) => (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99"));
  const filters = { pdf: "PDFs", link: "Links", homework: "Homework" };
  const counts = { All: notes.length + items.length, Notes: notes.length,
    PDFs: items.filter(m => m.kind === "pdf").length, Links: items.filter(m => m.kind === "link").length, Homework: homework.length };
  function due(value: string) {
    const date = new Date(value + "T00:00:00");
    const delta = day(date) - today;
    return dateLabel(date) + " · " + (delta < 0 ? "Overdue" : !delta ? "Today" : delta === 1 ? "In 1 day" : "In " + delta + " days");
  }

  const examButton = useRef<HTMLButtonElement>(null);
  function checkbox(item: Extract<Material, { kind: "homework" }>) {
    return <input type="checkbox" aria-label={"Done: " + item.title}
      checked={!!item.doneAt} aria-disabled={toggle.busy} onChange={() => {
        if (toggle.busy) return;
        toggle.dismiss();
        toggle.start(async op => {
          try { return await library.setHomeworkDone(item.id, !item.doneAt, snapshot.token, op); }
          catch (error) {
            if (error instanceof LibraryConflictError) onSnapshot(error.current);
            throw error;
          }
        }, result => {
          onSnapshot(result.snapshot);
          setStatus(item.doneAt ? "To do" : "Done");
          if (!materials) examButton.current?.focus();
        });
      }} />;
  }

  // design: notes-subjects/subject-homework
  // design: notes-subjects/subject-homework-phone
  function row(item: Material) {
    if (item.kind === "pdf") return <PdfRow key={item.id} item={item} library={library} edit={setEditor}
      open={() => { returnRow.current = item.id; setReader({ id: item.id, library }); }} />;
    const { kind, title } = item;
    const address = kind === "link" && webAddress(item.url);
    return <div key={item.id} className="sv-row">
      {kind === "link" ? <Link2 /> : checkbox(item)}
      {address ? <a className="sv-note" href={address.href} target="_blank" rel="noopener noreferrer">
        <strong>{title}</strong><small>{address.hostname} · Link only</small>
      </a> : <button className="sv-note" onClick={() => setEditor({ item, kind })}>
        <strong>{title}</strong><small>{kind === "link" ? "Invalid address" : item.doneAt ? "Done" :
          item.dueDate ? "Due " + due(item.dueDate) : "To do"}</small>
      </button>}
      <Menu label={"More for " + title} actions={[
        { label: "Edit", icon: <Pencil />, onSelect: () => setEditor({ item, kind }) },
        { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => setEditor({ item, kind, deleting: true }) },
      ]} />
    </div>;
  }
  const missingTopic = edit?.title === "Set topic" && edit.value && !topics.some(t => t.id === edit.value);
  const unavailable = edit && (edit.title === "Set topic" ? !moving :
    (edit.title === "Rename topic" || edit.title === "Delete topic") && !target);

  const pdf = reader?.library === library && items.find(m => m.id === reader.id && m.kind === "pdf");
  useEffect(() => {
    if (reader && !pdf) {
      openEditor(null);
      setReader(null);
      setStatus(missingPdf);
    } else if (!reader && returnRow.current) {
      const row = document.getElementById("pdf-" + returnRow.current);
      (row ?? document.getElementById("subject-Materials"))?.focus();
      returnRow.current = "";
    }
  }, [reader, pdf]);
  const reading = pdf && pdf.kind === "pdf" && <Suspense fallback={<p role="status">Loading PDF…</p>}>
    <PdfReader key={pdf.id} item={pdf} subject={subject} library={library} snapshot={snapshot}
      onSnapshot={onSnapshot} onPdfDirty={onPdfDirty} onDetached={onDetached} back={() => setReader(null)} edit={setEditor} />
  </Suspense>;

  // design: notes-subjects/subject-overview
  // design: notes-subjects/subject-overview-phone
  return <section className={reading ? "pdf-host" : "subject-view"} aria-label={name}>
    {reading || <>
    <header>
      <h1 ref={headingRef} tabIndex={-1}><i data-color={color} />{name}</h1>
      {/* // design: notes-subjects/subject-search
          // design: notes-subjects/subject-search-phone */}
      {onSearch && <button aria-label={"Search " + name} onClick={onSearch}><Search size={15}/><span>Search</span></button>}
      {onGraph && <button onClick={() => onGraph(id)}><Graph />Graph</button>}
      {add(null)}
      {onManage && <Menu label="Subject options" actions={[
        { label: "Edit subject", icon: <Pencil />, onSelect: () => onManage("edit") },
        { label: "Delete subject", icon: <Trash2 />, danger: true, onSelect: () => onManage("delete") },
      ]} />}
    </header>
    <div role="tablist" aria-label={name}>
      {["Overview", "Materials"].map((label, index) => {
        const selected = materials === Boolean(index);
        return <button key={label} role="tab" id={"subject-" + label} aria-controls="subject-panel"
          aria-selected={selected} tabIndex={selected ? 0 : -1} onClick={() => setMaterials(Boolean(index))}
          onKeyDown={e => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
            e.preventDefault();
            const next = e.key === "Home" ? false : e.key === "End" ? true : !materials;
            document.getElementById(next ? "subject-Materials" : "subject-Overview")?.focus();
            setMaterials(next);
          }}>{label}</button>;
      })}
    </div>
    <div role={status === missingPdf ? "alert" : "status"}>{status}</div>
    {toggle.error && <div role="alert">{toggle.clockBehind ? toggle.error : toggle.conflict ? "Homework changed elsewhere. Check its status and try again." :
      "Couldn’t confirm homework status. Try again."}<button onClick={toggle.dismiss}>Dismiss</button></div>}
    <div role="tabpanel" id="subject-panel" aria-labelledby={materials ? "subject-Materials" : "subject-Overview"}>
      {/* design: notes-subjects/subject-empty */}
      {/* design: notes-subjects/subject-empty-phone */}
      {empty && <div className="sv-empty">
        <h2>Nothing in {name} yet</h2>
        <div>Add your first material. It stays in {name}.</div>
        <div className="sv-first">
          <button onClick={() => onNewNote(id, null)}><FileText />Write a note</button>
          <button onClick={() => setEditor({ kind: "pdf" })}><FileText />Add a PDF</button>
          <button onClick={() => setEditor({ kind: "link" })}><Link2 />Save a link</button>
          <button onClick={() => setEditor({ kind: "homework" })}><CheckSquare />Add homework</button>
        </div>
      </div>}
      {!materials ? <div className="sv-overview">
        <div>
          {last && edited && <>
            <h2>Continue last note</h2>
            <button className="sv-last" onClick={() => onOpen(last.id)}>
              <b>{last.title || "Untitled"}</b>
              <span>{plainText(last.document).slice(0, 180)}</span>
              <small>{lastTopic && lastTopic.name + " · "}Edited {day(edited) === today ? "today" :
                day(edited) === today - 1 ? "yesterday" : dateLabel(edited)}</small>
            </button>
          </>}
          <div className="sv-bar"><h2>Topics</h2>{newTopic}</div>
          {topics.map(t => {
            const count = (groups.get(t.id)?.length ?? 0) + (extras.get(t.id)?.length ?? 0);
            return <div className="sv-row" key={t.id}>
              <button className="sv-stack" onClick={() => { setFilter("All"); pendingGroup.current = t.id; setMaterials(true); }}>
                {t.name}<small>{count ? count + (count === 1 ? " item" : " items") : "Nothing yet"}</small>
              </button>
              <button aria-label={"Rename " + t.name} onClick={e => start("Rename topic", e.currentTarget, t.name, t.id)}><Pencil /></button>
              <button aria-label={"Delete " + t.name} onClick={e => start("Delete topic", e.currentTarget, "", t.id)}><Trash2 /></button>
              {!count && add(t.id, "Add to " + t.name)}
            </div>;
          })}
        </div>
        <div className="sv-up">
          <h2>Coming up</h2>
          <div className="sv-row">
            <div className="sv-stack"><small>Exam</small>
              {exam && <><b>{dateLabel(exam)}</b><small>{days === 0 ? "Today" : days < 0 ?
                Math.abs(days) + (days === -1 ? " day ago" : " days ago") : "In " + days + (days === 1 ? " day" : " days")}</small></>}
            </div>
            <button ref={examButton} onClick={e => start("Exam date", e.currentTarget, examDate ?? "")}>{exam ? "Change" : "Set exam date"}</button>
          </div>
          {upcoming.map((item, index) => <div key={item.id} className="sv-row">
            {checkbox(item)}
            <button className="sv-stack" onClick={() => setEditor({ item, kind: item.kind })}>
              {!index && <small>Homework due next</small>}
              <b>{item.title}</b><small>{item.dueDate ? due(item.dueDate) : "No due date"}</small>
            </button>
          </div>)}
        </div>
      </div> : /* design: notes-subjects/subject-materials */
        /* design: notes-subjects/subject-materials-phone */
        <div className="sv-materials">
          <div className="sv-bar">
            {Object.entries(counts).map(([name, count]) => <button key={name} aria-pressed={filter === name}
              onClick={() => setFilter(name)}>{name} <small>{count}</small></button>)}
            {newTopic}
          </div>
          {[...topics, { id: null, name: "No topic" }].map(t => {
            const rows = filter === "All" || filter === "Notes" ? groups.get(t.id) ?? [] : [];
            const other = extras.get(t.id)?.filter(m => filter === "All" || filter === filters[m.kind]) ?? [];
            const count = rows.length + other.length;
            if ((!t.id || filter !== "All") && !count) return null;
            return <section key={t.id ?? "none"}>
              <div className="sv-bar">
                <h2 tabIndex={-1} id={"subject-topic-" + t.id}>{t.name} <small>{count || ""}</small></h2>
                {add(t.id, "Add to " + t.name)}
              </div>
              {!count && <small>Nothing here yet.</small>}
              {rows.map(n => <div className="sv-row" key={n.id}>
                <FileText />
                <button className="sv-note" onClick={() => onOpen(n.id)}>
                  <strong>{n.title || "Untitled"}</strong><small>{plainText(n.document).slice(0, 96)}</small>
                  <small>{metadata.get(n.id)?.filter(k => tags.has(k)).map(k => "#" + tags.get(k)).join("  ")}</small>
                </button>
                <button aria-label={"Set topic for " + (n.title || "Untitled")}
                  onClick={e => start("Set topic", e.currentTarget, t.id ?? "", n.id)}><MoreHorizontal /></button>
              </div>)}
              {other.map(row)}
            </section>;
          })}
        </div>}
    </div>
    </>}
    {editor && (!reader || pdf) && <MaterialDialog library={library} snapshot={snapshot} subject={subject} notes={notes}
      edit={editor} onSnapshot={onSnapshot} close={saved => {
        openEditor(null);
        if (!saved) return;
        if (reader && editor.deleting) setReader(null);
        setStatus(editor.deleting ? "Deleted." : "Saved.");
        if (!editor.item) { setFilter("All"); setMaterials(true); }
        requestAnimationFrame(() => {
          if (!reader && !trigger.current?.isConnected) addTopic.current?.focus();
        });
      }} />}
    {edit && <Dialog title={edit.title} returnFocusTo={edit.trigger} onClose={() => !busy && setEdit(null)}>
      <form onSubmit={e => { e.preventDefault(); if (!unavailable && !missingTopic) void save(edit); }}>
        {unavailable ? <p role="alert">This item is no longer available.</p> :
          edit.title === "Delete topic" ? <p>Delete {target?.name}? Notes will stay in {name}.</p> :
          edit.title === "Set topic" ? <label>Topic for {moving?.title || "Untitled"}
            <select disabled={busy} value={edit.value} onChange={e => setEdit({ ...edit, value: e.target.value })}>
              {missingTopic && <option disabled value={edit.value}>Topic no longer available</option>}
              <option value="">No topic</option>
              {topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select></label> :
          <label>{edit.title === "Exam date" ? "Exam date" : "Topic name"}
            <input disabled={busy} type={edit.title === "Exam date" ? "date" : "text"} maxLength={100}
              required={edit.title !== "Exam date"} pattern=".*\S.*" value={edit.value}
              onChange={e => setEdit({ ...edit, value: e.target.value })} /></label>}
        <div role="alert">{error}</div>
        <button type="button" disabled={busy} onClick={() => setEdit(null)}>Cancel</button>
        {!unavailable && <button className="primary" disabled={busy || !!missingTopic}>{edit.title === "Delete topic" ? "Delete" : "Save"}</button>}
      </form>
    </Dialog>}
  </section>;
}
