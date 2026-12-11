// Types
import type { ScryfallCard } from "@/types";
import type { RecPlan } from "./deckSignals";

// Utils
import { signalQuery } from "./deckSignals";

const BASE = "https://api.scryfall.com";
/**
 * Scryfall's hard limit for /cards/search and /cards/collection is 2 requests
 * a second (a 429 locks the client out for 30s). Every request here waits its
 * turn on one shared schedule, since the searches and card lookups run at the
 * same time and both suggestion panels can be mounted.
 */
const REQUEST_SPACING_MS = 550;
let nextSlot = 0;

async function waitTurn(signal: AbortSignal): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + REQUEST_SPACING_MS;
  if (at > now) await sleep(at - now, signal);
}
/** Only a signal's top results are trusted; deeper ones are mostly noise. */
const RESULTS_PER_SIGNAL = 60;

export interface Recommendation {
  card: ScryfallCard;
  score: number;
  reasons: string[];
  /** What `diversify` spreads picks across; defaults to the lead reason. */
  group?: string;
}

// Session cache: plan key -> ranked pool (before per-deck exclusions, which the
// hook applies at render time so staging a swap doesn't trigger a refetch).
const cache = new Map<string, Recommendation[]>();

export function getCachedRecommendations(key: string): Recommendation[] | undefined {
  return cache.get(key);
}

/** Stable identity for a plan: same queries -> same results. */
export function planKey(plan: RecPlan, colorIdentity: string[]): string {
  return plan.signals
    .map((s) => `${s.label}=${signalQuery(plan, s, colorIdentity)}`)
    .join("|");
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}

async function searchScryfall(
  query: string,
  signal: AbortSignal,
): Promise<ScryfallCard[]> {
  const res = await fetch(
    `${BASE}/cards/search?q=${encodeURIComponent(query)}&order=edhrec&unique=cards`,
    { signal },
  );
  const data = await res.json();
  // "No cards found" comes back as a 404 error object: just an empty signal.
  if (data.object === "error") {
    if (res.status === 404) return [];
    throw new Error(data.details ?? "Scryfall search failed.");
  }
  return data.data as ScryfallCard[];
}

/**
 * Runs each signal's query (sequentially, spaced out), then merges results by
 * card name. A card's score is the sum of weight x rank-decay across every
 * signal that returned it, so cards several signals agree on rise to the top
 * and collect all of their reasons.
 */
export async function fetchRecommendations(
  plan: RecPlan,
  colorIdentity: string[],
  signal: AbortSignal,
): Promise<Recommendation[]> {
  const key = planKey(plan, colorIdentity);
  const cached = cache.get(key);
  if (cached) return cached;

  const byName = new Map<string, Recommendation>();
  for (const s of plan.signals) {
    await waitTurn(signal);
    const cards = await searchScryfall(signalQuery(plan, s, colorIdentity), signal);
    cards.slice(0, RESULTS_PER_SIGNAL).forEach((card, rank) => {
      const points = s.weight / (1 + rank / 15);
      const existing = byName.get(card.name);
      if (existing) {
        existing.score += points;
        if (!existing.reasons.includes(s.label)) existing.reasons.push(s.label);
      } else {
        byName.set(card.name, {
          card,
          score: points,
          reasons: [s.label],
        });
      }
    });
  }

  const ranked = diversify([...byName.values()]).map((r) => ({
    ...r,
    reasons: [...r.reasons, ...plan.constraintReasons],
  }));
  cache.set(key, ranked);
  return ranked;
}

/** How much each earlier pick sharing a card's lead reason discounts it. */
const REPEAT_PENALTY = 0.35;

const groupOf = (r: Recommendation) => r.group ?? r.reasons[0];

/**
 * Greedy re-rank so one dominant signal (e.g. a big tribe) can't fill every
 * slot: each pick discounts the remaining cards in its group (by default its
 * lead reason), letting the other signals surface on the first page.
 */
export function diversify(recs: Recommendation[]): Recommendation[] {
  const remaining = [...recs];
  const picked: Recommendation[] = [];
  const leadCounts = new Map<string, number>();
  const adjusted = (r: Recommendation) =>
    r.score / (1 + REPEAT_PENALTY * (leadCounts.get(groupOf(r)) ?? 0));

  while (remaining.length) {
    let best = 0;
    for (let i = 1; i < remaining.length; i++) {
      if (adjusted(remaining[i]) > adjusted(remaining[best])) best = i;
    }
    const [next] = remaining.splice(best, 1);
    picked.push(next);
    leadCounts.set(groupOf(next), (leadCounts.get(groupOf(next)) ?? 0) + 1);
  }
  return picked;
}

