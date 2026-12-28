import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { subjectStubs } from "./subject-stubs";
import type { CollectionsState, CollectionsStore } from "../../src/collections/contracts";
import { emptyStudy, validateCollections } from "../../src/collections/validation";
import type { Note, NotesStore } from "../../src/domain/contracts";
import type { LibraryMutationResult, LibrarySnapshot, NotesLibrary } from "../../src/library/contracts";
import type { NoteLinkService } from "../../src/links/contracts";
import { createDeck } from "../../src/study/model";
import { DesktopShell } from "../../src/desktop/DesktopShell";
import { connectWindow, isDesktop } from "../../src/desktop/window";
import { QuickNoteWindow } from "../../src/ui/QuickNoteWindow";
import { StudyView } from "../../src/ui/StudyView";
import { TagsView } from "../../src/ui/TagsView";
import { VersionHistory } from "../../src/ui/VersionHistory";
import { Workspace } from "../../src/ui/Workspace";

const mockLinks = vi.hoisted(() => ({
  service: null as NoteLinkService | null,
}));

vi.mock("../../src/desktop/window", () => ({
  isDesktop: vi.fn(() => false),
  connectWindow: vi.fn(),
}));
vi.mock("../../src/desktop/capture", () => ({
  installQuitGuard: vi.fn(async () => () => {}),
  openQuickNote: vi.fn(),
  showNotes: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("../../src/ui/RichEditor", () => ({ RichEditor: () => <div /> }));
vi.mock("../../src/collections/store", () => ({
  openCollectionsStore: vi.fn(),
  assertCollectionsAccess: vi.fn(),
  onCollectionsClose: () => () => {},
  onCollectionsEpochChange: () => () => {},
}));
vi.mock("../../src/ui/noteLinkOwner", () => ({
  useNoteLinkOwner: () => ({
    service: mockLinks.service,
    error: "",
    bootSettled: true,
    retry: vi.fn(),
  }),
}));
vi.mock("../../src/ui/studySourceOwners", () => ({
  useStudySourceOwners: () => ({
    service: null,
    collections: null,
    error: "",
    bootSettled: true,
    retry: vi.fn(),
  }),
}));

const readCss = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), "utf8");

function ruleDeclarations(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, "g"))];
  return matches.map((match) => match[1]!).join("\n");
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

