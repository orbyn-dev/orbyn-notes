import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { NoteGraphQuery, NoteLinkService } from "../links/contracts";
import type { LibrarySnapshot } from "../library/contracts";
import type { GraphMemory } from "../graph/memory";
import {
  buildModel,
  countOf,
  countText,
  LARGE_LIBRARY,
  matches,
  shown,
} from "../graph/model";
import { GraphList } from "./GraphList";
import { Alert, Plus, Search } from "./icons";
import { readPreference, writePreference } from "./primitives";
import {
  useRouteHeading,
  type HeadingPresentation,
} from "./routeHeadingMotion";
import "../styles/graph.css";

const GraphCanvas = lazy(() =>
  import("./GraphCanvas").then((module) => ({ default: module.GraphCanvas })),
);
const PHONE = "(max-width: 650px)";

function usePhone() {
  const [phone, setPhone] = useState(() => matchMedia(PHONE).matches);
  useEffect(() => {
    const media = matchMedia(PHONE),
      read = () => setPhone(media.matches);
    read();
    media.addEventListener("change", read);
    return () => media.removeEventListener("change", read);
  }, []);
  return phone;
}
/** True once `active` has lasted 400 ms, so quick work never flashes a message. */
function useSlow(active: boolean) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), 400);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [active]);
  return slow && active;
}
function Message({
  title,
  children,
  actions,
  failed = false,
}: {
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  failed?: boolean;
}) {
  return (
    <section className="graph-message" role={failed ? "alert" : "status"}>
      {failed && <Alert size={16} />}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actions && <div>{actions}</div>}
    </section>
  );
}