/** Scryfall's /cards/collection takes at most this many identifiers. */
const COLLECTION_CHUNK = 75;

// Hydrated cards by Scryfall id, shared across plans for the session.
const cardsById = new Map<string, ScryfallCard>();

export function getCachedCard(id: string): ScryfallCard | undefined {
  return cardsById.get(id);
}

/**
 * Loads full Scryfall cards for ids (EDHREC ids are Scryfall ids) into the
 * cache, in chunks spaced like the searches above. A failed chunk is skipped
 * rather than failing everything: those candidates just don't show.
 */
export async function hydrateByIds(
  ids: string[],
  signal: AbortSignal,
): Promise<void> {
  const missing = [...new Set(ids)].filter((id) => !cardsById.has(id));
  for (let i = 0; i < missing.length; i += COLLECTION_CHUNK) {
    await waitTurn(signal);
    const identifiers = missing
      .slice(i, i + COLLECTION_CHUNK)
      .map((id) => ({ id }));
    try {
      const res = await fetch(`${BASE}/cards/collection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers }),
        signal,
      });
      const data = await res.json();
      for (const card of (data.data ?? []) as ScryfallCard[]) {
        cardsById.set(card.id, card);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") throw err;
      console.error("Scryfall collection lookup failed:", err);
    }
  }
}

export interface CardNameIdentifier {
  name: string;
  /** Set code; picks that printing when Scryfall knows it. */
  set?: string;
}

/** Lookup key for a card name: case- and accent-insensitive. */
export function cardNameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Resolves typed card names (an imported decklist) to Scryfall cards, in
 * /cards/collection chunks on the shared schedule. A name sent with a set
 * that Scryfall can't match is retried by name alone. `found` is keyed by
 * `cardNameKey` of the full name and of each face, so a list that writes a
 * double-faced card by its front face still matches. Unlike
 * `hydrateByIds`, a failed request rejects: an import must not silently
 * lose cards.
 */
export async function resolveCardsByName(
  identifiers: CardNameIdentifier[],
  signal: AbortSignal,
): Promise<{ found: Map<string, ScryfallCard>; notFound: string[] }> {
  const found = new Map<string, ScryfallCard>();
  const remember = (card: ScryfallCard) => {
    cardsById.set(card.id, card);
    found.set(cardNameKey(card.name), card);
    for (const face of card.card_faces ?? []) {
      const key = cardNameKey(face.name);
      if (!found.has(key)) found.set(key, card);
    }
  };

  const lookup = async (batch: CardNameIdentifier[]) => {
    const missed: CardNameIdentifier[] = [];
    for (let i = 0; i < batch.length; i += COLLECTION_CHUNK) {
      await waitTurn(signal);
      const chunk = batch.slice(i, i + COLLECTION_CHUNK);
      const res = await fetch(`${BASE}/cards/collection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifiers: chunk.map((c) =>
            c.set ? { name: c.name, set: c.set } : { name: c.name },
          ),
        }),
        signal,
      });
      const data = await res.json();
      if (!res.ok || data.object === "error") {
        throw new Error(data.details ?? "Scryfall card lookup failed.");
      }
      ((data.data ?? []) as ScryfallCard[]).forEach(remember);
      for (const id of (data.not_found ?? []) as CardNameIdentifier[]) {
        if (id.name) missed.push(id);
      }
    }
    return missed;
  };

  const unique = new Map<string, CardNameIdentifier>();
  for (const id of identifiers) {
    const key = cardNameKey(id.name);
    if (!unique.has(key)) unique.set(key, id);
  }

  const missed = await lookup([...unique.values()]);
  const retry = missed.filter((m) => m.set).map((m) => ({ name: m.name }));
  const stillMissed = retry.length ? await lookup(retry) : [];

  const notFound = [
    ...missed.filter((m) => !m.set),
    ...stillMissed,
  ]
    .map((m) => m.name)
    .filter((name) => !found.has(cardNameKey(name)));
  return { found, notFound };
}
