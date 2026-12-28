// Test-only entry. Never imported by the production application.
import { createRoot } from "react-dom/client";
import { establish } from "../../src/account/session";
import { openNotesStore } from "../../src/data";
import {
  mutateRecord,
  newWrappingKey,
  readRecord,
  wrappingSecret,
  type DeviceRecord,
} from "../../src/data/database";
import { DesktopShell } from "../../src/desktop/DesktopShell";
import { DeviceKeys, loadEngine } from "../../src/data/engine";
import type { NoteDocument } from "../../src/domain/contracts";
import { newMemory } from "../../src/graph/memory";
import type { LibrarySnapshot } from "../../src/library/contracts";
import type {
  NoteGraph,
  NoteGraphQuery,
  NoteLinkService,
} from "../../src/links/contracts";
import { createNoteLinkService } from "../../src/links/store";
import { applyInitialPreferences } from "../../src/ui/primitives";
import { Workspace } from "../../src/ui/Workspace";
import { sampleLinks, sampleNotes } from "./graph-sample";
import "../../src/styles/app.css";
import "@fontsource/geist/400.css";
import "@fontsource/geist/500.css";

const identity = {
  accountId: "99999999-9999-4999-8999-999999999999",
  deviceId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  email: "isolated-graph-fixture@example.test",
  deviceState: "trusted" as const,
};
const query = new URLSearchParams(location.search),
  root = createRoot(document.getElementById("root")!);
applyInitialPreferences();

const paragraph = (content: NoteDocument["content"]): NoteDocument => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});
const text = (value: string) => paragraph([{ type: "text", text: value }]);

/** The real encrypted store and workspace, with made-up notes. */
async function workspace() {
  await loadEngine();
  if (!(await readRecord<DeviceRecord>("devices", identity.email))) {
    const wrapKey = await newWrappingKey(),
      secret = await wrappingSecret(wrapKey),
      keys = DeviceKeys.create();
    try {
      await mutateRecord<DeviceRecord>("devices", identity.email, () => ({
        ...identity,
        wrapKey,
        sealedKeys: keys.export(secret),
        generation: 0,
      }));
    } finally {
      secret.fill(0);
      keys.free();
    }
  }
  establish(identity);
  const notes = await openNotesStore(identity);
  async function link(source: string, targets: string[]) {
    const links = createNoteLinkService(notes);
    try {
      await links.verifyGraph();
      const content: NoteDocument["content"] = [{ type: "text", text: "See " }];
      for (const id of targets)
        content.push({
          type: "noteLink",
          attrs: { version: 1, target: (await links.reference(id)).target },
        });
      const note = (await notes.get(source))!;
      await notes.update(source, { document: paragraph(content) }, note.revision);
      await links.verifyGraph();
    } finally {
      links.close();
    }
  }
  const byTitle = async (title: string) =>
    (await notes.list()).find((note) => note.title === title && !note.trashedAt)!;
  if (!(await notes.list()).length) {
    const ids: string[] = [];
    for (const [name, color] of [
      ["trip", "#3b82f6"],
      ["study", "#16a34a"],
      ["launch", "#f97316"],
      ["home", "#a855f7"],
    ] as const) {
      const state = await notes.library.read();
      if (state.mode !== "ready") throw new Error(state.mode);
      await notes.library.createTag({ name, color }, state.snapshot.token, crypto.randomUUID());
    }
    for (const [title, tag] of sampleNotes)
      ids.push((await notes.create({ title, document: text("Made-up writing."), tags: tag ? [tag] : [] })).id);
    const targets = new Map<number, string[]>();
    for (const [a, b] of sampleLinks) targets.set(a, [...(targets.get(a) ?? []), ids[b]!]);
    for (const [source, list] of targets) await link(ids[source]!, list);
  }
  Object.assign(window, {
    __graph: {
      link: async (from: string, to: string) => link((await byTitle(from)).id, [(await byTitle(to)).id]),
      trash: async (title: string) => {
        const note = await byTitle(title);
        await notes.trash(note.id, note.revision);
      },
      erase: () => notes.erase(),
    },
  });
  root.render(
    <DesktopShell>
      <Workspace
        store={notes}
        sourceOwner={notes}
        library={notes.library}
        session={identity}
        onSignOut={async () => notes.close()}
      />
    </DesktopShell>,
  );
}

