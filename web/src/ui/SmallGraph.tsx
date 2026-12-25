import { useMemo } from "react";
import { newMemory } from "../graph/memory";
import { around, smallText } from "../graph/small";
import type { NoteGraph } from "../links/contracts";
import { GraphCanvas } from "./GraphCanvas";
import { Graph } from "./icons";
import "../styles/graph.css";

const nothing = () => {};
// design: notes/graph-local
export function SmallGraph({
  graph,
  noteId,
  onOpen,
  onOpenGraph,
}: {
  /** null while it is being read. */
  graph: NoteGraph | null;
  noteId: string;
  onOpen: (noteId: string) => void;
  onOpenGraph?: () => void;
}) {
  const drawn = useMemo(() => {
    const small = graph && around(graph, noteId);
    if (!small) return null;
    const { model, positions, open, ranked, radii } = small;
    return {
      model,
      visible: [open, ...ranked],
      small: { open, radii },
      // Places already settled: nothing is laid out and no worker starts.
      memory: { ...newMemory(), last: { model, positions, settled: true } },
      ...smallText(small),
    };
  }, [graph, noteId]);
  if (graph && !drawn) return null;
  return (
    <div>
      <div className="graph-small" aria-busy={!drawn}>
        {drawn && (
          <GraphCanvas
            model={drawn.model}
            visible={drawn.visible}
            small={drawn.small}
            memory={drawn.memory}
            label={drawn.label}
            found={null}
            colourByTag={false}
            phone={false}
            goTo={null}
            search=""
            onOpen={onOpen}
            onSettling={nothing}
            onFailed={nothing}
          />
        )}
      </div>
      <div className="graph-small-foot">
        {drawn && (
          <>
            <span>{drawn.text}</span>
            {onOpenGraph && (
              <button type="button" onClick={onOpenGraph}>
                <Graph size={13} />
                Open in Graph
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
