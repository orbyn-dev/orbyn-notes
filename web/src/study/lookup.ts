import type {
  ReviewCard,
  StudyEntry,
  StudyState,
} from "../collections/contracts";

/**
 * Lookup tables for one study state. Membership tests read a map or a set
 * instead of scanning the entries again, so a deck costs one pass over the
 * cards rather than one pass over the entries per card.
 */
export type StudyLookup = {
  entryById: Map<string, StudyEntry>;
  cardById: Map<string, ReviewCard>;
  entriesByDeck: Map<string, StudyEntry[]>;
  entryIdsByDeck: Map<string, Set<string>>;
  lastReviewedAt: Map<string, string>;
  /** The cards a deck shows, in study order. A null deck keeps every card. */
  cardsForDeck: (deckId: string | null) => ReviewCard[];
  /** The cards a deck owns, grouped by their entry. */
  cardsOfDeck: (deckId: string) => ReviewCard[];
};

const lookups = new WeakMap<StudyState, StudyLookup>();

/**
 * The lookup for a study state. It is built once and reused while that state
 * stands, and rebuilt as soon as the state changes.
 */
export function studyLookup(state: StudyState): StudyLookup {
  const cached = lookups.get(state);
  if (cached) return cached;
  const lookup = buildLookup(state);
  lookups.set(state, lookup);
  return lookup;
}

function buildLookup(state: StudyState): StudyLookup {
  const entryById = new Map<string, StudyEntry>();
  const entriesByDeck = new Map<string, StudyEntry[]>();
  const entryIdsByDeck = new Map<string, Set<string>>();
  for (const entry of state.entries) {
    entryById.set(entry.id, entry);
    const entries = entriesByDeck.get(entry.deckId);
    if (entries) entries.push(entry);
    else entriesByDeck.set(entry.deckId, [entry]);
    const ids = entryIdsByDeck.get(entry.deckId);
    if (ids) ids.add(entry.id);
    else entryIdsByDeck.set(entry.deckId, new Set([entry.id]));
  }
  const cardById = new Map<string, ReviewCard>();
  const cardsByEntryId = new Map<string, ReviewCard[]>();
  for (const card of state.cards) {
    cardById.set(card.id, card);
    const cards = cardsByEntryId.get(card.entryId);
    if (cards) cards.push(card);
    else cardsByEntryId.set(card.entryId, [card]);
  }
  const lastReviewedAt = new Map<string, string>();
  for (const event of state.events) {
    if (event.undoneAt) continue;
    const seen = lastReviewedAt.get(event.cardId);
    if (!seen || event.at > seen) lastReviewedAt.set(event.cardId, event.at);
  }
  const deckCards = new Map<string | null, ReviewCard[]>();
  const ownDeckCards = new Map<string, ReviewCard[]>();
  const cardsForDeck = (deckId: string | null): ReviewCard[] => {
    const cachedCards = deckCards.get(deckId);
    if (cachedCards) return cachedCards;
    const ids = deckId ? entryIdsByDeck.get(deckId) : undefined;
    const cards = state.cards.filter((card) =>
      deckId ? !!ids?.has(card.entryId) : entryById.has(card.entryId),
    );
    deckCards.set(deckId, cards);
    return cards;
  };
  const cardsOfDeck = (deckId: string): ReviewCard[] => {
    const cachedCards = ownDeckCards.get(deckId);
    if (cachedCards) return cachedCards;
    const cards: ReviewCard[] = [];
    for (const entry of entriesByDeck.get(deckId) ?? []) {
      const own = cardsByEntryId.get(entry.id);
      if (own) cards.push(...own);
    }
    ownDeckCards.set(deckId, cards);
    return cards;
  };
  return {
    entryById,
    cardById,
    entriesByDeck,
    entryIdsByDeck,
    lastReviewedAt,
    cardsForDeck,
    cardsOfDeck,
  };
}