// design: notes-subjects/subjects-graph
// design: notes-subjects/subjects-graph-phone
// design: notes-subjects/subjects-graph-one
// design: notes-subjects/subjects-graph-one-phone
// design: notes-subjects/subjects-graph-item
// design: notes-subjects/subjects-graph-item-phone
// design: notes/graph
// design: notes/graph-tags
// design: notes/graph-find
// design: notes/graph-large
// design: notes/graph-states
// design: notes/graph-narrow
// design: notes/graph-phone
export function GraphView({
  service,
  snapshot,
  memory,
  heading,
  readOnly,
  onOpen,
  onContinue,
  onRepair,
  onShowAll,
  onNewNote,
}: {
  service: NoteLinkService;
  snapshot: LibrarySnapshot | null;
  memory: GraphMemory;
  heading: HeadingPresentation | undefined;
  readOnly: boolean;
  onOpen: (noteId: string) => void;
  onContinue: () => void;
  onRepair: () => void;
  onShowAll: () => void;
  onNewNote: () => void;
}) {
  const [result, setResult] = useState<NoteGraphQuery | null>(null),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true,
      sequence = 0;
    const read = () => {
      const ticket = ++sequence,
        current = () => active && ticket === sequence;
      service.graph().then(
        (value) => {
          if (!current()) return;
          setFailed(false);
          setResult(value);
        },
        () => {
          if (!current()) return;
          setResult(null);
          setFailed(true);
        },
      );
    };
    read();
    const stop = service.subscribe(read);
    return () => {
      active = false;
      stop();
    };
  }, [service, attempt]);

  const phone = usePhone(),
    // A phone starts on the list each time; coming back from a note keeps the
    // graph the person was looking at.
    [view, setView] = useState<"graph" | "list">(() =>
      memory.centre !== null
        ? "graph"
        : phone
          ? (memory.resume ?? "list")
          : readPreference("notes.graph.view") === "list"
            ? "list"
            : "graph",
    ),
    [filter, setFilter] = useState(memory.centre ? undefined : memory.filter),
    [hideChoice, setHideChoice] = useState(memory.hideUnlinked),
    [colour, setColour] = useState(memory.colourByTag),
    [query, setQuery] = useState(""),
    [finding, setFinding] = useState(false),
    [goTo, setGoTo] = useState<{ noteId: string; serial: number } | null>(null),
    [settling, setSettling] = useState(false);
  const step = useRef(-1);
  const searchSerial = useRef(0);
  useEffect(() => {
    memory.resume = null;
    if (memory.centre) memory.filter = undefined;
  }, [memory]);
  const open = (noteId: string) => {
    memory.resume = view;
    onOpen(noteId);
  };
  const graph = result?.status === "ready" ? result.graph : null,
    // Rebuild only for fields used by the graph.
    tags = snapshot?.tags,
    metadata = snapshot?.metadata,
    subjectRows = snapshot?.subjects?.length ? snapshot.subjects : null,
    memberships = subjectRows ? snapshot?.memberships : null,
    full = useMemo(
      () => (graph ? buildModel(graph, snapshot) : null),
      [graph, tags, metadata, subjectRows, memberships],
    ),
    large = !!full && full.notes.length > LARGE_LIBRARY,
    hide = hideChoice ?? large,
    // Thousands of hidden, unlinked dots must not shrink the linked ones.
    compact = large && hide && !!full?.groups,
    model = useMemo(() => {
      if (!compact || !full?.groups) return full;
      return { ...full, groups: full.groups.map(group => group.filter(i => full.notes[i]!.linked)) };
    }, [full, compact]),
    subjects = model?.subjects,
    target = subjects?.find(s => s.id === filter?.target) ?? subjects?.[0],
    only = !!target && filter?.only && target.id === filter.target,
    hidden = useMemo(() => new Set(filter?.hidden), [filter]),
    enabled = (id: string) => only ? id === target?.id : !hidden.has(id),
    selected = subjects?.filter(s => enabled(s.id)).length,
    visible = useMemo(() => {
      if (!model) return [];
      const rows = shown(model, hide);
      if (!subjects || (!only && !hidden.size)) return rows;
      return rows.filter(i => {
        const subject = model.notes[i]!.subject;
        return subject ? enabled(subject.id) : !only;
      });
    }, [model, hide, hidden, only, target]),
    label = useMemo(() => model ? countText(model, visible, selected) : "", [model, visible, selected]),
    found = useMemo(
      () => (model ? matches(model, visible, query) : []),
      [model, visible, query],
    ),
    searching = query.trim() !== "",
    ready = !!model?.notes.length && (!!subjects || model.links.length > 0),
    loading = !failed && !result,
    slow = useSlow(loading),
    arranging = useSlow(settling && view === "graph" && ready);
  const headingRef = useRouteHeading(
    heading,
    "graph",
    loading ? "pending" : "target",
  );

  const chooseSubjects = (next?: GraphMemory["filter"]) => {
    memory.camera = memory.centre = null;
    memory.filter = next;
    setFilter(next);
    setGoTo(null);
    step.current = -1;
  };
  const chooseHide = (value: boolean) => {
    if (large && subjects) memory.camera = null;
    memory.hideUnlinked = value;
    setHideChoice(value);
  };
  const chooseView = (value: "graph" | "list") => {
    if (!phone) writePreference("notes.graph.view", value);
    if (value === "list") memory.centre = null;
    setGoTo(null);
    setView(value);
  };
  const search = (value: string) => {
    step.current = -1;
    setGoTo(null);
    setQuery(value);
  };
  const switcher = ready && (
    <div className="graph-switch" role="group" aria-label="View">
      {(["graph", "list"] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => chooseView(value)}
        >
          {value === "graph" ? "Graph" : "List"}
        </button>
      ))}
    </div>
  );
  const field = (
    <label className="graph-find">
      <Search size={14} />
      <input
        type="search"
        aria-label="Find a note"
        placeholder="Find a note"
        autoComplete="off"
        autoFocus={finding}
        maxLength={200}
        value={query}
        onChange={(event) => search(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter" && found.length) {
            event.preventDefault();
            step.current = (step.current + 1) % found.length;
            const { noteId } = model!.notes[found[step.current]!]!;
            setGoTo({ noteId, serial: ++searchSerial.current });
          } else if (event.key === "Escape" && (query || finding)) {
            event.preventDefault();
            event.stopPropagation();
            if (!query) setFinding(false);
            search("");
          }
        }}
      />
      <span role="status">
        {searching &&
          (found.length ? countOf(found.length, "note") : "No match")}
      </span>
    </label>
  );
  const all = (
    <button type="button" onClick={onShowAll}>
      Show all notes
    </button>
  );
  const keyTags = useMemo(() => {
    if (!model || !colour) return [];
    const used = new Map<string, string>();
    for (const i of visible) {
      const tag = model.notes[i]!.tag;
      if (tag?.color) used.set(tag.name, tag.color);
    }
    return [...used].sort(([a], [b]) => a.localeCompare(b));
  }, [model, visible, colour]);
  const colouring = colour && !phone;

  let body: ReactNode = null;
  if (failed)
    body = (
      <Message
        failed
        title="Couldn’t load the graph"
        actions={
          <>
            <button
              type="button"
              className="primary"
              onClick={() => {
                memory.last = null;
                setFailed(false);
                setResult(null);
                setAttempt((value) => value + 1);
              }}
            >
              Try again
            </button>
            {all}
          </>
        }
      >
        Your notes are safe on this device.
      </Message>
    );
  else if (!result)
    body = slow && (
      <Message
        title={
          <>
            <i className="graph-spin" aria-hidden="true" />
            Loading graph…
          </>
        }
      />
    );
  else if (result.status === "invalid")
    body = (
      <Message
        title="Note links need repair"
        actions={
          <>
            <button type="button" className="primary" onClick={onRepair}>
              Review note links
            </button>
            {all}
          </>
        }
      >
        Review note-link recovery. Your notes are still available.
      </Message>
    );
  else if (result.status !== "ready")
    body = (
      <Message
        title={
          result.status === "pending"
            ? "Checking note links…"
            : "Note-link checking is paused"
        }
        actions={
          <>
            <button type="button" className="primary" onClick={onContinue}>
              Continue verification
            </button>
            {all}
          </>
        }
      >
        Complete checking to see how your notes connect.
      </Message>
    );
  else if (!model?.notes.length)
    body = (
      <Message
        title="No notes yet"
        actions={
          <button
            type="button"
            className="primary"
            disabled={readOnly}
            onClick={onNewNote}
          >
            <Plus size={13} />
            New note
          </button>
        }
      >
        Write notes, then type <code>[[</code> to link them.
      </Message>
    );
  else if (!ready)
    body = (
      <Message title="No links yet" actions={all}>
        Type <code>[[</code> in a note to link it to another.
      </Message>
    );
  else
    body = (
      <>
        {phone && switcher}
        {subjects && target && (
          <div className="graph-subjects" role="group" aria-label="Subjects shown">
            <button type="button" aria-pressed={!only && selected === subjects.length}
              onClick={() => chooseSubjects()}>All</button>
            {subjects.map(({ id, name, color }) => (
              <button key={id} type="button" aria-pressed={enabled(id)} onClick={() => {
                const off = subjects.filter(s => s.id === id ? enabled(id) : !enabled(s.id));
                chooseSubjects({ hidden: off.map(s => s.id), target: id });
              }}>
                <i style={{ color: `var(--subject-${color})` }} />{name}
              </button>
            ))}
            <span />
            <button type="button" aria-pressed={!!only}
              onClick={() => chooseSubjects(only ? undefined : { hidden: [], target: target.id, only: true })}>
              Only {target.name}
            </button>
          </div>
        )}
        {!phone && (
          <div className="graph-tools">
            <button
              type="button"
              aria-pressed={hide}
              onClick={() => chooseHide(!hide)}
            >
              Hide unlinked
            </button>
            {view === "graph" && (
              <button
                type="button"
                aria-pressed={colour}
                onClick={() => {
                  memory.colourByTag = !colour;
                  setColour(!colour);
                }}
              >
                Colour by tag
              </button>
            )}
            {arranging && (
              <span className="graph-status" role="status">
                <i className="graph-spin" aria-hidden="true" />
                Arranging notes…
              </span>
            )}
          </div>
        )}
        {large && hide && (
          <div className="graph-large">
            <span>Large library: showing linked notes only.</span>
            <button type="button" onClick={() => chooseHide(false)}>
              Show unlinked
            </button>
          </div>
        )}
        {view === "list" ? (
          <GraphList
            model={model}
            rows={found.length ? found : visible}
            current={goTo?.noteId ?? null}
            phone={phone}
            onOpen={open}
          />
        ) : (
          <Suspense fallback={<div className="graph-area" aria-busy="true" />}>
            <GraphCanvas
              model={model}
              visible={visible}
              found={found.length ? found : null}
              colourByTag={colouring}
              memory={memory}
              phone={phone}
              goTo={goTo}
              search={query.trim()}
              label={label}
              onOpen={open}
              onSettling={setSettling}
              onFailed={() => {
                setResult(null);
                setFailed(true);
              }}
            />
          </Suspense>
        )}
        {view === "graph" && colouring && (
          <div className="graph-key" role="note" aria-label="Tag colours">
            {keyTags.map(([name, color]) => (
              <span key={name} className="graph-tag">
                <i style={{ background: color }} />
                {name}
              </span>
            ))}
            <span className="graph-tag">
              <i />
              No tag
            </span>
          </div>
        )}
      </>
    );

  return (
    <section className="graph-page" aria-label="Graph" aria-busy={loading}>
      <header className="graph-heading">
        <h1 ref={headingRef} tabIndex={-1}>
          Graph
        </h1>
        {!!model?.notes.length && (
          <span className="graph-count" role="status">
            {label}
          </span>
        )}
        {ready && (
          <>
            {phone && finding && field}
            <div className="graph-actions">
              {phone ? (
                <button
                  type="button"
                  className="graph-find-open"
                  aria-label="Find a note"
                  aria-expanded={finding}
                  onClick={() => {
                    if (finding) search("");
                    setFinding(!finding);
                  }}
                >
                  <Search size={18} />
                </button>
              ) : (
                <>
                  {field}
                  {switcher}
                </>
              )}
            </div>
          </>
        )}
      </header>
      {body}
    </section>
  );
}
