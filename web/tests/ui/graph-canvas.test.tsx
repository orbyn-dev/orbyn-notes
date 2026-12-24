import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LayoutFrame } from "../../src/graph/layoutClient";
import type { LayoutInput } from "../../src/graph/layout";
import { newMemory } from "../../src/graph/memory";
import { buildModel, shown } from "../../src/graph/model";
import { GraphCanvas } from "../../src/ui/GraphCanvas";

const layout = vi.hoisted(() => ({
  runs: [] as { input: LayoutInput; frame: (value: LayoutFrame) => void; fail: () => void; stop: ReturnType<typeof vi.fn> }[],
}));
vi.mock("../../src/graph/layoutClient", () => ({
  startLayout: (input: LayoutInput, frame: (value: LayoutFrame) => void, fail: () => void) => {
    const stop = vi.fn();
    layout.runs.push({ input, frame, fail, stop });
    return stop;
  },
}));
const note = (noteId: string, title: string, incoming: number, outgoing: number) => ({ noteId, title, incoming, outgoing });
const notes = [note("a", "Lisbon trip, May", 2, 1), note("b", "Packing list", 1, 1), note("c", "Weekly plan", 0, 1)];
const make = (links = [{ a: "a", b: "b" }, { a: "a", b: "c" }], list = notes) => buildModel({ notes: list, links }, null);
const places = new Float32Array([0, 0, 100, 0, -100, 0]);
const camera = { x: 400, y: 300, scale: 1 };
const frame = (positions = places, done = true) => act(() => layout.runs.at(-1)!.frame({ positions: positions.slice(), done }));

type Extra = Partial<Pick<Parameters<typeof GraphCanvas>[0], "goTo" | "search">>;
function setup(options: { model?: ReturnType<typeof make>; memory?: ReturnType<typeof newMemory>; extra?: Extra } = {}) {
  const model = options.model ?? make(), memory = options.memory ?? newMemory();
  const calls = { onOpen: vi.fn(), onSettling: vi.fn(), onFailed: vi.fn() };
  const element = (value: typeof model, extra: Extra = {}) => (
    <GraphCanvas model={value} visible={shown(value, false)} found={null} colourByTag={false} memory={memory}
      phone={false} goTo={null} search="" label="3 notes · 2 links" {...calls} {...extra} />
  );
  const view = render(element(model, options.extra));
  return { ...view, ...calls, memory, show: (value: typeof model, extra?: Extra) => view.rerender(element(value, extra)), area: () => screen.getByRole("application") };
}
const press = (target: Element, x: number, y: number, to = { x, y }) => {
  const shared = { pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true };
  fireEvent.pointerDown(target, { ...shared, clientX: x, clientY: y });
  if (to.x !== x || to.y !== y) fireEvent.pointerMove(target, { ...shared, clientX: to.x, clientY: to.y });
  fireEvent.pointerUp(target, { ...shared, clientX: to.x, clientY: to.y });
};
beforeEach(() => {
  layout.runs.length = 0;
  document.documentElement.dataset.motion = "system";
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.motion;
});

