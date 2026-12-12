// Types
import type { Deck, DeckFormat, DeckZone, ScryfallCard } from "@/types";
import type { ParsedDecklist, ParsedLine } from "./parseDecklist";

// Store
import {
  addCardToDeck,
  createNewDeck,
  setCommander,
  setPartner,
} from "@/store/deckStore";

// Utils
import { FORMATS, getDeckViolations, getRules } from "@/features/formats/formats";
import { BASIC_LANDS } from "@/features/deckBuilder/utils/basicLands";
import { cardNameKey } from "@/features/recommendations/utils/scryfallRecs";

const BASICS_BY_KEY = new Map(BASIC_LANDS.map((c) => [cardNameKey(c.name), c]));

/** The resolved card for a parsed line. Basic lands use the builder's own
 * basics, so the Basic Lands panel adjusts the same entries. */
export function cardForLine(
  line: Pick<ParsedLine, "name">,
  found: Map<string, ScryfallCard>,
): ScryfallCard | undefined {
  const key = cardNameKey(line.name);
  const card = found.get(key);
  return BASICS_BY_KEY.get(cardNameKey(card?.name ?? "")) ?? card;
}

export function canBeCommander(card: ScryfallCard): boolean {
  const type = card.type_line ?? "";
  return (
    (/\bLegendary\b/.test(type) && /\bCreature\b/.test(type)) ||
    /can be your commander/i.test(card.oracle_text ?? "")
  );
}

/** Commander and partner the preview should preselect: cards the list
 * marks as commander, else commander candidates that can be one. */
export function guessCommanders(
  parsed: ParsedDecklist,
  found: Map<string, ScryfallCard>,
): string[] {
  const pick = (lines: ParsedLine[]) =>
    lines
      .map((l) => cardForLine(l, found))
      .filter((c): c is ScryfallCard => !!c && canBeCommander(c))
      .map((c) => c.name)
      .slice(0, 2);
  const marked = pick(parsed.lines.filter((l) => l.zone === "commander"));
  return marked.length
    ? marked
    : pick(parsed.lines.filter((l) => l.commanderCandidate));
}

export interface BuildOptions {
  parsed: ParsedDecklist;
  found: Map<string, ScryfallCard>;
  name: string;
  format: DeckFormat;
  /** Card names; Commander only. */
  commanderName?: string | null;
  partnerName?: string | null;
}

export interface BuildResult {
  deck: Deck;
  /** Copy-limit breaks. These block the import, as for JSON files. */
  errors: string[];
  /** Cards that import but break other rules; the builder flags them. */
  notices: string[];
}

/**
 * Builds a new deck from a parsed list. Every card goes through
 * `addCardToDeck`, so categories and colors match decks made in the builder.
 * In Commander, lines marked as commander but not chosen go to the main
 * deck, and sideboard cards are left out.
 */
export function buildDeckFromParsed({
  parsed,
  found,
  name,
  format,
  commanderName,
  partnerName,
}: BuildOptions): BuildResult {
  const rules = FORMATS[format];
  let deck = createNewDeck(name.trim(), format);
  const notices: string[] = [];
  // Copies still to place per card name, after taking out the commanders.
  const reserved = new Map<string, number>();

  if (rules.hasCommander) {
    const lookup = (n?: string | null) =>
      n
        ? parsed.lines
            .map((l) => cardForLine(l, found))
            .find((c) => c?.name === n)
        : undefined;
    const commander = lookup(commanderName);
    const partner = commander ? lookup(partnerName) : undefined;
    if (commander) {
      deck = setCommander(deck, commander);
      reserved.set(commander.name, 1);
    }
    if (partner && partner.name !== commander?.name) {
      deck = setPartner(deck, partner);
      reserved.set(partner.name, (reserved.get(partner.name) ?? 0) + 1);
    }
  }

  let skippedSide = 0;
  // Commander lines first, so they're the copies the commander replaces.
  const ordered = [
    ...parsed.lines.filter((l) => l.zone === "commander" || l.commanderCandidate),
    ...parsed.lines.filter((l) => !(l.zone === "commander" || l.commanderCandidate)),
  ];
  for (const line of ordered) {
    const card = cardForLine(line, found);
    if (!card) continue;

    let qty = line.qty;
    const held = reserved.get(card.name) ?? 0;
    if (held) {
      const used = Math.min(held, qty);
      reserved.set(card.name, held - used);
      qty -= used;
    }

    let zone: DeckZone = line.zone === "side" ? "side" : "main";
    if (rules.hasCommander && zone === "side") {
      if (line.commanderCandidate) {
        zone = "main";
      } else {
        skippedSide += qty;
        continue;
      }
    }
    for (let i = 0; i < qty; i++) deck = addCardToDeck(deck, card, zone);
  }

  if (skippedSide) {
    notices.push(
      `${skippedSide} sideboard card${skippedSide === 1 ? "" : "s"} left out: ${rules.label} decks don't use a sideboard.`,
    );
  }

  const violations = getDeckViolations(deck);
  const overLimit = violations
    .filter((v) => v.kind === "copies" && v.cardName)
    .map((v) => v.cardName as string);
  const errors = overLimit.length
    ? [
        getRules(deck).copyLimit === 1
          ? `${rules.label} decks can only contain one copy of: ${overLimit.join(", ")}.`
          : `Too many copies for ${rules.label} of: ${overLimit.join(", ")}.`,
      ]
    : [];

  const illegal = violations
    .filter((v) => (v.kind === "illegal" || v.kind === "color") && v.cardName)
    .map((v) => v.cardName as string);
  if (illegal.length) {
    notices.push(
      `${illegal.length} card${illegal.length === 1 ? "" : "s"} will be flagged in the builder (banned, not legal, or outside the color identity): ${illegal.slice(0, 5).join(", ")}${illegal.length > 5 ? `, +${illegal.length - 5} more` : ""}.`,
    );
  }

  return { deck, errors, notices };
}
