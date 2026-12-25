// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startLayout } from "../../src/graph/layoutClient";

class FakeWorker {
  static last: FakeWorker;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onmessageerror: ((event: unknown) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    FakeWorker.last = this;
  }
}
beforeEach(() => vi.stubGlobal("Worker", FakeWorker));
afterEach(() => vi.unstubAllGlobals());
const input = { count: 1, links: new Uint32Array(), start: new Float32Array(2), movable: new Uint8Array(1) };
const frame = { positions: new Float32Array(2), done: false };

it("sends numbers only, and nothing after it is stopped", () => {
  const onFrame = vi.fn(), onError = vi.fn();
  const stop = startLayout({ ...input, title: "Private" } as typeof input, onFrame, onError);
  const worker = FakeWorker.last;
  expect(Object.keys(worker.postMessage.mock.calls[0]![0]).sort()).toEqual(["count", "links", "movable", "restart", "start"]);
  worker.onmessage!({ data: frame });
  expect(onFrame).toHaveBeenCalledExactlyOnceWith(frame);
  const late = worker.onmessage!;
  stop();
  expect(worker.terminate).toHaveBeenCalledOnce();
  late({ data: frame });
  expect(onFrame).toHaveBeenCalledOnce();
  expect(onError).not.toHaveBeenCalled();
});
it("tells the worker to arrange an interrupted graph fully", () => {
  startLayout({ ...input, restart: true }, vi.fn(), vi.fn());
  expect(FakeWorker.last.postMessage.mock.calls[0]![0]).toMatchObject({ restart: true });
});
it("ends the worker when the layout is done", () => {
  const onFrame = vi.fn();
  startLayout(input, onFrame, vi.fn());
  FakeWorker.last.onmessage!({ data: { ...frame, done: true } });
  expect(onFrame).toHaveBeenCalledOnce();
  expect(FakeWorker.last.terminate).toHaveBeenCalledOnce();
});
it("reports a failure once", () => {
  const onError = vi.fn();
  startLayout(input, vi.fn(), onError);
  const fail = FakeWorker.last.onerror!;
  fail({});
  fail({});
  expect(onError).toHaveBeenCalledOnce();
  expect(FakeWorker.last.terminate).toHaveBeenCalledOnce();
});
it("reports a worker that cannot start", async () => {
  vi.stubGlobal("Worker", class { constructor() { throw new Error("blocked"); } });
  const onError = vi.fn();
  startLayout(input, vi.fn(), onError);
  await Promise.resolve();
  expect(onError).toHaveBeenCalledOnce();
});
