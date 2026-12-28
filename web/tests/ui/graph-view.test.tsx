import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { newMemory } from "../../src/graph/memory";
import type { NoteGraph, NoteGraphQuery, NoteLinkService } from "../../src/links/contracts";
import type { LibrarySnapshot } from "../../src/library/contracts";
import { GraphView } from "../../src/ui/GraphView";

const canvas = vi.hoisted(() => ({ props: null as null | Parameters<typeof import("../../src/ui/GraphCanvas").GraphCanvas>[0] }));
vi.mock("../../src/ui/GraphCanvas", () => ({
  GraphCanvas: (props: NonNullable<typeof canvas.props>) => {
    canvas.props = props;
    return <div role="application" aria-label={`Note graph, ${props.label}`} />;
  },
}));
const token = { epoch: "e", revision: 1 };
const note = (noteId: string, title: string, incoming = 0, outgoing = 0) => ({ noteId, title, incoming, outgoing });
const graph: NoteGraph = {
  notes: [note("a", "Lisbon trip, May", 2, 1), note("b", "Biology: chapter 5", 3), note("c", "", 0, 1), note("d", "Biology notes"), note("e", "Trip", 0, 2)],
  links: [{ a: "a", b: "b" }, { a: "a", b: "c" }, { a: "a", b: "e" }],
};
const ready = (value: NoteGraph): NoteGraphQuery => ({ status: "ready", token, graph: value });
const progress = { verifiedNotes: 0, totalNotes: 5, verifiedHistory: 0, totalHistory: 0, utf8Units: 0, nodeVisits: 0 };
const snapshot = {
  tags: [{ id: "t", name: "study", color: "#16a34a", state: "active" }, { id: "p", name: "plain", color: null, state: "active" }],
  metadata: [{ noteId: "b", tagIds: ["t"] }, { noteId: "a", tagIds: ["p"] }],
} as unknown as LibrarySnapshot;
let narrow = false;

function setup(read: () => Promise<NoteGraphQuery>, memory = newMemory(), library = snapshot) {
  let changed = () => {};
  const service = {
    graph: vi.fn(read),
    subscribe: (listener: () => void) => { changed = listener; return () => {}; },
  } as unknown as NoteLinkService;
  const calls = { onOpen: vi.fn(), onContinue: vi.fn(), onRepair: vi.fn(), onShowAll: vi.fn(), onNewNote: vi.fn() };
  const view = render(<GraphView service={service} snapshot={library} memory={memory} heading={undefined} readOnly={false} {...calls} />);
  return { ...view, ...calls, service, memory, change: () => act(async () => changed()) };
}
const rows = () => screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent));

