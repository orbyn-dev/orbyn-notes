import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { subjectStubs } from "./subject-stubs";
import type { Note, NotesStore } from "../../src/domain/contracts";
import type {
  NotesLibrary,
  NotesLibraryStore,
  LibrarySnapshot,
} from "../../src/library/contracts";
import type { NoteLinkService, NoteTarget } from "../../src/links/contracts";
import type { NoteLinkNavigator } from "../../src/links/navigation";
import { Workspace } from "../../src/ui/Workspace";
import { registerCloseGuard } from "../../src/desktop/closeGuard";

import { DesktopShell } from "../../src/desktop/DesktopShell";
import { connectWindow, isDesktop } from "../../src/desktop/window";
import { buildDownload } from "../../src/ui/download";
const model = vi.hoisted(() => ({
  service: null as NoteLinkService | null,
  linkBoot: true,
  sourceBoot: true,
  invalidate: null as ((reason: "epoch" | "closed") => void) | null,
}));
vi.mock("../../src/ui/noteLinkOwner", () => ({
  useNoteLinkOwner: (
    _owner: unknown,
    onInvalidate: (reason: "epoch" | "closed") => void,
  ) => {
    model.invalidate = onInvalidate;
    return {
      service: model.service,
      error: "",
      bootSettled: model.linkBoot,
      retry: vi.fn(),
    };
  },
}));
vi.mock("../../src/ui/studySourceOwners", () => ({
  useStudySourceOwners: () => ({
    service: null,
    collections: null,
    error: "",
    bootSettled: model.sourceBoot,
    retry: vi.fn(),
  }),
}));
vi.mock("../../src/ui/download", () => ({
  buildDownload: vi.fn(() => ({
    blob: new Blob(["legacy"]),
    name: "legacy.md",
  })),
}));
vi.mock("../../src/ui/NoteEditor", () => ({
  NoteEditor: (
    props: Parameters<typeof import("../../src/ui/NoteEditor").NoteEditor>[0],
  ) => (
    <section>
      <h2>Editor {props.note.title}</h2>
      <div role="textbox" aria-label="Note content" tabIndex={0} />
      <button onClick={props.onBack}>Back to notes</button>
      <button onClick={() => props.noteLinks?.onOpenGraph?.(props.note.id)}>Open in Graph</button>
    </section>
  ),
}));
vi.mock("../../src/desktop/window", () => ({
  isDesktop: vi.fn(() => false),
  connectWindow: vi.fn(),
}));
const graph = vi.hoisted(() => ({
  props: null as null | Parameters<typeof import("../../src/ui/GraphView").GraphView>[0],
}));
vi.mock("../../src/ui/GraphView", () => ({
  GraphView: (props: NonNullable<typeof graph.props>) => {
    graph.props = props;
    return <h1>Graph</h1>;
  },
}));
const epoch = "22222222-2222-4222-8222-222222222222",
  account = "11111111-1111-4111-8111-111111111111";
const note = (id: string): Note => ({
  id,
  title: id,
  revision: 1,
  tags: [],
  createdAt: "2026-11-11T00:00:00Z",
  updatedAt: "2026-11-11T00:00:00Z",
  trashedAt: null,
  document: { type: "doc", content: [{ type: "paragraph" }] },
});
const a = note("A"),
  b = note("B"),
  snapshot: LibrarySnapshot = {
    token: { epoch, revision: 1 },
    notes: [a, b],
    metadata: [],
    tags: [],
    subjects: [],
    memberships: [],
    materials: [], quizzes: [], attempts: [],
    preferences: { sort: "edited" },
  };
