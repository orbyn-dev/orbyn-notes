import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { NoteLinkService } from "../../src/links/contracts";
import { NoteLinksPanel } from "../../src/ui/NoteLinksPanel";

const code = vi.hoisted(() => {
  let arrive = () => {};
  const arrived = new Promise<void>((done) => { arrive = done; });
  return { asked: vi.fn(), arrived, arrive: () => arrive() };
});
vi.mock("../../src/ui/SmallGraph", async () => {
  code.asked();
  await code.arrived;
  return { SmallGraph: () => <div data-testid="small-graph" /> };
});

it("shows the graph when its code arrives while the links are being checked again", async () => {
  const token = { epoch: "e", revision: 1 }, none = () => () => {};
  let checked = true, changed = () => {};
  const answer = (value: object) => async () => checked ? { status: "ready", token, ...value } : { status: "pending", progress: {} };
  const service = {
    admission: async () => ({ mode: "current", token, graph: checked ? "ready" : "pending" }),
    backlinks: answer({ items: [{ sourceId: "b", sourceRevision: 1, title: "Weekly plan", occurrences: 1, snippet: "" }] }),
    outgoing: answer({ items: [] }),
    graph: answer({ graph: { notes: ["a", "b"].map((noteId) => ({ noteId, title: noteId, incoming: 0, outgoing: 0 })), links: [{ a: "a", b: "b" }] } }),
    subscribe: (listener: () => void) => { changed = listener; return () => {}; },
    onInvalidate: none, cancelVerification: () => {},
  } as unknown as NoteLinkService;
  const check = (value: boolean) => act(async () => { checked = value; changed(); });
  render(<NoteLinksPanel service={service} noteId="a" dirty={false} onOpen={vi.fn()} onClose={vi.fn()} />);
  await waitFor(() => expect(code.asked).toHaveBeenCalled());
  await check(false);
  await waitFor(() => expect(screen.queryByRole("button", { name: /Weekly plan/ })).toBeNull());
  await act(async () => { code.arrive(); await import("../../src/ui/SmallGraph"); });
  await check(true);
  expect(await screen.findByRole("button", { name: /Weekly plan/ })).toBeVisible();
  expect(await screen.findByTestId("small-graph")).toBeInTheDocument();
});
