import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GraphModel } from "../graph/model";

/** Longer lists draw only the rows near the view. */
const DRAW_ALL = 500,
  SPARE = 12;

// design: notes/graph-list
/** The graph as text: every note and count the picture shows. */
export function GraphList({
  model,
  rows,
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
  const current = rows.find((i) => model.notes[i]!.noteId === currentId) ?? null;
  const list = useRef<HTMLDivElement>(null),
    body = useRef<HTMLTableSectionElement>(null),
    marked = useRef<HTMLTableRowElement>(null),
    long = rows.length > DRAW_ALL,
    height = phone ? 52 : 44;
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
    <div ref={list} className="graph-list" onScroll={place}>
      <table
        aria-label="Graph"
        aria-rowcount={long ? rows.length + 1 : undefined}
      >
        <thead>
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
        </thead>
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
            const note = model.notes[i]!;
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