const target = (noteId: string): NoteTarget => ({
  kind: "note",
  accountId: account,
  libraryEpoch: epoch,
  noteId,
});
function held<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
function fixture(desktop = false) {
  const library: NotesLibrary = {
    read: vi.fn(async () => ({ mode: "ready" as const, snapshot })),
    updateWithSourceSteps: vi.fn(),
    replaceDocument: vi.fn(),
    setPinned: vi.fn(),
    setSort: vi.fn(),
    createTag: vi.fn(),
    renameTag: vi.fn(),
    recolorTag: vi.fn(),
    setTagPinned: vi.fn(),
    mergeTag: vi.fn(),
    deleteTag: vi.fn(),
    history: vi.fn(),
    version: vi.fn(),
    restoreVersion: vi.fn(),
    changeTrash: vi.fn(),
    undoTrash: vi.fn(),
    emptyTrash: vi.fn(),
    eraseLegacy: vi.fn(),
    ...subjectStubs(),
  };
  const base: NotesStore = {
    list: vi.fn(async () => [a, b]),
    get: vi.fn(async (id) => (id === "A" ? a : b)),
    create: vi.fn(),
    update: vi.fn(),
    trash: vi.fn(),
    restore: vi.fn(),
    erase: vi.fn(),
    subscribe: () => () => {},
    persistence: () => ({ status: "ready" }),
    close: vi.fn(),
  };
  const owner: NotesLibraryStore = { ...base, library };
  const service: NoteLinkService = {
    admission: vi.fn(async () => ({
      mode: "current" as const,
      token: snapshot.token,
      graph: "ready" as const,
    })),
    currentToken: vi.fn(),
    search: vi.fn(),
    reference: vi.fn(),
    resolve: vi.fn(async (ref) => ({
      status: "available" as const,
      target: ref,
      token: snapshot.token,
      noteRevision: 1,
      title: ref.noteId,
    })),
    outgoing: vi.fn(),
    backlinks: vi.fn(),
    graph: vi.fn(),
    linkedNoteIds: vi.fn(async () => ({
      status: "ready" as const,
      token: snapshot.token,
      items: [],
    })),
    verifyGraph: vi.fn(),
    cancelVerification: vi.fn(),
    prepareRepair: vi.fn(),
    commitRepair: vi.fn(),
    prepareExport: vi.fn(),
    exportFiles: vi.fn(),
    assertFreshExport: vi.fn(),
    subscribe: () => () => {},
    onInvalidate: () => () => {},
    close: vi.fn(),
  };
  model.service = service;
  let navigator: NoteLinkNavigator | null = null;
  const register = vi.fn((value: NoteLinkNavigator | null) => {
    navigator = value;
  });
  const props = {
    store: base,
    library,
    sourceOwner: owner,
    session: {
      accountId: account,
      deviceId: "33333333-3333-4333-8333-333333333333",
      email: "explicit-routing-boundary@example.test",
      deviceState: "trusted" as const,
    },
    onSignOut: vi.fn(async () => {}),
    onNoteLinkNavigatorReady: register,
    onNoteLinkScopeRevoked: vi.fn(),
  };
  const view = render(desktop ? <DesktopShell><Workspace {...props} /></DesktopShell> : <Workspace {...props} />);
  return { base, service, register, view, props, nav: () => navigator };
}
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  model.linkBoot = true;
  model.sourceBoot = true;
  model.service = null;
  vi.mocked(buildDownload).mockClear();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  URL.createObjectURL = vi.fn(() => "blob:synthetic");
  URL.revokeObjectURL = vi.fn();
});
const row = () => screen.queryByRole("button", { name: "Graph" });
const openGraph = async () => {
  await waitFor(() => expect(row()).not.toBeNull());
  fireEvent.click(row()!);
  return screen.findByRole("heading", { name: "Graph" });
};
const openB = async () => {
  await act(async () => graph.props!.onOpen("B"));
  await screen.findByRole("heading", { name: "Editor B" });
};

