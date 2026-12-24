import { useEffect, useRef } from "react";
import type { GraphModel } from "../graph/model";

// design: notes/graph-list
/** The graph as text: every note and count the picture shows. */
export function GraphList({
  model,
  rows,
  current,
  phone,
  onOpen,
}: {
  model: GraphModel;
  rows: readonly number[];
  current: number | null;
  phone: boolean;
  onOpen: (noteId: string) => void;
}) {
  const marked = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (current !== null) marked.current?.scrollIntoView?.({ block: "nearest" });
  }, [current]);
  return (
    <div className="graph-list">
      <table aria-label="Graph">
        <thead>
          <tr>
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
        <tbody>
          {rows.map((i) => {
            const note = model.notes[i]!;
            return (
              <tr
                key={note.noteId}
                ref={i === current ? marked : undefined}
                data-current={i === current || undefined}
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
