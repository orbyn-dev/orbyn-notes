import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudyView } from "../../src/ui/StudyView";
import type {
  CollectionsState,
  CollectionsStore,
  ReviewCard,
  ReviewEvent,
  StudyEntry,
} from "../../src/collections/contracts";

vi.mock("../../src/collections/store", () => ({
  openCollectionsStore: vi.fn(),
  assertCollectionsAccess: vi.fn(),
  onCollectionsClose: () => () => {},
  onCollectionsEpochChange: () => () => {},
}));

const DECK = "deck-biology";
const OTHER_DECK = "deck-chemistry";
const EMPTY_DECK = "deck-physics";
const ENTRY_COUNT = 60;
const DUE = "2020-01-01T00:00:00.000Z";
const LATER = "2027-01-01T00:00:00.000Z";

let entryReads = 0;
let eventReads = 0;

/** An entry that reports every read of its id, so a scan can be measured. */
function countedEntry(
  id: string,
  deckId: string,
  front: string,
  back: string,
): StudyEntry {
  const entry: StudyEntry = {
    id,
    deckId,
    type: "basic",
    front,
    back,
    tags: [],
    source: null,
    revision: 1,
  };
  Object.defineProperty(entry, "id", {
    get() {
      entryReads++;
      return id;
    },
    enumerable: true,
    configurable: true,
  });
  return entry;
}

function countedCard(id: string, entryId: string, due = DUE): ReviewCard {
  return {
    id,
    entryId,
    key: "basic:forward",
    schedule: {
      version: 1,
      state: "new",
      due,
      intervalDays: 0,
      ease: 2.5,
      repetitions: 0,
      lapses: 0,
      lastReviewedAt: null,
    },
    revision: 1,
  };
}

