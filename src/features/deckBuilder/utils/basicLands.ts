// Types
import type { DeckEntry, ScryfallCard } from "@/types";

// Utils
import { FORMAT_ORDER } from "@/features/formats/formats";

// Basic lands are legal in every format.
const BASIC_LEGALITIES: Record<string, string> = Object.fromEntries(
  FORMAT_ORDER.map((f) => [f, "legal"]),
);

export const BASIC_LANDS: ScryfallCard[] = [
  {
    id: "plains",
    name: "Plains",
    mana_cost: "",
    cmc: 0,
    type_line: "Basic Land — Plains",
    oracle_text: "{T}: Add {W}.",
    color_identity: ["W"],
    colors: [],
    legalities: BASIC_LEGALITIES,
    image_uris: {
      small:
        "https://cards.scryfall.io/small/front/4/e/4ef17ed4-a9b5-4b8e-b4cb-2ecb7e5898c3.jpg",
      normal:
        "https://cards.scryfall.io/normal/front/4/e/4ef17ed4-a9b5-4b8e-b4cb-2ecb7e5898c3.jpg",
      large:
        "https://cards.scryfall.io/large/front/4/e/4ef17ed4-a9b5-4b8e-b4cb-2ecb7e5898c3.jpg",
    },
  },
  {
    id: "island",
    name: "Island",
    mana_cost: "",
    cmc: 0,
    type_line: "Basic Land — Island",
    oracle_text: "{T}: Add {U}.",
    color_identity: ["U"],
    colors: [],
    legalities: BASIC_LEGALITIES,
    image_uris: {
      small:
        "https://cards.scryfall.io/small/front/1/7/17e2b637-72b1-4457-aaba-66d51107be4c.jpg",
      normal:
        "https://cards.scryfall.io/normal/front/1/7/17e2b637-72b1-4457-aaba-66d51107be4c.jpg",
      large:
        "https://cards.scryfall.io/large/front/1/7/17e2b637-72b1-4457-aaba-66d51107be4c.jpg",
    },
  },
  {
    id: "swamp",
    name: "Swamp",
    mana_cost: "",
    cmc: 0,
    type_line: "Basic Land — Swamp",
    oracle_text: "{T}: Add {B}.",
    color_identity: ["B"],
    colors: [],
    legalities: BASIC_LEGALITIES,
    image_uris: {
      small:
        "https://cards.scryfall.io/small/front/3/1/319bc1f0-ee42-44e5-b08b-735613ded2ba.jpg",
      normal:
        "https://cards.scryfall.io/normal/front/3/1/319bc1f0-ee42-44e5-b08b-735613ded2ba.jpg",
      large:
        "https://cards.scryfall.io/large/front/3/1/319bc1f0-ee42-44e5-b08b-735613ded2ba.jpg",
    },
  },
  {
    id: "mountain",
    name: "Mountain",
    mana_cost: "",
    cmc: 0,
    type_line: "Basic Land — Mountain",
    oracle_text: "{T}: Add {R}.",
    color_identity: ["R"],
    colors: [],
    legalities: BASIC_LEGALITIES,
    image_uris: {
      small:
        "https://cards.scryfall.io/small/front/2/7/279df7e2-2a3b-464a-a7df-e91da28e3a8c.jpg",
      normal:
        "https://cards.scryfall.io/normal/front/2/7/279df7e2-2a3b-464a-a7df-e91da28e3a8c.jpg",
      large:
        "https://cards.scryfall.io/large/front/2/7/279df7e2-2a3b-464a-a7df-e91da28e3a8c.jpg",
    },
  },
  {
    id: "forest",
    name: "Forest",
    mana_cost: "",
    cmc: 0,
    type_line: "Basic Land — Forest",
    oracle_text: "{T}: Add {G}.",
    color_identity: ["G"],
    colors: [],
    legalities: BASIC_LEGALITIES,
    image_uris: {
      small:
        "https://cards.scryfall.io/small/front/d/2/d232fcc2-12f6-401a-b1aa-ddff11cb9378.jpg",
      normal:
        "https://cards.scryfall.io/normal/front/d/2/d232fcc2-12f6-401a-b1aa-ddff11cb9378.jpg",
      large:
        "https://cards.scryfall.io/large/front/d/2/d232fcc2-12f6-401a-b1aa-ddff11cb9378.jpg",
    },
  },
];

const BASIC_LANDS_BY_ID = new Map(BASIC_LANDS.map((l) => [l.id, l]));

/** Saved decks store each card's JSON, so basics added before an image fix
 * keep their old URLs. Re-point them at the current `BASIC_LANDS` images. */
export function withCurrentBasicLandImages(entries: DeckEntry[]): DeckEntry[] {
  return entries.map((e) => {
    const basic = BASIC_LANDS_BY_ID.get(e.card.id);
    return basic ? { ...e, card: { ...e.card, image_uris: basic.image_uris } } : e;
  });
}
