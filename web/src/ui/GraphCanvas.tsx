import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  cardSpot,
  centreOn,
  fit,
  hit,
  nearest,
  placeLabels,
  zoomAt,
  type Box,
  type Camera,
  type Direction,
  type Label,
  type Point,
  type Size,
} from "../graph/geometry";
import {
  labelFont,
  paint,
  readPalette,
  screenRadii,
  type Palette,
} from "../graph/draw";
import { startLayout } from "../graph/layoutClient";
import { continueFrom, type GraphMemory } from "../graph/memory";
import { countOf, LARGE_LIBRARY, radius, type GraphModel } from "../graph/model";
import { SMALL_SIZE } from "../graph/small";
import { FitGraph, Minus, Plus } from "./icons";

// design: notes/graph
// design: notes/graph-highlight
const DRAG = 4,
  MOUSE_REACH = 4,
  TOUCH_REACH = 22,
  CARD_DELAY = 500,
  MANY = 200;
const ARROWS: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

export function prefersReducedMotion(): boolean {
  const choice = document.documentElement.dataset.motion;
  if (choice === "reduced") return true;
  if (choice === "on") return false;
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}
const shorten = (title: string) => {
  const letters = Array.from(title);
  return letters.length > 30 ? `${letters.slice(0, 29).join("")}…` : title;
};

type View = {
  positions: Float32Array | null;
  /** Dots may be drawn and picked. */
  ready: boolean;
  settled: boolean;
  size: Size;
  camera: Camera;
  palette: Palette | null;
  fade: number;
  /** What is highlighted, kept while it fades out. */
  lit: ReadonlySet<number> | null;
  center: number | null;
  frame: number;
  /** Measured names, since measuring is slow. */
  widths: Map<string, number>;
  move: { from: Camera; to: Camera; start: number; } | null;
  fading: { from: number; to: number; start: number } | null;
  /** Dots on their way in or out. */
  changing: { dots: ReadonlySet<number>; to: number; start: number } | null;
};