beforeEach(() => {
  localStorage.clear();
  mockLinks.service = null;
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

describe("Pass 582 surface, semantic colour, typography and shell geometry tokens", () => {
  const appCss = readCss("../../src/styles/app.css");
  const desktopCss = readCss("../../src/desktop/desktop.css");
  const desktopNavCss = readCss("../../src/styles/desktop-navigation.css");
  const settingsDesktopCss = readCss("../../src/styles/settings-desktop.css");
  const editorFormatCss = readCss("../../src/styles/editor-formatting.css");
  const studyCss = readCss("../../src/styles/study.css");
  const noteEditorCss = readCss("../../src/styles/note-editor-design.css");
  const noteLinksCss = readCss("../../src/styles/note-links.css");

  it("aligns Light, Dark and Dim surfaces and Amber/Red tokens", () => {
    const rootBlock = appCss.slice(
      appCss.indexOf(":root {"),
      appCss.indexOf(':root[data-theme="dark"]'),
    );
    const darkBlock = appCss.slice(
      appCss.indexOf(':root[data-theme="dark"]'),
      appCss.indexOf(':root[data-theme="dim"]'),
    );
    const dimBlock = appCss.slice(
      appCss.indexOf(':root[data-theme="dim"]'),
      appCss.indexOf("* {"),
    );

    expect(rootBlock).toContain("--bg: #f6f6f6;");
    expect(rootBlock).toMatch(/--main:\s*#fff(?:fff)?;/);
    expect(rootBlock).toContain("--amber: #c2710a;");
    expect(rootBlock).toContain("--amber-text: #8f5004;");
    expect(rootBlock).toContain("--red: #c22020;");

    expect(darkBlock).toMatch(/--bg:\s*#000(?:000)?;/);
    expect(darkBlock).toContain("--main: #0a0a0a;");
    expect(darkBlock).toContain("--amber: #fbbf24;");
    expect(darkBlock).toContain("--red: #f05252;");

    expect(dimBlock).toContain("--bg: #101010;");
    expect(dimBlock).toContain("--main: #161616;");
    expect(dimBlock).toContain("--amber: #fbbf24;");
    expect(dimBlock).toContain("--red: #f05252;");
  });

  it("uses Geist and JetBrains Mono with font-variant-ligatures: none", () => {
    expect(appCss).toContain("Geist,");
    expect(appCss).toContain('"JetBrains Mono"');
    expect(appCss).toContain("font-variant-ligatures: none;");
    expect(editorFormatCss).toContain("font-variant-ligatures: none;");
    expect(studyCss).toContain("font-variant-ligatures: none;");
    expect(noteEditorCss).toContain("font-variant-ligatures: none;");
    expect(desktopCss).toContain("font-variant-ligatures: none;");
  });

  it("aligns 44px top-bar chrome, 224px sidebar rail and sticky Settings hairline", () => {
    expect(desktopCss).toContain("--desktop-titlebar-height: 44px;");
    expect(desktopNavCss).toContain("var(--desktop-titlebar-height, 44px)");
    expect(settingsDesktopCss).toContain("var(--desktop-titlebar-height, 44px)");
    expect(noteLinksCss).toContain("min-height: 44px;");
    expect(noteLinksCss).toContain("border-bottom: 1px solid var(--line);");
    expect(ruleDeclarations(appCss, ".app")).toContain("var(--sidebar-width, 224px)");
    const searchRule = ruleDeclarations(appCss, ".sidebar .search");
    expect(searchRule).toContain("min-height: 28px;");
    expect(searchRule).toContain("height: 28px;");
    expect(searchRule).toContain("border-radius: 6px;");
    // Every button centres its content; centred, the hidden label pushes the plus out of the 56px rail.
    expect(
      ruleDeclarations(desktopNavCss, '[data-desktop="true"] .desktop-new-note'),
    ).toContain("justify-content: flex-start;");
    const groupRule = ruleDeclarations(appCss, ".group");
    expect(groupRule).toContain("font-size: 11.5px;");
    expect(groupRule).toContain("font-weight: 600;");
    const footerRule = ruleDeclarations(appCss, ".sidebar footer");
    expect(footerRule).toContain("margin-top: auto;");
    expect(footerRule).toContain("border-top: 1px solid var(--line);");
  });
});

describe("Pass 582 top-bar control budget", () => {
  function windowMock() {
    return {
      minimize: vi.fn(async () => {}),
      toggleMaximize: vi.fn(async () => {}),
      isMaximized: async () => false,
      close: vi.fn(async () => {}),
      startDragging: vi.fn(async () => {}),
      showSystemMenu: vi.fn(async () => {}),
      finishClose: vi.fn(async () => {}),
      dispose: vi.fn(),
    };
  }

  it("shows the Notes identity in the DesktopShell titlebar", async () => {
    vi.mocked(isDesktop).mockReturnValue(true);
    vi.mocked(connectWindow).mockResolvedValue(windowMock());
    render(
      <DesktopShell>
        <main>Ready</main>
      </DesktopShell>,
    );
    await screen.findByText("Ready");
    const titlebar = screen.getByRole("banner", { name: "Window toolbar" });
    expect(titlebar.querySelector(".desktop-app-name")).toBeNull();
    expect(titlebar).toHaveTextContent("Orbyn Notes");
  });

  it("keeps decorative marks out of the QuickNoteWindow titlebar", () => {
    vi.mocked(isDesktop).mockReturnValue(true);
    vi.mocked(connectWindow).mockResolvedValue(windowMock());
    const { container } = render(<QuickNoteWindow store={{} as NotesStore} />);
    const quickHeader = container.querySelector(".quick-note-titlebar")!;
    const nonButtonSvgs = Array.from(quickHeader.querySelectorAll("svg")).filter(
      (svg) => !svg.closest("button"),
    );
    expect(nonButtonSvgs).toEqual([]);
  });
});

describe("Pass 582 less-text empty states", () => {
  const sampleNote: Note = {
    id: "note-1",
    title: "Sample",
    document: { type: "doc", content: [{ type: "paragraph" }] },
    tags: [],
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    revision: 1,
    trashedAt: null,
  };
  const emptySnapshot: LibrarySnapshot = {
    token: { epoch: "e1", revision: 1 },
    notes: [],
    tags: [],
    metadata: [],
    subjects: [],
    memberships: [],
    materials: [], quizzes: [], attempts: [],
    preferences: { sort: "edited" },
  };
  const emptyResult: LibraryMutationResult = {
    snapshot: emptySnapshot,
    note: null,
    tag: null,
    subject: null, material: null, quiz: null,
    topic: null,
    undo: null,
    removedCount: 0,
    replayed: false,
  };

  function makeLibrary(): NotesLibrary {
    return {
      replaceDocument: vi.fn(async () => sampleNote),
      updateWithSourceSteps: vi.fn(async () => sampleNote),
      read: vi.fn(async () => ({ mode: "ready" as const, snapshot: emptySnapshot })),
      setPinned: vi.fn(async () => emptyResult),
      setSort: vi.fn(async () => emptyResult),
      createTag: vi.fn(async () => emptyResult),
      renameTag: vi.fn(async () => emptyResult),
      recolorTag: vi.fn(async () => emptyResult),
      setTagPinned: vi.fn(),
      mergeTag: vi.fn(async () => emptyResult),
      deleteTag: vi.fn(async () => emptyResult),
      history: vi.fn(async () => []),
      version: vi.fn(async () => null),
      restoreVersion: vi.fn(async () => emptyResult),
      changeTrash: vi.fn(async () => emptyResult),
      undoTrash: vi.fn(async () => emptyResult),
      emptyTrash: vi.fn(async () => emptyResult),
      eraseLegacy: vi.fn(async () => emptyResult),
      ...subjectStubs(),
    };
  }

  it("keeps Library empty states <= 6 words with at most 1 action", async () => {
    localStorage.setItem("notes.setup", JSON.stringify({ version: 1, dismissed: true }));
    const notesStore: NotesStore = {
      list: vi.fn(async () => []),
      get: vi.fn(async () => null),
      create: vi.fn(),
      update: vi.fn(),
      trash: vi.fn(),
      restore: vi.fn(),
      erase: vi.fn(),
      subscribe: () => () => {},
      persistence: () => ({ status: "ready" }),
      close: vi.fn(),
    };
    const linkService: NoteLinkService = {
      admission: vi.fn(async () => ({
        mode: "current" as const,
        token: emptySnapshot.token,
        graph: "ready" as const,
      })),
      currentToken: vi.fn(async () => emptySnapshot.token),
      search: vi.fn(async () => ({ items: [], next: null, token: emptySnapshot.token })),
      reference: vi.fn(),
      resolve: vi.fn(),
      backlinks: vi.fn(async () => ({ status: "ready" as const, token: emptySnapshot.token, items: [] })),
      outgoing: vi.fn(async () => ({ status: "ready" as const, token: emptySnapshot.token, items: [] })),
      graph: vi.fn(),
      linkedNoteIds: vi.fn(async () => ({ status: "ready" as const, token: emptySnapshot.token, items: [] })),
      verifyGraph: vi.fn(async () => ({ status: "ready" as const, token: emptySnapshot.token })),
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
    mockLinks.service = linkService;
    const lib = makeLibrary();
    const { container } = render(
      <Workspace
        store={notesStore}
        library={lib}
        sourceOwner={{ ...notesStore, library: lib }}
        session={{ accountId: "a", deviceId: "d", email: "t@example.test", deviceState: "trusted" }}
        onSignOut={vi.fn()}
      />,
    );

    const heading = await screen.findByRole("heading", { name: "No notes yet" });
    expect(wordCount(heading.textContent ?? "")).toBeLessThanOrEqual(6);
    const emptyBox = container.querySelector(".library-empty")!;
    expect(emptyBox.querySelectorAll("p")).toHaveLength(0);
    expect(emptyBox.querySelectorAll("button")).toHaveLength(1);

    for (const [navLabel, emptyHeading] of [
      [/^Pinned/, "No pinned notes"],
      [/^Linked/, "No linked notes"],
      [/^Trash/, "Trash is empty"],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: navLabel }));
      const h = await screen.findByRole("heading", { name: emptyHeading });
      expect(wordCount(h.textContent ?? "")).toBeLessThanOrEqual(6);
      const section = h.closest(".empty")!;
      expect(section.querySelectorAll("p")).toHaveLength(0);
      expect(section.querySelectorAll("button")).toHaveLength(0);
    }
  });

  it("keeps TagsView and VersionHistory empty states <= 6 words", async () => {
    render(
      <TagsView
        library={makeLibrary()}
        snapshot={emptySnapshot}
        onResult={vi.fn()}
        reload={async () => emptySnapshot}
        onOpenTag={vi.fn()}
      />,
    );
    const tagsEmpty = screen.getByText("No tags yet");
    expect(wordCount(tagsEmpty.textContent ?? "")).toBeLessThanOrEqual(6);

    render(
      <VersionHistory
        note={sampleNote}
        library={makeLibrary()}
        onClose={vi.fn()}
        onResult={vi.fn()}
        reload={async () => emptySnapshot}
      />,
    );
    const historyEmpty = await screen.findByText("No previous versions");
    expect(wordCount(historyEmpty.textContent ?? "")).toBeLessThanOrEqual(6);
  });

  it("keeps StudyView empty states <= 6 words with 1 primary action", async () => {
    const listeners = new Set<() => void>();
    let state: CollectionsState = validateCollections({
      version: 3,
      epoch: crypto.randomUUID(),
      revision: 1,
      study: emptyStudy("UTC"),
      journal: null,
      clips: { items: [], receipts: [] },
    });
    const store: CollectionsStore = {
      read: vi.fn(async () => structuredClone(state)),
      update: vi.fn(async (_expected, change) => {
        state = validateCollections({ ...change(structuredClone(state)), revision: state.revision + 1 });
        await act(async () => {
          listeners.forEach((listener) => listener());
        });
        return structuredClone(state);
      }),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      persistence: () => ({ status: "ready" }),
      close: vi.fn(),
    };
    const { container } = render(<StudyView store={store} />);
    const noCards = await screen.findByRole("heading", { name: "No cards yet" });
    expect(wordCount(noCards.textContent ?? "")).toBeLessThanOrEqual(6);
    const emptyEl = container.querySelector(".study-empty")!;
    expect(emptyEl.querySelectorAll("p")).toHaveLength(0);
    expect(within(emptyEl as HTMLElement).getAllByRole("button")).toHaveLength(1);

    state = validateCollections({
      ...state,
      revision: 2,
      study: createDeck(emptyStudy("UTC"), "Deck A", new Date("2026-11-01T00:00:00Z")),
    });
    await act(async () => {
      listeners.forEach((listener) => listener());
    });
    fireEvent.click(await screen.findByRole("button", { name: "Deck A" }));
    const emptyDeck = await screen.findByRole("heading", { name: "No cards in this deck" });
    expect(wordCount(emptyDeck.textContent ?? "")).toBeLessThanOrEqual(6);
    const deckEmptyEl = container.querySelector(".study-empty")!;
    expect(deckEmptyEl.querySelectorAll("p")).toHaveLength(0);
    expect(within(deckEmptyEl as HTMLElement).getAllByRole("button")).toHaveLength(1);
  });
});