beforeEach(() => {
  localStorage.clear();
  canvas.props = null;
  narrow = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("650px") && narrow, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("says it is loading only after 400 ms", async () => {
  vi.useFakeTimers();
  setup(() => new Promise(() => {}));
  await act(() => vi.advanceTimersByTimeAsync(399));
  expect(screen.queryByText("Loading graph…")).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(screen.getByRole("heading", { name: "Loading graph…" })).toBeVisible();
});
it.each([
  ["no notes", ready({ notes: [], links: [] }), "No notes yet", "Write notes, then type [[ to link them.", ["New note"]],
  ["no links", ready({ notes: [note("a", "Private title")], links: [] }), "No links yet", "Type [[ in a note to link it to another.", ["Show all notes"]],
  ["pending", { status: "pending", progress }, "Checking note links…", "Complete checking to see how your notes connect.", ["Continue verification", "Show all notes"]],
  ["paused", { status: "paused-limit", progress }, "Note-link checking is paused", "Complete checking to see how your notes connect.", ["Continue verification", "Show all notes"]],
  ["repair", { status: "invalid", code: "index-invalid" }, "Note links need repair", "Review note-link recovery. Your notes are still available.", ["Review note links", "Show all notes"]],
] as [string, NoteGraphQuery, string, string, string[]][])("explains %s", async (_, result, title, text, buttons) => {
  const { container, onContinue, onRepair, onShowAll, onNewNote } = setup(async () => result);
  expect(await screen.findByRole("heading", { name: title })).toBeVisible();
  expect(container.querySelector(".graph-message p")).toHaveTextContent(text);
  expect(within(container.querySelector(".graph-message")! as HTMLElement).getAllByRole("button").map((b) => b.textContent)).toEqual(buttons);
  expect(container).not.toHaveTextContent("Private title");
  for (const name of buttons) fireEvent.click(screen.getByRole("button", { name }));
  const used = { "New note": onNewNote, "Show all notes": onShowAll, "Continue verification": onContinue, "Review note links": onRepair };
  for (const [name, call] of Object.entries(used)) expect(call).toHaveBeenCalledTimes(buttons.includes(name) ? 1 : 0);
});
it("offers another try after a failure, from reading or from layout", async () => {
  let fail = true;
  const { service } = setup(async () => { if (fail) throw new Error("no"); return ready(graph); });
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load the graphYour notes are safe on this device.");
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("application");
  act(() => canvas.props!.onFailed());
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("application");
  expect(service.graph).toHaveBeenCalledTimes(3);
});
it("ignores an older answer and reads again after a change", async () => {
  const waiting: ((value: NoteGraphQuery) => void)[] = [];
  const { change } = setup(() => new Promise((resolve) => waiting.push(resolve)));
  await change();
  await act(async () => waiting[1]!(ready(graph)));
  await screen.findByRole("application");
  await act(async () => waiting[0]!(ready({ notes: [], links: [] })));
  expect(screen.getByRole("application")).toHaveAccessibleName("Note graph, 5 notes · 3 links");
  await change();
  expect(screen.getByRole("application")).toBeInTheDocument();
  await act(async () => waiting[2]!({ status: "pending", progress }));
  expect(screen.queryByRole("application")).toBeNull();
});
it("lists the same notes, most linked first, and remembers the choice", async () => {
  const { onOpen, unmount } = setup(async () => ready(graph));
  await screen.findByRole("application");
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Note", "Tag", "Linked from ↓", "Links to"]);
  expect(screen.getByRole("columnheader", { name: "Linked from" })).toHaveAttribute("aria-sort", "descending");
  expect(rows()).toEqual([
    ["Biology: chapter 5", "study", "3", "0"], ["Lisbon trip, May", "plain", "2", "1"], ["Trip", "", "0", "2"],
    ["Untitled note", "", "0", "1"], ["Biology notes", "", "0", "0"],
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Lisbon trip, May" }));
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("a");
  expect(screen.queryByRole("button", { name: "Colour by tag" })).toBeNull();
  unmount();
  setup(async () => ready(graph));
  expect(await screen.findByRole("table")).toBeInTheDocument();
});
it("hides unlinked notes from the graph, count and list", async () => {
  const { memory } = setup(async () => ready(graph));
  await screen.findByRole("application");
  const hide = screen.getByRole("button", { name: "Hide unlinked" });
  expect(hide).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(hide);
  expect(screen.getByText("4 of 5 notes · 3 links")).toBeVisible();
  expect(canvas.props!.visible).toHaveLength(4);
  expect(memory.hideUnlinked).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  expect(rows()).toHaveLength(4);
});
it.each([[2000, false], [2001, true]])("with %i notes, starts with unlinked notes hidden: %s", async (count, hidden) => {
  const notes = Array.from({ length: count }, (_, i) => note(`n${i}`, `Note ${i}`, i ? 0 : 1, i === 1 ? 1 : 0));
  setup(async () => ready({ notes, links: [{ a: "n0", b: "n1" }] }));
  await screen.findByRole("application");
  expect(canvas.props!.visible).toHaveLength(hidden ? 2 : count);
  expect(!!screen.queryByText("Large library: showing linked notes only.")).toBe(hidden);
  if (!hidden) return;
  fireEvent.click(screen.getByRole("button", { name: "Show unlinked" }));
  expect(canvas.props!.visible).toHaveLength(count);
  expect(screen.queryByText("Large library: showing linked notes only.")).toBeNull();
});
it("sends a fresh canvas request on the first Enter after changing searches", async () => {
  setup(async () => ready(graph));
  await screen.findByRole("application");
  const field = screen.getByRole("searchbox", { name: "Find a note" });
  const find = (value: string) => {
    fireEvent.change(field, { target: { value } });
    fireEvent.keyDown(field, { key: "Enter" });
    return canvas.props!.goTo!;
  };
  const first = find("chapter 5");
  const second = find("biology notes");
  expect(second.noteId).not.toBe(first.noteId);
  expect(second.serial).not.toBe(first.serial);
});
it("finds notes, steps through them and clears", async () => {
  setup(async () => ready(graph));
  await screen.findByRole("application");
  const field = screen.getByRole("searchbox", { name: "Find a note" });
  const chosen = () => canvas.props!.model.notes.find((n) => n.noteId === canvas.props!.goTo!.noteId)!.title;
  fireEvent.change(field, { target: { value: "biology" } });
  expect(screen.getByText("2 notes")).toBeVisible();
  expect(canvas.props!.found).toHaveLength(2);
  fireEvent.keyDown(field, { key: "Enter" });
  expect(chosen()).toBe("Biology: chapter 5");
  fireEvent.keyDown(field, { key: "Enter" });
  expect(chosen()).toBe("Biology notes");
  fireEvent.keyDown(field, { key: "Enter" });
  expect(chosen()).toBe("Biology: chapter 5");
  fireEvent.change(field, { target: { value: "late check-in" } });
  expect(screen.getByText("No match")).toBeVisible();
  expect(canvas.props!.found).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  expect(rows()).toHaveLength(5);
  fireEvent.change(field, { target: { value: "biology" } });
  expect(rows()).toHaveLength(2);
  fireEvent.keyDown(field, { key: "Escape" });
  expect(field).toHaveValue("");
  expect(rows()).toHaveLength(5);
});
it("names each tag color in use", async () => {
  const { memory } = setup(async () => ready(graph));
  await screen.findByRole("application");
  fireEvent.click(screen.getByRole("button", { name: "Colour by tag" }));
  expect(memory.colourByTag).toBe(true);
  expect(canvas.props!.colourByTag).toBe(true);
  const key = screen.getByRole("note", { name: "Tag colours" });
  expect(Array.from(key.querySelectorAll(".graph-tag"), (tag) => tag.textContent)).toEqual(["study", "No tag"]);
});
it("says notes are being arranged only when it takes more than 400 ms", async () => {
  setup(async () => ready(graph));
  await screen.findByRole("application");
  vi.useFakeTimers();
  act(() => canvas.props!.onSettling(true));
  expect(screen.queryByText("Arranging notes…")).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(400));
  expect(screen.getByText("Arranging notes…")).toBeVisible();
  act(() => canvas.props!.onSettling(false));
  expect(screen.queryByText("Arranging notes…")).toBeNull();
});
it("starts phones on the list, with find behind a button and no extra controls", async () => {
  narrow = true;
  localStorage.setItem("notes.graph.view", "graph");
  const view = setup(async () => ready(graph));
  await screen.findByRole("table");
  expect(screen.queryByRole("button", { name: "Hide unlinked" })).toBeNull();
  expect(rows()[0]).toEqual(["Biology: chapter 5", "Linked from 3"]);
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Find a note" }));
  await waitFor(() => expect(screen.getByRole("searchbox", { name: "Find a note" })).toHaveFocus());
  fireEvent.click(screen.getByRole("button", { name: "Graph" }));
  expect(await screen.findByRole("application")).toBeInTheDocument();
  act(() => canvas.props!.onOpen("a"));
  view.unmount();
  const back = setup(async () => ready(graph), view.memory);
  expect(await screen.findByRole("application")).toBeInTheDocument();
  back.unmount();
  const fresh = setup(async () => ready(graph), view.memory);
  expect(await screen.findByRole("table")).toBeInTheDocument();
  fresh.unmount();
  setup(async () => ready(graph));
  fireEvent.click(await screen.findByRole("button", { name: "Graph" }));
  await screen.findByRole("application");
  expect(screen.queryByRole("button", { name: "Colour by tag" })).toBeNull();
});
it("keeps only nearby rows of a very long list, and never drops the focused one", async () => {
  const notes = Array.from({ length: 1500 }, (_, i) => note(`n${i}`, `Note ${i}`, 1500 - i, 1));
  const { container } = setup(async () => ready({ notes, links: [{ a: "n0", b: "n1" }] }));
  await screen.findByRole("application");
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  const table = screen.getByRole("table"), list = container.querySelector(".graph-list")!;
  expect(table).toHaveAttribute("aria-rowcount", "1501");
  expect(screen.getAllByRole("row").length).toBeLessThan(80);
  act(() => screen.getByRole("button", { name: "Note 0" }).focus());
  list.scrollTop = 44 * 1000;
  fireEvent.scroll(list);
  const far = await screen.findByRole("button", { name: "Note 1005" });
  expect(far.closest("tr")).toHaveAttribute("aria-rowindex", "1007");
  expect(screen.getByRole("button", { name: "Note 0" })).toHaveFocus();
  expect(screen.queryByRole("button", { name: "Note 500" })).toBeNull();
  // Find moves to a row that is not drawn yet.
  const field = screen.getByRole("searchbox", { name: "Find a note" });
  fireEvent.change(field, { target: { value: "note" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(await screen.findByRole("button", { name: "Note 0" })).toBeInTheDocument();
  expect(list.scrollTop).toBeLessThan(44);
});
it("keeps marking the found note after others are renumbered", async () => {
  let value = graph;
  const { change, container } = setup(async () => ready(value));
  await screen.findByRole("application");
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  const field = screen.getByRole("searchbox", { name: "Find a note" });
  fireEvent.change(field, { target: { value: "biology" } });
  fireEvent.keyDown(field, { key: "Enter" });
  const marked = () => container.querySelector("tr[data-current] button")?.textContent;
  expect(marked()).toBe("Biology: chapter 5");
  value = { notes: [note("0", "Biology zero"), ...graph.notes], links: graph.links };
  await change();
  expect(marked()).toBe("Biology: chapter 5");
});
it.each([["on a phone", true], ["when List was chosen last", false]])("shows the picture for a chosen note %s", async (_, phone) => {
  narrow = phone;
  localStorage.setItem("notes.graph.view", "list");
  setup(async () => ready(graph), { ...newMemory(), centre: "a" });
  expect(await screen.findByRole("application")).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
  expect(localStorage.getItem("notes.graph.view")).toBe("list");
});
it("comes back to the list chosen while the picture was still arriving at a note", async () => {
  const memory = { ...newMemory(), centre: "a" },
    { unmount } = setup(async () => ready(graph), memory);
  await screen.findByRole("application");
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  fireEvent.click(screen.getByRole("button", { name: /Biology: chapter 5/ }));
  unmount();
  setup(async () => ready(graph), memory);
  expect(await screen.findByRole("table")).toBeInTheDocument();
  expect(screen.queryByRole("application")).toBeNull();
});

it("toggles a subject across graph and list and shows only its notes", async () => {
  const library: LibrarySnapshot = { ...snapshot,
    subjects: [{ id: "bio", name: "Biology", color: "green", state: "active", topics: [],
      order: 0, examDate: null, revision: 1, createdAt: "", updatedAt: "" }],
    memberships: [{ noteId: "b", subjectId: "bio", topicId: null }],
  };
  setup(async () => ready(graph), newMemory(), library);
  await screen.findByRole("application");
  fireEvent.click(screen.getByRole("button", { name: "Biology" }));
  expect(canvas.props!.visible).not.toContain(1);
  fireEvent.click(screen.getByRole("button", { name: "Only Biology" }));
  expect(canvas.props!.visible).toEqual([1]);
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  expect(screen.getByRole("button", { name: "Biology: chapter 5" })).toBeVisible();
  expect(screen.queryByText("Lisbon trip, May")).toBeNull();
});