it("puts Graph right after Linked, and only when links are available", async () => {
  const f = fixture();
  await openGraph();
  expect(graph.props!.memory.filter).toBeUndefined();
  const names = within(screen.getByRole("navigation")).getAllByRole("button").map((b) => b.querySelector(".nav-label")?.textContent);
  expect(names[names.indexOf("Linked") + 1]).toBe("Graph");
  expect(row()).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("heading", { name: "All notes" })).toBeNull();
  model.service = null;
  f.view.rerender(<Workspace {...f.props} />);
  expect(row()).toBeNull();
  expect(screen.queryByRole("button", { name: "Linked" })).toBeNull();
});
it("opens a note through the checked link path, and Back returns to the same graph", async () => {
  const f = fixture();
  await openGraph();
  const { memory } = graph.props!;
  await openB();
  expect(f.service.resolve).toHaveBeenCalledWith({ kind: "note", accountId: account, libraryEpoch: epoch, noteId: "B" });
  fireEvent.click(screen.getByRole("button", { name: "Back to notes" }));
  await screen.findByRole("heading", { name: "Graph" });
  expect(graph.props!.memory).toBe(memory);
});
it("goes back to the notes list for a note opened from there", async () => {
  fixture();
  await openGraph();
  await openB();
  fireEvent.click(screen.getByRole("button", { name: /^All notes/ }));
  fireEvent.click(await screen.findByRole("button", { name: /^B / }));
  fireEvent.click(await screen.findByRole("button", { name: "Back to notes" }));
  expect(await screen.findByRole("heading", { name: "All notes" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Graph" })).toBeNull();
});
it("protects an unsaved draft on the way in and out", async () => {
  const f = fixture();
  await waitFor(() => expect(row()).not.toBeNull());
  let stop = registerCloseGuard(() => false);
  fireEvent.click(row()!);
  expect(screen.queryByRole("heading", { name: "Graph" })).toBeNull();
  stop();
  await openGraph();
  stop = registerCloseGuard(() => false);
  await act(async () => graph.props!.onOpen("B"));
  expect(f.service.resolve).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Graph" })).toBeInTheDocument();
  stop();
});
it("forgets everything when the library locks", async () => {
  fixture();
  await openGraph();
  const { memory } = graph.props!;
  act(() => model.invalidate!("closed"));
  expect(graph.props!.memory).not.toBe(memory);
});
it("forgets everything when another library's links replace these", async () => {
  const f = fixture();
  await openGraph();
  const { memory } = graph.props!;
  model.service = { ...f.service };
  f.view.rerender(<Workspace {...f.props} />);
  expect(graph.props!.service).toBe(model.service);
  expect(graph.props!.memory).not.toBe(memory);
});
it("asks for one link check at a time", async () => {
  const f = fixture();
  const check = held<Awaited<ReturnType<NoteLinkService["verifyGraph"]>>>();
  vi.mocked(f.service.verifyGraph).mockReturnValue(check.promise);
  await openGraph();
  act(() => {
    graph.props!.onContinue();
    graph.props!.onContinue();
  });
  expect(f.service.verifyGraph).toHaveBeenCalledOnce();
  await act(async () => check.resolve({ status: "ready", token: snapshot.token }));
  act(() => graph.props!.onContinue());
  expect(f.service.verifyGraph).toHaveBeenCalledTimes(2);
});
it("shows all notes from the page's own button", async () => {
  fixture();
  await openGraph();
  act(() => graph.props!.onShowAll());
  expect(await screen.findByRole("heading", { name: "All notes" })).toBeInTheDocument();
});
it("in the desktop app, Back and Forward move between Graph and a note", async () => {
  vi.mocked(isDesktop).mockReturnValue(true);
  const done = async () => {};
  vi.mocked(connectWindow).mockResolvedValue({
    minimize: done, toggleMaximize: done, isMaximized: async () => false, close: done,
    startDragging: done, showSystemMenu: done, finishClose: done, dispose: vi.fn(),
  });
  try {
    fixture(true);
    await openGraph();
    const { memory } = graph.props!;
    await openB();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { name: "Graph" });
    expect(graph.props!.memory).toBe(memory);
    expect(screen.queryByRole("heading", { name: "Editor B" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Forward" }));
    expect(await screen.findByRole("heading", { name: "Editor B" })).toBeInTheDocument();
  } finally {
    vi.mocked(isDesktop).mockReturnValue(false);
  }
});
it("opens a note among all notes, even when Graph was chosen from Trash", async () => {
  fixture();
  await waitFor(() => expect(row()).not.toBeNull());
  fireEvent.click(screen.getByRole("button", { name: /^Trash/ }));
  await openGraph();
  await openB();
  expect(screen.getByRole("button", { name: /^Trash/ })).not.toHaveAttribute("aria-current");
  expect(screen.getByRole("button", { name: /^All notes/ })).toHaveAttribute("aria-current", "page");
});
const editB = async () => {
  await waitFor(() => expect(row()).not.toBeNull());
  fireEvent.click(await screen.findByRole("button", { name: /^B / }));
  await screen.findByRole("heading", { name: "Editor B" });
};
const fromNote = () => fireEvent.click(screen.getByRole("button", { name: "Open in Graph" }));
it("opens Graph on the note it came from", async () => {
  fixture();
  await editB();
  fromNote();
  await screen.findByRole("heading", { name: "Graph" });
  expect(graph.props!.memory.centre).toBe("B");
  expect(row()).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("heading", { name: "Editor B" })).toBeNull();
});
it("protects an unsaved draft when Graph is opened from a note", async () => {
  fixture();
  await editB();
  const stop = registerCloseGuard(() => false);
  fromNote();
  expect(screen.getByRole("heading", { name: "Editor B" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Graph" })).toBeNull();
  stop();
  fireEvent.click(row()!);
  await screen.findByRole("heading", { name: "Graph" });
  expect(graph.props!.memory.centre).toBeNull();
});
it("does not center on an earlier note when Graph is chosen from the sidebar", async () => {
  fixture();
  await editB();
  fromNote();
  await screen.findByRole("heading", { name: "Graph" });
  fireEvent.click(screen.getByRole("button", { name: /^All notes/ }));
  await openGraph();
  expect(graph.props!.memory.centre).toBeNull();
});
it("forgets the note to center on when the library locks", async () => {
  fixture();
  await editB();
  fromNote();
  await screen.findByRole("heading", { name: "Graph" });
  act(() => model.invalidate!("closed"));
  expect(graph.props!.memory.centre).toBeNull();
});

it("lands on a created subject, highlights its row and opens just its graph", async () => {
  const { props } = fixture();
  const subject = { id: "bio", name: "Biology", topics: [{ id: "cells", name: "Cells" }], state: "active" as const,
    order: 0, revision: 1, createdAt: "", updatedAt: "", examDate: null, color: "green" as const };
  const result = { subject, snapshot: { ...snapshot, subjects: [subject] },
    topic: null, note: null, tag: null, material: null, quiz: null, undo: null, removedCount: 0, replayed: false };
  vi.mocked(props.library.createSubject).mockResolvedValue(result);
  vi.mocked(props.library.deleteSubject).mockResolvedValue({ ...result, snapshot });
  fireEvent.click((await screen.findAllByRole("button", { name: "New subject" }))[0]!);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Biology" } });
  fireEvent.click(screen.getByRole("button", { name: "Create subject" }));
  const page = await screen.findByRole("region", { name: "Biology" });
  const row = screen.getByRole("button", { name: "Biology, 0 notes" });
  expect(row).toHaveAttribute("aria-current", "page");
  fireEvent.click(within(page).getByRole("button", { name: "Graph" }));
  await screen.findByRole("heading", { name: "Graph" });
  expect(graph.props!.memory.filter).toEqual({ hidden: [], target: "bio", only: true });
  expect(row).not.toHaveAttribute("aria-current");
  const stop = registerCloseGuard(() => false);
  try {
    fireEvent.click(row);
    expect(screen.getByRole("heading", { name: "Graph" })).toBeVisible();
  } finally { stop(); }
  fireEvent.click(row);
  fireEvent.click(screen.getByRole("tab", { name: "Materials" }));
  fireEvent.click(screen.getByRole("button", { name: "Add to Cells" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Write a note" }));
  expect(screen.getByLabelText("Subject")).toHaveValue("bio");
  expect(screen.getByLabelText("Topic")).toHaveValue("cells");
  expect(screen.queryByRole("button", { name: "Sources" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Back to Biology" }));
  fireEvent.click(screen.getByRole("button", { name: "Subject options" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete subject" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete subject" }));
  expect(await screen.findByRole("heading", { name: "All notes" })).toBeVisible();
  expect(row).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("button", { name: "New note" })[0]!);
  expect(screen.getByLabelText("Note title")).toBeVisible();
  expect(screen.queryByLabelText("Subject")).toBeNull();
});

it("inserts a source at the saved editor cursor as a normal note link", async () => {
  const { NoteEditor } = await vi.importActual<typeof import("../../src/ui/NoteEditor")>("../../src/ui/NoteEditor");
  const { base, service, props, view } = fixture();
  await screen.findByRole("heading", { name: "All notes" });
  view.unmount();
  const subject = { id: "bio", name: "Biology", topics: [], state: "active" as const,
    order: 0, revision: 1, createdAt: "", updatedAt: "", examDate: null, color: "green" as const };
  const filed = { ...snapshot, subjects: [subject],
    memberships: [a,b].map(n => ({ noteId: n.id, subjectId: subject.id, topicId: null })) };
  vi.mocked(service.reference).mockResolvedValue({ token: snapshot.token, target: target("B") });
  vi.mocked(base.update).mockImplementation(async (_, input) => ({ ...a, ...input, revision: 2 }));
  render(<NoteEditor note={a} store={base} onSaved={vi.fn()} onBack={vi.fn()} onTrash={vi.fn()} onExport={vi.fn()}
    filing={{ library: props.library, snapshot: filed, disabled: false, onSaved: vi.fn() }}
    noteLinks={{ service, noteId: "A", onOpen: vi.fn() }} />);
  fireEvent.click(screen.getByRole("button", { name: "Sources" }));
  fireEvent.click(screen.getByRole("button", { name: "Link in text: B" }));
  await waitFor(() => expect(base.update).toHaveBeenCalled());
  expect(vi.mocked(base.update).mock.calls[0]![1].document?.content[0]?.content?.[0])
    .toMatchObject({ type: "noteLink", attrs: { version: 1, target: target("B") } });
});