export function GraphCanvas({
  model,
  visible,
  found,
  colourByTag,
  memory,
  phone,
  goTo,
  search,
  label,
  small,
  onOpen,
  onSettling,
  onFailed,
}: {
  model: GraphModel;
  visible: readonly number[];
  found: readonly number[] | null;
  colourByTag: boolean;
  memory: GraphMemory;
  phone: boolean;
  goTo: { noteId: string; serial: number } | null;
  search: string;
  label: string;
  /** The graph beside an open note: it does not zoom or move. */
  small?: { open: number; radii: Float32Array };
  onOpen: (noteId: string) => void;
  onSettling: (moving: boolean) => void;
  onFailed: () => void;
}) {
  const area = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [focusId, setFocusId] = useState<string | null>(memory.centre),
    [hoverId, setHoverId] = useState<string | null>(null),
    [card, setCard] = useState<string | null>(null),
    [keyboard, setKeyboard] = useState(false),
    [waiting, setWaiting] = useState(false);
  const numbers = useMemo(
    () => new Map(model.notes.map((note, i) => [note.noteId, i])),
    [model],
  );
  const shown = useMemo(() => {
    const flags = new Uint8Array(model.notes.length);
    for (const i of visible) flags[i] = 1;
    return flags;
  }, [model, visible]);
  const base = useMemo(
      () => small?.radii ?? Float32Array.from(model.notes, radius),
      [model, small],
    ),
    // The open note is already here, so it cannot be chosen.
    choices = useMemo(
      () => (small ? visible.filter((i) => i !== small.open) : visible),
      [visible, small],
    );
  const find = (id: string | null) => {
      const i = id === null ? undefined : numbers.get(id);
      return i !== undefined && shown[i] ? i : null;
    },
    focused = find(focusId),
    hovered = find(hoverId),
    center = hovered ?? focused;
  const lit = useMemo(
    () =>
      center !== null
        ? new Set([center, ...model.neighbors[center]!])
        : found?.length
          ? new Set(found)
          : null,
    [center, found, model],
  );
  const view = useRef<View>({
    positions: null,
    ready: false,
    settled: false,
    size: { width: 0, height: 0 },
    camera: { x: 0, y: 0, scale: 1 },
    palette: null,
    fade: 0,
    lit: null,
    center: null,
    frame: 0,
    widths: new Map(),
    move: null,
    fading: null,
    changing: null,
  }).current;
  const latest = useRef({ numbers, small, choices, model, visible, shown, base, focused, colourByTag, phone, keyboard, memory, onOpen, onSettling, onFailed });
  latest.current = { numbers, small, choices, model, visible, shown, base, focused, colourByTag, phone, keyboard, memory, onOpen, onSettling, onFailed };

  const fitted = (): Camera => {
    if (latest.current.small)
      return {
        scale: Math.min(1, view.size.width / SMALL_SIZE.width),
        x: view.size.width / 2,
        y: view.size.height / 2,
      };
    const { model, phone } = latest.current,
      // Hiding notes must not move the others, so a fit covers all of them. In a
      // large library the hidden ones would shrink the graph to a small patch.
      visible =
        model.notes.length > LARGE_LIBRARY ? latest.current.visible : model.ranked;
    if (model.groups) {
      const corners: number[] = [];
      model.groups.forEach((group, i) => {
        if (!group.some(n => latest.current.shown[n])) return;
        const corner = model.notes.length + 2 * i;
        corners.push(corner, corner + 1);
      });
      return fit(view.positions!, corners, view.size, { left: 26, right: 26, top: phone ? 38 : 44, bottom: phone ? 38 : 60 });
    }
    return fit(
      view.positions!,
      visible,
      view.size,
      visible.length > MANY
        ? { left: 20, top: 16, right: 20, bottom: 24 }
        : phone
          ? { left: 26, top: 24, right: 26, bottom: 40 }
          : undefined,
    );
  };
  /** Where the view belongs when the person has not moved it. */
  const resting = (): Camera => {
    const { memory, numbers, shown } = latest.current,
      i = memory.centre === null ? undefined : numbers.get(memory.centre);
    return i !== undefined && shown[i]
      ? centreOn(view.positions!, i, view.size, Math.max(1, fitted().scale))
      : (memory.camera ?? fitted());
  };
  /** Once nothing moves, the view on a chosen note is an ordinary view. */
  const arrive = () => {
    const { memory, numbers, shown } = latest.current;
    if (memory.centre === null || !view.settled || !view.size.width) return;
    const i = numbers.get(memory.centre);
    if (i !== undefined && shown[i]) view.camera = memory.camera = resting();
    memory.centre = null;
  };
  const radii = () =>
    screenRadii(latest.current.base, view.camera.scale, latest.current.phone);
  const project = (i: number): Point => ({
    x: view.positions![i * 2]! * view.camera.scale + view.camera.x,
    y: view.positions![i * 2 + 1]! * view.camera.scale + view.camera.y,
  });

  function names(ctx: CanvasRenderingContext2D, sizes: Float32Array): Label[] {
    const { small, model, visible, phone, keyboard, colourByTag } = latest.current,
      { width, height } = view.size,
      many = visible.length > MANY,
      zoomed = view.camera.scale / fitted().scale;
    let order = visible,
      limit = view.settled
        ? Math.min(60, Math.round((phone ? 8 : many ? 18 : 14) * Math.max(1, zoomed) ** 2))
        : 5,
      must = 3;
    if (small) must = limit = visible.length > 9 ? 7 : visible.length;
    if (view.lit) {
      const lit = view.lit;
      order = visible.filter((i) => lit.has(i));
      if (view.center !== null)
        order = [view.center, ...order.filter((i) => i !== view.center)];
      limit = Math.min(30, order.length);
      must = limit;
    }
    const open = small && project(small.open),
      dot = small ? sizes[small.open]! : 0;
    const blocked: Box[] = open
      ? [{ left: open.x - dot, top: open.y - dot, right: open.x + dot, bottom: open.y + dot }]
      : [
          phone
            ? model.groups
              ? { left: width - 164, top: height - 78, right: width, bottom: height }
              : { left: width - 78, top: height - 164, right: width, bottom: height }
            : { left: width - 62, top: height - 116, right: width, bottom: height },
        ];
    if (!small && (keyboard || colourByTag))
      blocked.push({ left: 0, top: height - 60, right: 380, bottom: height });
    model.subjects?.forEach((_, i) => {
      if (!model.groups![i]!.some(n => latest.current.shown[n])) return;
      const corner = model.notes.length + 2 * i;
      const { x, y } = project(corner);
      blocked.push({ left: x, right: project(corner + 1).x, top: y - 22, bottom: y - 6 });
    });
    ctx.font = labelFont(view.palette!, !!view.lit);
    return placeLabels({
      order,
      positions: view.positions!,
      radii: sizes,
      camera: view.camera,
      size: view.size,
      text: (i) => shorten(model.notes[i]!.title),
      measure: (text) => {
        const key = ctx.font + text;
        let width = view.widths.get(key);
        if (width === undefined) {
          if (view.widths.size > 4000) view.widths.clear();
          width = ctx.measureText(text).width + 6;
          view.widths.set(key, width);
        }
        return width;
      },
      blocked,
      limit,
      must,
      ignore: many ? 5.5 : 0,
    });
  }

  function draw(now: number) {
    view.frame = 0;
    if (!view.ready || !view.positions) return;
    if (view.move) {
      const t = Math.min(1, (now - view.move.start) / 200),
        ease = 1 - (1 - t) ** 3,
        { from, to } = view.move,
        mix = (a: number, b: number) => a + (b - a) * ease;
      view.camera = {
        x: mix(from.x, to.x),
        y: mix(from.y, to.y),
        scale: mix(from.scale, to.scale),
      };
      if (t === 1) view.move = null;
    } else view.camera = resting();
    if (view.fading) {
      const { from, to, start } = view.fading,
        t = Math.min(1, (now - start) / (to ? 150 : 105));
      view.fade = from + (to - from) * t;
      if (t === 1) {
        view.fading = null;
        if (!to) view.lit = null;
      }
    }
    let changing: { dots: ReadonlySet<number>; alpha: number } | null = null;
    if (view.changing) {
      const { dots, to, start } = view.changing,
        t = Math.min(1, (now - start) / (to ? 150 : 105));
      if (t === 1) view.changing = null;
      else changing = { dots, alpha: to ? t : 1 - t };
    }
    const node = canvas.current,
      ctx = node?.getContext("2d");
    if (node) node.dataset.ready = "true";
    if (node && ctx && view.size.width && view.size.height) {
      const density = Math.min(2, window.devicePixelRatio || 1),
        width = Math.round(view.size.width * density),
        height = Math.round(view.size.height * density);
      if (node.width !== width || node.height !== height) {
        node.width = width;
        node.height = height;
      }
      view.palette ??= readPalette(area.current!);
      const { small, model, visible, shown, focused, colourByTag } = latest.current,
        sizes = radii();
      paint(ctx, {
        model,
        positions: view.positions,
        visible,
        shown,
        radii: sizes,
        camera: view.camera,
        size: view.size,
        density,
        palette: view.palette,
        lit: view.lit,
        center: view.center,
        open: small?.open ?? null,
        fade: view.fade,
        focused,
        colourByTag,
        labels: names(ctx, sizes),
        changing,
      });
    }
    if (view.move || view.fading || view.changing) redraw();
  }
  function redraw() {
    if (!view.frame) view.frame = requestAnimationFrame((now) => drawNow.current(now));
  }
  const drawNow = useRef(draw);
  drawNow.current = draw;

  /** null goes back to keeping everything in view. */
  function moveTo(target: Camera | null, animate: boolean) {
    if (!view.positions) return;
    const to = target ?? fitted();
    memory.camera = target;
    memory.centre = null;
    setCard(null);
    if (animate && !prefersReducedMotion())
      view.move = {
        from: view.camera,
        to,
        start: performance.now(),
      };
    else {
      view.move = null;
      view.camera = to;
    }
    redraw();
  }
  const destination = () => view.move?.to ?? view.camera;
  function zoom(factor: number, at?: Point, animate = true) {
    if (!view.ready) return;
    moveTo(
      zoomAt(
        destination(),
        factor,
        at ?? { x: view.size.width / 2, y: view.size.height / 2 },
        fitted().scale / 2,
      ),
      animate,
    );
  }
  function reveal(i: number, always: boolean) {
    if (small) return;
    const { x, y } = project(i),
      { width, height } = view.size;
    if (!always && x > 24 && y > 24 && x < width - 24 && y < height - 24) return;
    moveTo(centreOn(view.positions!, i, view.size, destination().scale), true);
  }

  // Layout. Everything is laid out once; hiding notes only hides dots.
  useLayoutEffect(() => {
    const next = continueFrom(memory.last, model);
    if (model.groups || memory.last?.model.groups) {
      view.changing = null;
      view.move = null;
      if (!!model.groups !== !!memory.last?.model.groups) memory.camera = null;
    }
    setHoverId(null);
    setCard(null);
    const accept = (positions: Float32Array, settled: boolean) => {
      const first = !view.ready;
      view.positions = positions;
      view.settled = settled;
      view.ready = settled || !prefersReducedMotion();
      memory.last = { model, positions, settled };
      if (view.ready && first && !view.move) view.camera = resting();
      arrive();
      if (settled) setWaiting(false);
      redraw();
    };
    if (next.positions) {
      accept(next.positions, true);
      latest.current.onSettling(false);
      return;
    }
    view.settled = false;
    // Until the first frame arrives, old positions no longer match the numbers.
    view.ready = false;
    latest.current.onSettling(true);
    const timer = setTimeout(() => setWaiting(prefersReducedMotion()), 400);
    const stop = startLayout(
      next.layout,
      ({ positions, done }) => {
        accept(positions, done);
        if (done) {
          clearTimeout(timer);
          latest.current.onSettling(false);
        }
      },
      () => latest.current.onFailed(),
    );
    return () => {
      clearTimeout(timer);
      setWaiting(false);
      stop();
    };
  }, [model, memory]);

  useLayoutEffect(() => {
    const node = area.current!;
    const measure = () => {
      // Not the bounding box, which is smaller while a dialog scales in.
      view.size = { width: node.clientWidth, height: node.clientHeight };
      if (view.ready && !view.move) view.camera = resting();
      arrive();
      redraw();
    };
    measure();
    const sizes =
        typeof ResizeObserver === "undefined"
          ? null
          : new ResizeObserver(measure),
      theme = new MutationObserver(() => {
        view.palette = null;
        redraw();
      });
    sizes?.observe(node);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    void document.fonts?.ready.then(() => {
      view.widths.clear();
      redraw();
    });
    return () => {
      sizes?.disconnect();
      theme.disconnect();
      if (view.frame) cancelAnimationFrame(view.frame);
      view.frame = 0;
    };
  }, [memory]);

  useLayoutEffect(() => {
    const to = lit ? 1 : 0;
    if (lit) {
      view.lit = lit;
      view.center = center;
    }
    if (prefersReducedMotion()) {
      view.fading = null;
      view.fade = to;
      if (!lit) view.lit = null;
    } else if (view.fade !== to || view.fading)
      view.fading = { from: view.fade, to, start: performance.now() };
    redraw();
  }, [lit, center]);
  const cardBox = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = cardBox.current,
      index = card === null ? undefined : numbers.get(card);
    if (!node || index === undefined || !view.positions) return;
    const ctx = canvas.current?.getContext("2d"),
      sizes = radii();
    view.palette ??= readPalette(area.current!);
    const { x, y } = cardSpot(
      project(index),
      sizes[index]!,
      { width: node.offsetWidth, height: node.offsetHeight },
      view.size,
      ctx ? names(ctx, sizes).map((label) => label.box) : [],
    );
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
  }, [card]);
  const drawn = useRef({ model, visible });
  useLayoutEffect(() => {
    const before = drawn.current;
    drawn.current = { model, visible };
    if (before.model !== model || before.visible === visible) return;
    if (model.groups) {
      setCard(null);
      setHoverId(null);
      if (view.ready) moveTo(null, true);
    }
    const was = new Set(before.visible),
      added = visible.filter((i) => !was.has(i)),
      dots = added.length ? added : before.visible.filter((i) => !shown[i]);
    view.changing =
      dots.length && !prefersReducedMotion()
        ? { dots: new Set(dots), to: added.length ? 1 : 0, start: performance.now() }
        : null;
  }, [model, visible]);
  useEffect(redraw, [visible, colourByTag, keyboard, focused, phone]);

  // The view moves for a search only when every match is out of sight.
  useEffect(() => {
    if (!found?.length || !view.ready) return;
    const { width, height } = view.size;
    if (
      found.some((i) => {
        const { x, y } = project(i);
        return x >= 0 && y >= 0 && x <= width && y <= height;
      })
    )
      return;
    reveal(found[0]!, true);
  }, [found]);
  // A new search replaces whatever was chosen before it.
  const searched = useRef(search);
  useEffect(() => {
    if (searched.current === search) return;
    searched.current = search;
    setFocusId(null);
  }, [search]);
  // Opening the graph again must not repeat an earlier jump.
  const arrived = useRef(goTo?.serial);
  useEffect(() => {
    if (!goTo || arrived.current === goTo.serial || !view.ready) return;
    arrived.current = goTo.serial;
    const index = numbers.get(goTo.noteId);
    if (index === undefined) return;
    setFocusId(goTo.noteId);
    reveal(index, true);
  }, [goTo?.serial]);

  const pointers = useRef(new Map<number, Point>()),
    press = useRef<{ at: Point; index: number | null; moved: boolean } | null>(
      null,
    ),
    cardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const point = (event: { clientX: number; clientY: number }): Point => {
    const box = area.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const pick = (at: Point, touch: boolean) => {
    if (!view.ready || !view.positions) return null;
    const { choices } = latest.current,
      sizes = radii(),
      exact = hit(view.positions, choices, sizes, view.camera, at, MOUSE_REACH);
    return exact !== null || !touch
      ? exact
      : hit(view.positions, choices, sizes.fill(0), view.camera, at, TOUCH_REACH);
  };
  const endCard = () => {
    if (cardTimer.current) clearTimeout(cardTimer.current);
    cardTimer.current = null;
    setCard(null);
  };
  useEffect(() => () => {
    if (cardTimer.current) clearTimeout(cardTimer.current);
  }, []);
  function hover(index: number | null) {
    const id = index === null ? null : model.notes[index]!.noteId;
    if (id === hoverId) return;
    const showing = card !== null;
    setHoverId(id);
    endCard();
    if (index === null || id === null || small) return;
    if (showing) setCard(id);
    else cardTimer.current = setTimeout(() => setCard(id), CARD_DELAY);
  }

  // React's wheel listener is passive, so the page would scroll too.
  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  wheel.current = (event) => {
    event.preventDefault();
    const step = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    hover(null);
    zoom(
      Math.exp(-Math.max(-240, Math.min(240, step)) * (event.ctrlKey ? 0.01 : 0.002)),
      point(event),
      false,
    );
  };
  const still = !!small;
  useEffect(() => {
    if (still) return;
    const node = area.current!,
      listen = (event: WheelEvent) => wheel.current(event);
    node.addEventListener("wheel", listen, { passive: false });
    return () => node.removeEventListener("wheel", listen);
  }, [still]);

  const said = focused === null ? null : model.notes[focused]!,
    told = card ? model.notes[numbers.get(card) ?? -1] : undefined;
  return (
    <div className="graph-area">
      <div
        ref={area}
        className="graph-canvas"
        role="application"
        aria-label={small ? label : `Note graph, ${label}`}
        tabIndex={0}
        data-pointing={hovered !== null}
        onFocus={(event) => {
          let byKey = false;
          try {
            byKey = event.currentTarget.matches(":focus-visible");
          } catch {
            /* Older engines without the selector get no key hint. */
          }
          setKeyboard(byKey);
        }}
        onBlur={() => setKeyboard(false)}
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || !view.ready)
            return;
          const direction = ARROWS[event.key];
          if (direction) {
            event.preventDefault();
            setKeyboard(true);
            const from = focused ?? small?.open ?? null,
              next =
                (from === null
                  ? null
                  : nearest(view.positions!, choices, from, direction)) ??
                (focused === null ? choices[0] : null);
            if (next === null || next === undefined) return;
            hover(null);
            setFocusId(model.notes[next]!.noteId);
            reveal(next, false);
          } else if (event.key === "Enter" && focused !== null) {
            event.preventDefault();
            onOpen(model.notes[focused]!.noteId);
          } else if (event.key === "Escape" && (focused !== null || hovered !== null)) {
            event.preventDefault();
            event.stopPropagation();
            setFocusId(null);
            hover(null);
          }
        }}
        onPointerDown={(event) => {
          if (event.button) return;
          const at = point(event);
          pointers.current.set(event.pointerId, at);
          event.currentTarget.setPointerCapture?.(event.pointerId);
          press.current =
            pointers.current.size === 1
              ? { at, index: pick(at, event.pointerType === "touch"), moved: false }
              : { at, index: null, moved: true };
        }}
        onPointerMove={(event) => {
          const at = point(event),
            before = pointers.current.get(event.pointerId);
          if (!before) {
            if (event.pointerType !== "touch") hover(pick(at, false));
            return;
          }
          if (pointers.current.size === 2) {
            const other = [...pointers.current].find(([id]) => id !== event.pointerId)![1],
              was = Math.hypot(before.x - other.x, before.y - other.y),
              now = Math.hypot(at.x - other.x, at.y - other.y),
              middle = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
            pointers.current.set(event.pointerId, at);
            if (small || !view.ready || was < 1) return;
            const next = zoomAt(view.camera, now / was, middle, fitted().scale / 2);
            moveTo(
              { ...next, x: next.x + (at.x - before.x) / 2, y: next.y + (at.y - before.y) / 2 },
              false,
            );
            return;
          }
          const start = press.current;
          if (!start) return;
          if (!start.moved && Math.hypot(at.x - start.at.x, at.y - start.at.y) <= DRAG)
            return;
          start.moved = true;
          hover(null);
          pointers.current.set(event.pointerId, at);
          if (view.ready && !small)
            moveTo(
              { ...view.camera, x: view.camera.x + at.x - before.x, y: view.camera.y + at.y - before.y },
              false,
            );
        }}
        onPointerUp={(event) => {
          const start = press.current;
          pointers.current.delete(event.pointerId);
          if (pointers.current.size) return;
          press.current = null;
          if (!start || start.moved || start.index === null) return;
          if (pick(point(event), event.pointerType === "touch") === start.index)
            onOpen(model.notes[start.index]!.noteId);
        }}
        onPointerCancel={(event) => {
          pointers.current.delete(event.pointerId);
          if (!pointers.current.size) press.current = null;
        }}
        onPointerLeave={() => {
          if (!pointers.current.size) hover(null);
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
        {told && card && (
          <div ref={cardBox} className="graph-card" aria-hidden="true">
            <b dir="auto">{told.title}</b>
            <span>
              {told.connections === undefined ? `Linked from ${told.incoming} · Links to ${told.outgoing}`
                : [told.subject?.name, countOf(told.connections, "connection")].filter(Boolean).join(" · ")}
            </span>
            {told.tag && (
              <span className="graph-tag">
                <i style={told.tag.color ? { background: told.tag.color } : undefined} />
                {told.tag.name}
              </span>
            )}
          </div>
        )}
        {waiting && (
          <p className="graph-waiting">
            <i className="graph-spin" aria-hidden="true" />
            Arranging notes…
          </p>
        )}
      </div>
      <span className="graph-said" role="status">
        {said && (said.connections !== undefined
          ? [said.subject?.name, said.title, countOf(said.connections, "connection")].filter(Boolean).join(". ")
          : `${said.title}. Linked from ${said.incoming}. Links to ${said.outgoing}.`)}
      </span>
      {keyboard && !colourByTag && !small && (
        <div className="graph-key" aria-hidden="true">
          <span>
            <kbd>← ↑ ↓ →</kbd>Move
          </span>
          <span>
            <kbd>⏎</kbd>Open
          </span>
          <span>
            <kbd>Esc</kbd>Clear
          </span>
        </div>
      )}
      {!small && (
        <div className="graph-zoom" role="group" aria-label="Zoom">
          <button type="button" aria-label="Zoom in" onClick={() => zoom(1.5)}>
            <Plus size={16} />
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}>
            <Minus size={16} />
          </button>
          <button type="button" aria-label="Fit graph" onClick={() => moveTo(null, true)}>
            <FitGraph size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