it("is one named Tab stop", () => {
  const { area } = setup();
  expect(area()).toHaveAccessibleName("Note graph, 3 notes · 2 links");
  expect(area()).toHaveAttribute("tabindex", "0");
});
it("opens a note on a click, but not at the end of a drag", () => {
  const { area, memory, onOpen } = setup({ memory: { ...newMemory(), camera } });
  frame();
  press(area(), 500, 300);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("b");
  press(area(), 490, 300, { x: 500, y: 300 });
  expect(onOpen).toHaveBeenCalledOnce();
  expect(memory.camera).toMatchObject({ x: 410, y: 300 });
  press(area(), 700, 100);
  expect(onOpen).toHaveBeenCalledOnce();
});
it("picks a dot within 22 px of a finger", () => {
  const { area, onOpen } = setup({ memory: { ...newMemory(), camera } });
  frame();
  const touch = { pointerId: 2, pointerType: "touch", button: 0, isPrimary: true, clientX: 500, clientY: 321 };
  fireEvent.pointerDown(area(), touch);
  fireEvent.pointerUp(area(), touch);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("b");
});
it("moves, opens and clears by keyboard, and says where it is", () => {
  const { area, onOpen } = setup({ memory: { ...newMemory(), camera } });
  frame();
  fireEvent.focus(area());
  fireEvent.keyDown(area(), { key: "ArrowRight" });
  expect(screen.getByRole("status")).toHaveTextContent("Lisbon trip, May. Linked from 2. Links to 1.");
  fireEvent.keyDown(area(), { key: "ArrowLeft" });
  expect(screen.getByRole("status")).toHaveTextContent("Weekly plan. Linked from 0. Links to 1.");
  fireEvent.keyDown(area(), { key: "Enter" });
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("c");
  fireEvent.keyDown(area(), { key: "Escape" });
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
it("zooms from the buttons, and Fit goes back to following the graph", () => {
  document.documentElement.dataset.motion = "reduced";
  const { memory } = setup();
  frame();
  expect(memory.camera).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  const near = memory.camera!.scale;
  fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
  expect(memory.camera!.scale).toBeLessThan(near);
  fireEvent.click(screen.getByRole("button", { name: "Fit graph" }));
  expect(memory.camera).toBeNull();
});
it("keeps a chosen view while dots move", () => {
  const { area, memory } = setup();
  frame(places, false);
  expect(memory.camera).toBeNull();
  fireEvent.wheel(area(), { deltaY: -100, clientX: 400, clientY: 300 });
  const chosen = memory.camera;
  expect(chosen).not.toBeNull();
  frame(new Float32Array([0, 0, 900, 0, -900, 0]));
  expect(memory.camera).toEqual(chosen);
});
it("with reduced motion, shows only the settled graph", () => {
  document.documentElement.dataset.motion = "reduced";
  const { area, onOpen } = setup({ memory: { ...newMemory(), camera } });
  frame(places, false);
  press(area(), 500, 300);
  expect(onOpen).not.toHaveBeenCalled();
  frame();
  press(area(), 500, 300);
  expect(onOpen).toHaveBeenCalledOnce();
});
it("remembers places, and moves only what a new link touches", () => {
  const first = setup();
  frame();
  first.unmount();
  const second = setup({ memory: first.memory });
  expect(layout.runs).toHaveLength(1);
  second.show(make([{ a: "a", b: "b" }, { a: "a", b: "c" }, { a: "b", b: "c" }]));
  expect(layout.runs).toHaveLength(2);
  expect(layout.runs[1]!.input.start).toEqual(places);
  expect(Array.from(layout.runs[1]!.input.movable!)).toEqual([0, 1, 1]);
});
it("stops the layout when it goes away, and reports a failure", () => {
  const { unmount, onFailed, onSettling } = setup();
  expect(onSettling).toHaveBeenLastCalledWith(true);
  act(() => layout.runs[0]!.fail());
  expect(onFailed).toHaveBeenCalledOnce();
  unmount();
  expect(layout.runs[0]!.stop).toHaveBeenCalled();
});
it("lets a new search replace the note chosen from the last one", () => {
  const { show } = setup();
  const model = make();
  frame();
  show(model, { search: "trip", goTo: { noteId: "a", serial: 1 } });
  frame();
  expect(screen.getByRole("status")).toHaveTextContent("Lisbon trip, May.");
  show(model, { search: "weekly", goTo: null });
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
it("does not jump to an earlier search result when it opens again", () => {
  const first = setup();
  frame();
  first.unmount();
  const chosen = { x: 5, y: 6, scale: 2 };
  first.memory.camera = chosen;
  setup({ memory: first.memory, extra: { search: "trip", goTo: { noteId: "a", serial: 1 } } });
  expect(first.memory.camera).toEqual(chosen);
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
it("opens centered on a note, and stays with it until the dots stop", () => {
  const memory = { ...newMemory(), centre: "b" as string | null };
  const { area, onOpen } = setup({ memory });
  expect(screen.getByRole("status")).toHaveTextContent("Packing list. Linked from 1.");
  frame(places, false);
  expect(memory.centre).toBe("b");
  press(area(), 400, 300);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("b");
  frame(new Float32Array([0, 0, 100, 50, -100, 0]));
  expect(memory.camera).toEqual({ scale: 2, x: 200, y: 200 });
  expect(memory.centre).toBeNull();
  press(area(), 400, 300);
  expect(onOpen).toHaveBeenCalledTimes(2);
});
it("stops staying with the note once the person moves the view", () => {
  const memory = { ...newMemory(), centre: "b" as string | null };
  const { area } = setup({ memory });
  frame(places, false);
  press(area(), 300, 100, { x: 340, y: 100 });
  expect(memory.centre).toBeNull();
  expect(memory.camera).toEqual({ scale: 2, x: 240, y: 300 });
  frame(new Float32Array([0, 0, 500, 0, -100, 0]));
  expect(memory.camera).toEqual({ scale: 2, x: 240, y: 300 });
});
it("centers on a note even when it remembers another view and settled places", () => {
  const first = setup();
  frame();
  first.unmount();
  const memory = Object.assign(first.memory, { camera, centre: "c" });
  setup({ memory });
  expect(layout.runs).toHaveLength(1);
  expect(memory.camera).toEqual({ scale: 2, x: 600, y: 300 });
  expect(memory.centre).toBeNull();
});
it("ignores a note to center on that is no longer there", () => {
  const memory = { ...newMemory(), centre: "gone" as string | null };
  setup({ memory });
  frame();
  expect(memory.centre).toBeNull();
  expect(memory.camera).toBeNull();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
