import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startLayout } from "../../src/graph/layoutClient";
import { around } from "../../src/graph/small";
import type { NoteGraph } from "../../src/links/contracts";
import { SmallGraph } from "../../src/ui/SmallGraph";
import { note, star } from "../graph/star";

vi.mock("../../src/graph/layoutClient", () => ({ startLayout: vi.fn() }));

const three: NoteGraph = {
  notes: [
    note("open", "Lisbon trip, May", 2, 1),
    note("spring", "Spring launch checklist", 9),
    note("packing", "Packing list", 4),
    note("weekly", "Weekly plan", 0),
  ],
  links: ["packing", "spring", "weekly"].map((id) => ({ a: "open", b: id })),
};
/** Names drawn since the canvas was last cleared. */
let names: string[] = [];
let texts: { text: string; x: number; y: number; align: unknown }[] = [];
function show(graph: NoteGraph | null, withPage = true) {
  const onOpen = vi.fn(), onOpenGraph = vi.fn();
  const element = (value: NoteGraph | null) => (
    <SmallGraph graph={value} noteId="open" onOpen={onOpen} onOpenGraph={withPage ? onOpenGraph : undefined} />
  );
  const view = render(element(graph));
  return { onOpen, onOpenGraph, container: view.container, show: (value: NoteGraph | null) => view.rerender(element(value)) };
}
const area = () => screen.getByRole("application");
const mouse = { pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true };
const press = (x: number, y: number, to = { x, y }) => {
  fireEvent.pointerDown(area(), { ...mouse, clientX: x, clientY: y });
  if (to.x !== x || to.y !== y) fireEvent.pointerMove(area(), { ...mouse, clientX: to.x, clientY: to.y });
  fireEvent.pointerUp(area(), { ...mouse, clientX: to.x, clientY: to.y });
};
const drawn = () => act(() => new Promise<void>((done) => setTimeout(done, 250)));
beforeEach(() => {
  names = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (own, key: string) =>
      key === "measureText"
        ? (text: string) => ({ width: text.length * 6 })
        : key === "clearRect"
          ? () => { names = []; texts = []; }
          : key === "fillText"
            ? (text: string, x: number, y: number) => { names.push(text); texts.push({ text, x, y, align: own.textAlign }); }
            : (own[key] ?? (() => {})),
    set: (own, key: string, value) => ((own[key] = value), true),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(324);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(196);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0, top: 0, right: 324, bottom: 196, width: 324, height: 196, x: 0, y: 0, toJSON: () => ({}),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("is one named Tab stop, already settled, with no worker and no zoom buttons", () => {
  show(three);
  expect(area()).toHaveAccessibleName("Small graph, 3 linked notes");
  expect(area()).toHaveAttribute("tabindex", "0");
  expect(startLayout).not.toHaveBeenCalled();
  expect(screen.queryByRole("group", { name: "Zoom" })).toBeNull();
  expect(screen.getByText("3 linked notes")).toBeVisible();
});
it("opens a neighbor on a click, but does nothing for the open note", () => {
  const { onOpen } = show(three);
  press(162, 98);
  expect(onOpen).not.toHaveBeenCalled();
  press(218, 36);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("spring");
});
it("never moves, so the panel can scroll", () => {
  const { onOpen } = show(three);
  expect(fireEvent.wheel(area(), { deltaY: 100 })).toBe(true);
  press(162, 150, { x: 60, y: 150 });
  expect(onOpen).not.toHaveBeenCalled();
  press(218, 36);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("spring");
});
it("moves from the open note with the arrow keys, opens with Enter and clears with Escape", () => {
  const { onOpen } = show(three);
  fireEvent.focus(area());
  fireEvent.keyDown(area(), { key: "ArrowUp" });
  expect(screen.getByRole("status")).toHaveTextContent("Spring launch checklist. Linked from 9. Links to 0.");
  expect(document.querySelector(".graph-key")).toBeNull();
  fireEvent.keyDown(area(), { key: "Enter" });
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("spring");
  fireEvent.keyDown(area(), { key: "Escape" });
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
it("reaches the only neighbor whichever arrow is pressed first", () => {
  const { onOpen } = show(star(1));
  fireEvent.keyDown(area(), { key: "ArrowRight" });
  fireEvent.keyDown(area(), { key: "Enter" });
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("n00");
});
it("names the open note and six others when there are many, and any note pointed at", async () => {
  show(star(46));
  await drawn();
  expect(names).toEqual(["open", "n00", "n01", "n02", "n03", "n04", "n05"]);
  const { positions, ranked } = around(star(46), "open")!, i = ranked[20]!;
  fireEvent.pointerMove(area(), { ...mouse, clientX: 162 + positions[i * 2]!, clientY: 98 + positions[i * 2 + 1]! });
  await drawn();
  expect(names).toEqual(["n20", "open"]);
  await act(() => new Promise<void>((done) => setTimeout(done, 550)));
  expect(document.querySelector(".graph-card")).toBeNull();
});
it("never writes another name over the open note's dot", async () => {
  // A narrow phone squeezes the picture, and names may then cover smaller dots.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(220);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(196);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0, top: 0, right: 220, bottom: 196, width: 220, height: 196, x: 0, y: 0, toJSON: () => ({}),
  });
  const graph = star(11);
  show({ ...graph, notes: graph.notes.map((n) => ({ ...n, title: `${n.title} with a name` })) });
  await drawn();
  const over = texts.filter(({ text, x, y, align }) => {
    const width = text.length * 6 + 6, left = align === "center" ? x - width / 2 : align === "left" ? x : x - width;
    return left < 114 && left + width > 106 && y - 11 < 102 && y + 4 > 94;
  });
  expect(texts.length).toBeGreaterThan(3);
  expect(over).toEqual([]);
});
it("follows a changed graph", () => {
  const view = show(three);
  view.show(star(2));
  expect(area()).toHaveAccessibleName("Small graph, 2 linked notes");
  press(162, 27);
  expect(view.onOpen).toHaveBeenCalledExactlyOnceWith("n00");
});
it("keeps its place while the graph is not here yet, and shows nothing without neighbors", () => {
  const { container, show: next } = show(null);
  expect(container.querySelector(".graph-small")).toHaveAttribute("aria-busy", "true");
  next({ notes: three.notes, links: [] });
  expect(container).toBeEmptyDOMElement();
});
it("offers Open in Graph only where there is a Graph page", () => {
  const { onOpenGraph } = show(three);
  fireEvent.click(screen.getByRole("button", { name: "Open in Graph" }));
  expect(onOpenGraph).toHaveBeenCalledOnce();
});
it("has no Open in Graph without one", () => {
  show(three, false);
  expect(screen.queryByRole("button", { name: "Open in Graph" })).toBeNull();
});