/** A review event that reports every read of its dates. */
function countedEvent(
  cardId: string,
  at: string,
  undoneAt: string | null = null,
): ReviewEvent {
  const event: ReviewEvent = {
    id: crypto.randomUUID(),
    cardId,
    sessionId: crypto.randomUUID(),
    at,
    grade: "good",
    algorithm: "orbyn-interval-v1",
    before: {
      schedule: countedCard(cardId, cardId).schedule,
      cardRevision: 1,
    },
    after: {
      schedule: countedCard(cardId, cardId).schedule,
      cardRevision: 2,
    },
    undoneAt,
  };
  Object.defineProperty(event, "at", {
    get() {
      eventReads++;
      return at;
    },
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(event, "undoneAt", {
    get() {
      eventReads++;
      return undoneAt;
    },
    enumerable: true,
    configurable: true,
  });
  return event;
}

const preferences = {
  algorithm: "orbyn-interval-v1",
  timezone: "UTC",
  dayStartHour: 4,
  newPerDay: 1000,
  reviewsPerDay: 1000,
  showNextReview: true,
  showStreak: true,
} as const;

function deck(id: string, title: string) {
  return {
    id,
    title,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    revision: 1,
  };
}

/**
 * A study state from a plain description: one entry and one card per listed
 * card, plus the listed review events.
 */
function buildFixture(
  decks: { id: string; title: string }[],
  cards: { id: string; deckId: string; due?: string; label?: string }[],
  events: ReviewEvent[] = [],
): CollectionsState {
  const entries: StudyEntry[] = [];
  const reviewCards: ReviewCard[] = [];
  for (const card of cards) {
    const entryId = `entry-${card.id}`;
    const label = card.label ?? card.id;
    entries.push(
      countedEntry(entryId, card.deckId, `Question ${label}`, `Answer ${label}`),
    );
    reviewCards.push(countedCard(card.id, entryId, card.due));
  }
  return {
    version: 3,
    epoch: crypto.randomUUID(),
    revision: 1,
    study: {
      decks: decks.map((item) => deck(item.id, item.title)),
      entries,
      cards: reviewCards,
      events,
      preferences: { ...preferences },
    },
    journal: null,
    clips: { items: [], receipts: [] },
  };
}

function buildState(entryCount = ENTRY_COUNT): CollectionsState {
  const cards: { id: string; deckId: string; label?: string }[] = [];
  for (let index = 0; index < entryCount; index++)
    cards.push({
      id: `card-${index}`,
      deckId: DECK,
      label: String(index),
    });
  cards.push({ id: "card-other", deckId: OTHER_DECK });
  return buildFixture(
    [
      { id: DECK, title: "Biology" },
      { id: OTHER_DECK, title: "Chemistry" },
    ],
    cards,
  );
}

/**
 * Puts the counters back on a state the domain cloned, so a scan stays
 * measurable after a write.
 */
function withCounters(state: CollectionsState): CollectionsState {
  for (const entry of state.study.entries) {
    const id = entry.id;
    Object.defineProperty(entry, "id", {
      get() {
        entryReads++;
        return id;
      },
      enumerable: true,
      configurable: true,
    });
  }
  for (const event of state.study.events) {
    const at = event.at;
    const undoneAt = event.undoneAt;
    Object.defineProperty(event, "at", {
      get() {
        eventReads++;
        return at;
      },
      enumerable: true,
      configurable: true,
    });
    Object.defineProperty(event, "undoneAt", {
      get() {
        eventReads++;
        return undoneAt;
      },
      enumerable: true,
      configurable: true,
    });
  }
  return state;
}

function memoryStore(initial: CollectionsState) {
  let state = initial;
  const listeners = new Set<() => void>();
  const store: CollectionsStore = {
    read: vi.fn(async () => state),
    update: vi.fn(async (expected, change) => {
      state = withCounters({
        ...change(state),
        revision: state.revision + 1,
      });
      listeners.forEach((listener) => listener());
      return state;
    }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    persistence: () => ({ status: "ready" }),
    close: vi.fn(),
  };
  return {
    store,
    current: () => state,
    replace: (next: CollectionsState) => {
      state = withCounters(next);
      listeners.forEach((listener) => listener());
    },
  };
}

function tableRows(table: HTMLElement) {
  return [...table.querySelectorAll("tbody tr")];
}

function cellText(row: Element, index: number) {
  return row.querySelectorAll("td")[index]?.textContent ?? "";
}

function dateText(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

async function finishMotion(phase: string, animationName: string) {
  const article = document.querySelector<HTMLElement>(
    `.study-flash[data-study-motion="${phase}"]`,
  );
  expect(article).not.toBeNull();
  const event = new Event("animationend", { bubbles: true });
  Object.defineProperty(event, "animationName", { value: animationName });
  await act(async () => {
    fireEvent(article!, event);
    const prefixed = new Event("webkitAnimationEnd", { bubbles: true });
    Object.defineProperty(prefixed, "animationName", { value: animationName });
    fireEvent(article!, prefixed);
  });
}

async function revealAnswer() {
  fireEvent.click(screen.getByRole("button", { name: "Show answer" }));
  await finishMotion("reveal-exit", "study-reveal-out");
  await finishMotion("answer-enter", "study-answer-in");
}

/** Renders the deck table again without changing the deck on show. */
async function redrawDeckTable() {
  fireEvent.click(screen.getByRole("button", { name: "Progress" }));
  await screen.findByRole("heading", { name: "Progress" });
  fireEvent.click(screen.getByRole("button", { name: "Back to Study" }));
  await screen.findByRole("table");
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Study deck entry lookup", () => {
  it("reads every entry once for a deck instead of once per card", async () => {
    const { store } = memoryStore(buildState());
    render(<StudyView store={store} />);
    await screen.findByRole("button", {
      name: `Study ${ENTRY_COUNT + 1} cards`,
    });
    fireEvent.click(screen.getByRole("button", { name: "Biology" }));
    await screen.findByRole("heading", { name: "Biology" });
    fireEvent.click(
      screen.getByRole("button", { name: `Study ${ENTRY_COUNT} cards` }),
    );
    await screen.findByLabelText("Card question");
    // The reveal re-renders the deck. A nested scan reads every entry for
    // every card; an indexed lookup reads none of them again.
    entryReads = 0;
    await revealAnswer();
    expect(entryReads).toBeLessThanOrEqual(ENTRY_COUNT * 8);
  });

  it("shows the deck's own cards in order and counts them as before", async () => {
    const { store } = memoryStore(buildState());
    render(<StudyView store={store} />);
    await screen.findByRole("button", {
      name: `Study ${ENTRY_COUNT + 1} cards`,
    });
    const home = tableRows(screen.getByRole("table"));
    expect(cellText(home[0]!, 0)).toBe("Biology");
    expect(cellText(home[0]!, 2)).toContain(`${ENTRY_COUNT} cards`);
    expect(cellText(home[0]!, 3)).toContain(`${ENTRY_COUNT} due`);
    expect(cellText(home[1]!, 0)).toBe("Chemistry");
    expect(cellText(home[1]!, 2)).toContain("1 card");
    expect(cellText(home[1]!, 3)).toContain("1 due");

    fireEvent.click(screen.getByRole("button", { name: "Biology" }));
    await screen.findByRole("heading", { name: "Biology" });
    expect(
      screen.getByText(`${ENTRY_COUNT} cards · ${ENTRY_COUNT} due`),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: `All ${ENTRY_COUNT}` })).toBeVisible();
    expect(screen.getByRole("button", { name: `Due ${ENTRY_COUNT}` })).toBeVisible();
    expect(screen.getByRole("button", { name: `New ${ENTRY_COUNT}` })).toBeVisible();
    expect(screen.getByRole("button", { name: "Learned 0" })).toBeVisible();
    const fronts = tableRows(screen.getByRole("table")).map(
      (row) => row.querySelector("button")?.textContent ?? "",
    );
    expect(fronts).toEqual(
      Array.from({ length: ENTRY_COUNT }, (_, index) => `Question ${index}`),
    );
  });

  it("rebuilds the lookup when the study state changes", async () => {
    const { store, current: currentState, replace } = memoryStore(buildState());
    render(<StudyView store={store} />);
    await screen.findByRole("button", {
      name: `Study ${ENTRY_COUNT + 1} cards`,
    });
    fireEvent.click(screen.getByRole("button", { name: "Biology" }));
    await screen.findByRole("heading", { name: "Biology" });
    expect(
      screen.getByText(`${ENTRY_COUNT} cards · ${ENTRY_COUNT} due`),
    ).toBeVisible();

    const current = currentState();
    const entry = countedEntry(
      "entry-fresh",
      DECK,
      "Fresh question",
      "Fresh answer",
    );
    await act(async () => {
      replace({
        ...current,
        revision: current.revision + 1,
        study: {
          ...current.study,
          entries: [...current.study.entries, entry],
          cards: [
            ...current.study.cards,
            countedCard("card-fresh", "entry-fresh"),
          ],
        },
      });
    });
    await waitFor(() =>
      expect(
        screen.getByText(`${ENTRY_COUNT + 1} cards · ${ENTRY_COUNT + 1} due`),
      ).toBeVisible(),
    );
    expect(
      screen.getByRole("button", { name: `All ${ENTRY_COUNT + 1}` }),
    ).toBeVisible();
  });

  it("finds the entry of the card it reveals", async () => {
    const { store } = memoryStore(buildState());
    render(<StudyView store={store} />);
    await screen.findByRole("button", {
      name: `Study ${ENTRY_COUNT + 1} cards`,
    });
    fireEvent.click(screen.getByRole("button", { name: "Biology" }));
    await screen.findByRole("heading", { name: "Biology" });
    fireEvent.click(
      screen.getByRole("button", { name: `Study ${ENTRY_COUNT} cards` }),
    );
    await screen.findByLabelText("Card question");
    expect(screen.getByText("Question 0")).toBeVisible();
    await revealAnswer();
    expect(screen.getByText("Answer 0")).toBeVisible();
  });

  it("counts the cards still due in the reviewed deck only", async () => {
    const { store } = memoryStore(buildState(1));
    render(<StudyView store={store} />);
    await screen.findByRole("button", { name: "Study 2 cards" });
    fireEvent.click(screen.getByRole("button", { name: "Biology" }));
    await screen.findByRole("heading", { name: "Biology" });
    expect(screen.getByText("1 card · 1 due")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Study 1 card" }));
    await screen.findByLabelText("Card question");
    await revealAnswer();
    fireEvent.click(screen.getByRole("button", { name: /^Good/ }));
    // The other deck still holds a due card, so only the reviewed deck's
    // remaining count can end the session.
    await screen.findByRole("heading", { name: "Done for today" });
  });

  it("shows the date of the last study after a grade", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-11T08:00:00Z"));
    const events = [
      countedEvent("old-1", "2026-01-05T09:00:00.000Z"),
      countedEvent("old-2", "2026-01-06T09:00:00.000Z"),
      countedEvent("old-3", "2026-01-07T09:00:00.000Z"),
      countedEvent("old-4", "2026-01-08T09:00:00.000Z"),
    ];
    const { store } = memoryStore(
      buildFixture(
        [
          { id: DECK, title: "Biology" },
          { id: OTHER_DECK, title: "Chemistry" },
          { id: EMPTY_DECK, title: "Physics" },
        ],
        [
          { id: "graded", deckId: DECK },
          { id: "old-1", deckId: DECK, due: LATER },
          { id: "old-2", deckId: DECK, due: LATER },
          { id: "old-3", deckId: DECK, due: LATER },
          { id: "old-4", deckId: DECK, due: LATER },
          { id: "other", deckId: OTHER_DECK },
        ],
        events,
      ),
    );
    render(<StudyView store={store} />);
    await screen.findByRole("button", { name: "Study 2 cards" });
    // The deck table reads the indexed last review of every card. It must not
    // walk the review events again for each deck it lists.
    eventReads = 0;
    await redrawDeckTable();
    expect(eventReads).toBeLessThanOrEqual(events.length);

    fireEvent.click(screen.getByRole("button", { name: "Biology" }));
    await screen.findByRole("heading", { name: "Biology" });
    fireEvent.click(screen.getByRole("button", { name: "Study 1 card" }));
    await screen.findByLabelText("Card question");
    await revealAnswer();
    fireEvent.click(screen.getByRole("button", { name: /^Good/ }));
    await screen.findByRole("heading", { name: "Done for today" });
    fireEvent.click(screen.getByRole("button", { name: /^Done$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Back to Study" }));
    const rows = tableRows(screen.getByRole("table"));
    expect(cellText(rows[0]!, 0)).toBe("Biology");
    expect(cellText(rows[0]!, 4)).toBe(dateText("2026-11-11T08:00:00.000Z"));
    expect(cellText(rows[1]!, 4)).toBe("Not studied yet");
  });

  it("shows no last study date when the only review was undone", async () => {
    const events = [
      countedEvent("undone", "2026-01-05T09:00:00.000Z", "2026-01-05T10:00:00.000Z"),
      countedEvent("other", "2026-01-06T09:00:00.000Z", "2026-01-06T10:00:00.000Z"),
    ];
    const { store } = memoryStore(
      buildFixture(
        [
          { id: DECK, title: "Biology" },
          { id: OTHER_DECK, title: "Chemistry" },
          { id: EMPTY_DECK, title: "Physics" },
        ],
        [
          { id: "undone", deckId: DECK },
          { id: "other", deckId: OTHER_DECK },
        ],
        events,
      ),
    );
    render(<StudyView store={store} />);
    await screen.findByRole("button", { name: "Study 2 cards" });
    eventReads = 0;
    await redrawDeckTable();
    expect(eventReads).toBeLessThanOrEqual(events.length);

    const rows = tableRows(screen.getByRole("table"));
    expect(cellText(rows[0]!, 0)).toBe("Biology");
    expect(cellText(rows[0]!, 4)).toBe("Not studied yet");
    expect(cellText(rows[1]!, 4)).toBe("Not studied yet");
  });

  it("shows no last study date for a deck without cards", async () => {
    const events = [
      countedEvent("studied", "2026-01-05T09:00:00.000Z"),
      countedEvent("other", "2026-01-06T09:00:00.000Z"),
    ];
    const { store } = memoryStore(
      buildFixture(
        [
          { id: DECK, title: "Biology" },
          { id: OTHER_DECK, title: "Chemistry" },
          { id: EMPTY_DECK, title: "Physics" },
        ],
        [
          { id: "studied", deckId: DECK },
          { id: "other", deckId: OTHER_DECK },
        ],
        events,
      ),
    );
    render(<StudyView store={store} />);
    await screen.findByRole("button", { name: "Study 2 cards" });
    eventReads = 0;
    await redrawDeckTable();
    expect(eventReads).toBeLessThanOrEqual(events.length);

    const rows = tableRows(screen.getByRole("table"));
    expect(cellText(rows[2]!, 0)).toBe("Physics");
    expect(cellText(rows[2]!, 2)).toContain("0 cards");
    expect(cellText(rows[2]!, 4)).toBe("Not studied yet");
  });

  it("queues the whole deck for Study more", async () => {
    const cards: { id: string; deckId: string; due?: string }[] = [];
    for (let index = 0; index < ENTRY_COUNT; index++)
      cards.push(
        index === 0
          ? { id: `card-${index}`, deckId: DECK }
          : { id: `card-${index}`, deckId: DECK, due: LATER },
      );
    cards.push({ id: "card-other", deckId: OTHER_DECK });
    const { store } = memoryStore(
      buildFixture(
        [
          { id: DECK, title: "Biology" },
          { id: OTHER_DECK, title: "Chemistry" },
        ],
        cards,
      ),
    );
    render(<StudyView store={store} />);
    await screen.findByRole("button", { name: "Study 2 cards" });
    fireEvent.click(screen.getByRole("button", { name: "Biology" }));
    await screen.findByRole("heading", { name: "Biology" });
    expect(
      screen.getByText(`${ENTRY_COUNT} cards · 1 due`),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Study 1 card" }));
    await screen.findByLabelText("Card question");
    await revealAnswer();
    fireEvent.click(screen.getByRole("button", { name: /^Good/ }));
    await screen.findByRole("heading", { name: "Done for today" });
    // Study more queues every card of the deck, not only the due ones, and it
    // finds them without scanning the entries for every card.
    entryReads = 0;
    fireEvent.click(screen.getByRole("button", { name: "Study more" }));
    await screen.findByText("1 of 60");
    expect(entryReads).toBeLessThanOrEqual(ENTRY_COUNT * 2);
  });
});
