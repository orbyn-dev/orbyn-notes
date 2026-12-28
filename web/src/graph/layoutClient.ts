import type { LayoutInput } from "./layout";

export type LayoutFrame = { positions: Float32Array; done: boolean };

/** Lays out numbered dots in a worker. Returns a function that ends it; no
 * frame or error arrives after that. */
export function startLayout(
  { count, links, start, movable, restart, groups }: LayoutInput,
  onFrame: (frame: LayoutFrame) => void,
  onError: () => void,
): () => void {
  let active = true,
    worker: Worker | undefined;
  const stop = () => {
    if (!active) return;
    active = false;
    worker?.terminate();
  };
  const fail = () => {
    if (!active) return;
    stop();
    onError();
  };
  try {
    worker = new Worker(new URL("./layout.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }: MessageEvent<LayoutFrame>) => {
      if (!active) return;
      if (data.done) stop();
      onFrame(data);
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    // Named one by one: titles, tags and note IDs must never reach the worker.
    worker.postMessage({ count, links, start, movable, restart, ...(groups && { groups }) });
  } catch {
    queueMicrotask(fail);
  }
  return stop;
}
