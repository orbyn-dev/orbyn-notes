import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { countOf, type GraphModel } from "../graph/model";

/** Longer lists draw only the rows near the view. */
const DRAW_ALL = 500,
  SPARE = 12;

// design: notes-subjects/subjects-graph-list
// design: notes-subjects/subjects-graph-list-phone
// design: notes/graph-list
/** The graph as text: every note and count the picture shows. */
export function GraphList({
  model,
  rows: filtered,
  current: currentId,
  phone,
  onOpen,
}: {
  model: GraphModel;
  rows: readonly number[];
  current: string | null;
  phone: boolean;
  onOpen: (noteId: string) => void;
}) {
  // Negative indices let section headings scroll in the same virtual window.
  const { rows, counts } = useMemo(() => {
    const counts = new Map<number, number>();
    if (!model.groups) return { rows: filtered, counts };
    const visible = new Set(filtered), rows: number[] = [];
    model.groups.forEach((group, i) => {
      const notes = group.filter(n => visible.has(n));
      if (!notes.length) return;
      const header = -2 * (i + 1);
      if (model.subjects?.[i]) {
        counts.set(header, notes.length);
        rows.push(header);
      }
      if (!phone) rows.push(header + 1);
      for (const n of notes) rows.push(n);
    });
    return { rows, counts };
  }, [filtered, model, phone]);
  const current = filtered.find((i) => model.notes[i]!.noteId === currentId) ?? null;
  const list = useRef<HTMLDivElement>(null),
    body = useRef<HTMLTableSectionElement>(null),
    marked = useRef<HTMLTableRowElement>(null),
    long = rows.length > DRAW_ALL,
    height = model.groups ? (phone ? 56 : 40) : phone ? 52 : 44;
  const [first, setFirst] = useState(0),
    [fits, setFits] = useState(20),
    [held, setHeld] = useState<number | null>(null);
  const place = () => {
    const node = list.current;
    if (!node || !long) return;
    setFirst(Math.max(0, Math.floor(node.scrollTop / height) - SPARE));
    setFits(Math.ceil((node.clientHeight || 800) / height));
  };
  useLayoutEffect(() => {
    place();
    if (typeof ResizeObserver === "undefined" || !long) return;
    const watch = new ResizeObserver(place);
    watch.observe(list.current!);
    return () => watch.disconnect();
  }, [rows, long, height]);
  useEffect(() => {
    if (current === null) return;
    const node = list.current!;
    if (!long) {
      marked.current?.scrollIntoView?.({ block: "nearest" });
      return;
    }
    const top = rows.indexOf(current) * height,
      room = (node.clientHeight || 800) - (body.current?.offsetTop ?? 0) - height;
    if (top < node.scrollTop) node.scrollTop = top;
    else if (top > node.scrollTop + room) node.scrollTop = top - room;
    place();
  }, [currentId]);
  // The focused row stays, so scrolling away never loses the person's place.
  const kept = held === null ? -1 : rows.indexOf(held),
    drawn = long
      ? rows
          .slice(first, first + fits + SPARE * 2)
          .map((i, n) => [i, first + n] as const)
      : rows.map((i, n) => [i, n] as const);
  if (long && kept >= 0) {
    if (kept < first) drawn.unshift([held!, kept]);
    else if (kept >= first + fits + SPARE * 2) drawn.push([held!, kept]);
  }
  return (
    <div ref={list} className="graph-list" data-grouped={!!model.groups || undefined} onScroll={place}>
      <table
        aria-label="Graph"
        aria-rowcount={long ? rows.length + (model.groups ? 0 : 1) : undefined}
      >
        {!model.groups && <thead>
          <tr aria-rowindex={long ? 1 : undefined}>
            <th scope="col">Note</th>
            {!phone && <th scope="col">Tag</th>}
            <th scope="col" className="graph-number" aria-sort="descending">
              Linked from{!phone && <span aria-hidden="true"> ↓</span>}
            </th>
            {!phone && (
              <th scope="col" className="graph-number">
                Links to
              </th>
            )}
          </tr>
        </thead>}
        <tbody
          ref={body}
          data-long={long || undefined}
          style={long ? { height: rows.length * height } : undefined}
          onFocus={(event) =>
            setHeld(
              Number(
                (event.target as HTMLElement).closest("tr")?.dataset.index,
              ),
            )
          }
          onBlur={() => setHeld(null)}
        >
          {drawn.map(([i, n]) => {
            if (i < 0) {
              const subject = model.subjects![-i / 2 - 1];
              return (
                <tr key={`header:${i}`} aria-rowindex={n + 1}
                  style={long ? { top: n * height, height } : undefined}>
                  {subject ? (
                    <th className="graph-section" colSpan={phone ? 2 : 4}>
                      <i style={{ background: `var(--subject-${subject.color})` }} />
                      <bdi>{subject.name}</bdi> {countOf(counts.get(i)!, "note")}
                    </th>
                  ) : <>
                    <th>Item</th><th>Type</th><th>Topic</th><th className="graph-number">Connections</th>
                  </>}
                </tr>
              );
            }
            const note = model.notes[i]!;
            if (model.groups) return (
              <tr key={note.noteId} ref={i === current ? marked : undefined}
                data-index={i} data-current={i === current || undefined}
                aria-rowindex={n + 1} style={long ? { top: n * height, height } : undefined}>
                <td>
                  <button type="button" onClick={() => onOpen(note.noteId)}>
                    <i style={{ background: note.subject ? `var(--subject-${note.subject.color})` : "var(--g-dot)" }} />
                    <bdi>{note.title}{phone && <small>Note</small>}</bdi>
                  </button>
                </td>
                {!phone && <><td>Note</td><td>{note.topic}</td></>}
                <td className="graph-number">
                  {phone ? countOf(note.connections!, "connection") : note.connections}
                </td>
              </tr>
            );
            return (
              <tr
                key={note.noteId}
                ref={i === current ? marked : undefined}
                data-index={i}
                data-current={i === current || undefined}
                aria-rowindex={long ? n + 2 : undefined}
                style={long ? { top: n * height, height } : undefined}
              >
                <td>
                  <button type="button" onClick={() => onOpen(note.noteId)}>
                    <bdi>{note.title}</bdi>
                  </button>
                </td>
                {!phone && (
                  <td>
                    {note.tag && (
                      <span className="graph-tag">
                        <i style={note.tag.color ? { background: note.tag.color } : undefined} />
                        {note.tag.name}
                      </span>
                    )}
                  </td>
                )}
                <td className="graph-number">
                  {phone && "Linked from "}
                  {note.incoming.toLocaleString("en")}
                </td>
                {!phone && (
                  <td className="graph-number">
                    {note.outgoing.toLocaleString("en")}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
