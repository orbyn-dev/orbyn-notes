import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { NoteLinkService } from "../../src/links/contracts";
import { NoteLinksPanel } from "../../src/ui/NoteLinksPanel";

const tried = vi.hoisted(() => vi.fn());
vi.mock("../../src/ui/SmallGraph", () => {
  tried();
  throw new Error("This file could not be loaded.");
});

it("keeps the lists and the draft when the graph code cannot load", async () => {
  const token = { epoch: "e", revision: 1 }, none = () => () => {};
  const service = {
    admission: async () => ({ mode: "current", token, graph: "ready" }),
    backlinks: async () => ({ status: "ready", token, items: [{ sourceId: "b", sourceRevision: 1, title: "Weekly plan", occurrences: 1, snippet: "" }] }),
    outgoing: async () => ({ status: "ready", token, items: [] }),
    graph: async () => ({ status: "ready", token, graph: {
      notes: ["a", "b"].map((noteId) => ({ noteId, title: noteId, incoming: 0, outgoing: 0 })), links: [{ a: "a", b: "b" }] } }),
    subscribe: none, onInvalidate: none, cancelVerification: () => {},
  } as unknown as NoteLinkService;
  render(
    <>
      <textarea aria-label="Draft" defaultValue="Unsaved writing" />
      <NoteLinksPanel service={service} noteId="a" dirty={false} onOpen={vi.fn()} onClose={vi.fn()} />
    </>,
  );
  expect(await screen.findByRole("button", { name: /Weekly plan/ })).toBeVisible();
  await waitFor(() => expect(tried).toHaveBeenCalled());
  await waitFor(() => expect(document.querySelector(".graph-small")).toBeNull());
  expect(screen.getByRole("textbox", { name: "Draft" })).toHaveValue("Unsaved writing");
  expect(screen.getByRole("button", { name: /Weekly plan/ })).toBeVisible();
});