/** Repeatable, with a few hubs. The last 5% have no links. */
function madeUp(count: number, wanted: number): NoteGraph {
  let state = count * 31 + wanted;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32,
    linked = Math.floor(count * 0.95),
    id = (i: number) => String(i).padStart(6, "0"),
    incoming = new Uint32Array(count),
    outgoing = new Uint32Array(count),
    seen = new Set<number>(),
    links: NoteGraph["links"] = [];
  while (seen.size < wanted) {
    const a = Math.floor(random() * linked),
      b = Math.floor(random() ** 3 * linked),
      key = Math.min(a, b) * count + Math.max(a, b);
    if (a === b || seen.has(key)) continue;
    seen.add(key);
    outgoing[a]!++;
    incoming[b]!++;
    links.push({ a: id(Math.min(a, b)), b: id(Math.max(a, b)) });
  }
  return {
    notes: Array.from({ length: count }, (_, i) => ({
      noteId: id(i),
      title: `Made-up note ${i}`,
      incoming: incoming[i]!,
      outgoing: outgoing[i]!,
    })),
    links,
  };
}
/** The page alone: a made-up graph of any size, or one of its states. */
async function alone() {
  const { GraphView } = await import("../../src/ui/GraphView"),
    state = query.get("state"),
    progress = { verifiedNotes: 0, totalNotes: 1, verifiedHistory: 0, totalHistory: 0, utf8Units: 0, nodeVisits: 0 },
    token = { epoch: "e", revision: 1 },
    graph = madeUp(Number(query.get("notes") ?? 0), Number(query.get("links") ?? 0)),
    answer = (state === "ready"
      ? { status: "ready", token, graph }
      : state === "invalid"
        ? { status: "invalid", code: "index-invalid" }
        : { status: state, progress }) as NoteGraphQuery,
    colors = ["#3b82f6", "#16a34a", "#f97316", "#a855f7"],
    snapshot = {
      tags: colors.map((color, i) => ({ id: `t${i}`, name: `tag ${i}`, color, state: "active" })),
      metadata: graph.notes.map(({ noteId }, i) => ({ noteId, tagIds: i % 3 ? [`t${i % 4}`] : [] })),
      subjects: query.has("subjects")
        ? (["green", "blue", "purple"] as const).map((color, i) => ({ id: `s${i}`, name: ["Biology", "Maths", "History"][i], color, order: i, topics: [], state: "active" }))
        : [],
      // Every fourth note stays unfiled.
      memberships: graph.notes.flatMap(({ noteId }, i) => (i % 4 < 3 ? [{ noteId, subjectId: `s${i % 4}`, topicId: null }] : [])),
    } as unknown as LibrarySnapshot,
    service = {
      graph: () =>
        state === "loading"
          ? new Promise(() => {})
          : state === "failed"
            ? Promise.reject(new Error("made up"))
            : Promise.resolve(answer),
      subscribe: () => () => {},
    } as unknown as NoteLinkService,
    nothing = () => {};
  root.render(
    <main style={{ height: "100vh", display: "flex", background: "var(--main)" }}>
      <GraphView
        service={service}
        snapshot={snapshot}
        memory={newMemory()}
        heading={undefined}
        readOnly={false}
        onOpen={nothing}
        onContinue={nothing}
        onRepair={nothing}
        onShowAll={nothing}
        onNewNote={nothing}
      />
    </main>,
  );
}
/** The links panel alone, around a note with any number of made-up neighbors. */
async function panel() {
  const { NoteLinksPanel } = await import("../../src/ui/NoteLinksPanel"),
    count = Number(query.get("panel")),
    wanted = Number(query.get("links") ?? 0),
    token = { epoch: "e", revision: 1 },
    id = (i: number) => String(i).padStart(6, "0"),
    names = count < 4
      ? ["Spring launch checklist", "Packing list", "Weekly plan"]
      : ["Daily notes", "Projects", "Course index", "Reading log", "Ideas", "People", "Travel", "Recipes"],
    sizes = count < 4 ? [9, 4, 0] : [60, 38, 30, 24, 16, 12, 9, 7, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1],
    near = Array.from({ length: count }, (_, i) => ({
      noteId: id(i + 1),
      title: names[i] ?? `Made-up note ${i}`,
      incoming: sizes[i] ?? 0,
      outgoing: 1,
    })),
    links = near.map(({ noteId }) => ({ a: id(0), b: noteId }));
  for (let a = 1, step = 1; links.length < wanted; a++) {
    if (a + step > count) [a, step] = [1, step + 1];
    links.push({ a: id(a), b: id(a + step) });
  }
  const graph: NoteGraph = {
      notes: [{ noteId: id(0), title: count < 4 ? "Lisbon trip, May" : "Book notes", incoming: count, outgoing: 0 }, ...near],
      links,
    },
    service = {
      admission: async () => ({ mode: "current", token, graph: "ready" }),
      backlinks: async () => ({
        status: "ready",
        token,
        // The panel draws every row, which would hide the graph's own cost.
        items: near.slice(0, Number(query.get("rows") ?? count)).map(({ noteId, title }) => ({ sourceId: noteId, sourceRevision: 1, title, occurrences: 1, snippet: "A line of made-up writing." })),
      }),
      outgoing: async () => ({ status: "ready", token, items: [] }),
      graph: async () => ({ status: "ready", token, graph }),
      reference: () => new Promise(() => {}),
      subscribe: () => () => {},
      onInvalidate: () => () => {},
      cancelVerification: () => {},
    } as unknown as NoteLinkService,
    seen = { lists: 0, graph: 0, longest: 0 },
    start = performance.now();
  let last = start;
  const watch = (now: number) => {
    if (seen.lists) seen.longest = Math.max(seen.longest, now - last);
    last = now;
    if (!seen.lists && document.querySelector(".note-links-panel h3 small")) seen.lists = now - start;
    if (!seen.graph && document.querySelector(".graph-small canvas[data-ready]")) seen.graph = now - start;
    if (now - start < 4000) requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  Object.assign(window, { __panel: seen });
  root.render(
    <main style={{ width: 360, height: 560, display: "grid" }}>
      <NoteLinksPanel embedded service={service} noteId={id(0)} dirty={false} onOpen={() => {}} onOpenGraph={() => {}} onClose={() => {}} />
    </main>,
  );
}
void (query.has("panel") ? panel() : query.has("state") ? alone() : workspace()).catch((error) => {
  document.getElementById("root")!.textContent = `Fixture failed: ${String(error)}`;
});
