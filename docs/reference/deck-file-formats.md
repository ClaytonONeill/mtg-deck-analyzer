# Deck file formats

This page specifies the three deck export formats (JSON, Excel, and text), the JSON schema that **Import Deck** accepts, and the decklist formats it reads from other deckbuilding sites.

For the steps to import or export a deck, see [Import and export a deck](../how-to/import-and-export-a-deck.md). For how decks are stored, see [Data model](data-model.md).

Source: `src/store/deckStore.ts` (`defaultExportFilename`, `buildDeckTextExport`, `buildDeckExportBlob`, `buildDeckXlsxBlob`, `importDeckFromFile`, `isValidDeck`), `src/features/formats/formats.ts` (`getDeckViolations`, `maxCopies`), `src/features/deckImport/` (`parseDecklist`, `guessFormat`, `buildDeckFromParsed`), `src/features/recommendations/utils/scryfallRecs.ts` (`resolveCardsByName`) and `src/types/index.ts`.

## Format summary

| Format | "Export Deck" **Format** button | Extension | MIME type | Importable |
| --- | --- | --- | --- | --- |
| JSON | "JSON" | `.json` | `application/json` | Yes |
| Excel | "Excel (.xlsx)" | `.xlsx` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | No |
| Text | "Text List" | `.txt` | `text/plain` | Yes, as a decklist (see [Importing from other sites](#importing-from-other-sites)) |

The import file picker accepts `.txt`, `.dek`, `.csv` and `.json`. A `.json` file is restored as a full deck record. Every other file, and pasted text, is read as a decklist: only card names, quantities, zones and set codes are kept.

## Default filenames

The default filename is the deck name with each run of whitespace replaced by one underscore, then `.` and the format extension:

```text
<deck name, whitespace → "_">.<json | xlsx | txt>
```

| Deck name | Format | Default filename |
| --- | --- | --- |
| `Atraxa Superfriends` | JSON | `Atraxa_Superfriends.json` |
| `Atraxa Superfriends` | Text | `Atraxa_Superfriends.txt` |

Other characters are not changed. The **File name** field is editable. Switching format replaces a trailing `.json`, `.xlsx`, or `.txt` (case-insensitive) with the new extension.

### Exporting a version

On the deck detail page, exporting while a saved version is active exports the version applied to the deck. Its `name` becomes `<deck name> (<version label>)`, and the default filename is built from that name. All other top-level fields, including `id` and `versions`, are those of the deck.

## JSON

### Export

The JSON export is the full `Deck` object, written with `JSON.stringify(deck, null, 2)` (two-space indent). No fields are added, removed, or renamed. Fields that are `undefined` in memory are omitted from the file.

### `Deck` (top level)

| Field | Type | Checked on import | Description |
| --- | --- | --- | --- |
| `id` | string | Yes | Deck identifier. Used to detect an existing deck on import. |
| `name` | string | Yes | Deck name. |
| `format` | string | Normalized | One of `commander`, `standard`, `pioneer`, `modern`, `legacy`, `vintage`, `pauper`. A missing or unknown value imports as `commander`, so files exported before formats existed import as Commander decks. |
| `commander` | `ScryfallCard` or `null` | No | The commander. |
| `partner` | `ScryfallCard` or `null` | No | The partner commander. |
| `colorIdentity` | string[] | No | Combined color identity, letters from `W`, `U`, `B`, `R`, `G`. Recalculated from the cards on import for non-Commander decks. |
| `entries` | `DeckEntry[]` | Yes (must be an array) | The main deck, excluding commander and partner. |
| `sideboard` | `DeckEntry[]` | Normalized | The sideboard. Missing imports as `[]`. |
| `createdAt` | string | Yes | ISO 8601 timestamp. |
| `updatedAt` | string | Yes | ISO 8601 timestamp. Replaced with the current time when the deck is saved. |
| `objectives` | `Objective[]` | No | The deck's Strategy (its 1–2 core plans). |
| `versions` | `DeckVersion[]` | No | Saved deck versions. |

### `DeckEntry`

| Field | Type | Description |
| --- | --- | --- |
| `card` | `ScryfallCard` | The card. |
| `quantity` | number | Number of copies. |
| `category` | `CardCategory` | One of `Commander`, `Creature`, `Land`, `Instant`, `Sorcery`, `Enchantment`, `Artifact`, `Planeswalker`, `Other`. |
| `objectiveIds` | string[] | IDs of the user's Objectives tagged on this card. |
| `type_line` | string (optional) | Card type line. |

### `DeckVersion`

| Field | Type | Description |
| --- | --- | --- |
| `id` | string | Version identifier. |
| `name` | string | Version name. |
| `note` | string | Version note. |
| `swaps` | `{ removeCardId: string; addCard: ScryfallCard }[]` | Cards swapped out (by Scryfall card `id`) and in. |
| `objectiveOverrides` | `{ cardId: string; objectiveIds: string[] }[]` | Objectives for swapped-in cards, by Scryfall card `id`. |
| `createdAt` | string | ISO 8601 timestamp. |

### `Objective`

| Field | Type | Description |
| --- | --- | --- |
| `id` | string | Objective identifier. |
| `label` | string | Display label. |
| `description` | string | Description. |
| `color` | string | Display color. |
| `createdAt` | string | ISO 8601 timestamp. |

### `ScryfallCard`

Cards are stored as a subset of the Scryfall card object.

| Field | Type | Required in type |
| --- | --- | --- |
| `id` | string | Yes |
| `name` | string | Yes |
| `mana_cost` | string | Yes |
| `cmc` | number | Yes |
| `type_line` | string | Yes |
| `oracle_text` | string | Yes |
| `color_identity` | string[] | Yes |
| `colors` | string[] | Yes |
| `legalities` | `Record<string, string>` | Yes |
| `power`, `toughness` | string | No |
| `keywords` | string[] | No |
| `image_uris` | `{ small, normal, large, art_crop? }` (strings) | No |
| `card_faces` | `{ name, mana_cost, type_line?, oracle_text?, power?, toughness?, image_uris? }[]` | No |
| `prices` | `{ usd, usd_foil, usd_etched, eur, eur_foil, tix }` (string or `null`) | No |

### Import validation

`importDeckFromFile` reads the file as text and applies these checks in order. The first failure rejects the file with the message shown.

| Check | Error message |
| --- | --- |
| File cannot be read | `Failed to read file.` |
| Contents are not valid JSON | `Could not parse file. Make sure it is a valid deck JSON.` |
| Top level is not an object, or `id`, `name`, `createdAt`, `updatedAt` is not a string, or `entries` is not an array | `Invalid deck file — missing required fields.` |
| A card is over its format's copy limit (see below) | Commander: `Invalid deck file — Commander decks can only contain one copy of: <names>.` Other formats: `Invalid deck file — too many copies for <format> of: <names>.` |

Before the copy-limit check, the deck is normalized: `format`, `sideboard`, `commander`, `partner`, `colorIdentity`, `objectives`, and `versions` get defaults when missing, and `entries` and `sideboard` items without a `card.name` are dropped. Nested objects are not otherwise type-checked.

#### Copy-limit rejection

Copies are counted by card `name` (not Scryfall `id`) across `commander`, `partner`, `entries`, and `sideboard`, using each entry's `quantity`. `versions[].swaps` are not counted. The limit per card is `maxCopies` for the deck's format: 1 in Commander and 4 elsewhere, 1 for a card restricted in Vintage, unlimited for basic lands and "any number of cards named" cards, and the printed number for "up to seven/nine cards named" cards. See [Deck rules](deck-rules.md#copy-limits).

Banned cards, cards outside the color identity, and size problems don't reject the file. They import and are flagged in the deck builder.

#### After validation

| Condition | Result |
| --- | --- |
| No deck in the library has the file's `id` | The deck is saved as-is. |
| A deck with the same `id` exists | A "Deck Already Exists" dialog offers "Overwrite existing deck", "Keep both (imported copy renamed)", and "Cancel". |
| "Overwrite existing deck" | The imported deck replaces the existing deck with that `id`. |
| "Keep both" | The imported deck is saved with a new random `id` and the name `<name> (imported)`. |

### Minimal JSON example

This file passes every import check. It includes every top-level `Deck` field. Only `id`, `name`, `createdAt`, `updatedAt`, and `entries` are checked, but the app reads the other fields once the deck is loaded.

```json
{
  "id": "6f1c2a9e-0000-4000-8000-000000000001",
  "name": "Example Deck",
  "commander": null,
  "partner": null,
  "colorIdentity": [],
  "entries": [
    {
      "card": {
        "id": "00000000-0000-4000-8000-0000000000aa",
        "name": "Sol Ring",
        "mana_cost": "{1}",
        "cmc": 1,
        "type_line": "Artifact",
        "oracle_text": "{T}: Add {C}{C}.",
        "color_identity": [],
        "colors": [],
        "legalities": { "commander": "legal" }
      },
      "quantity": 1,
      "category": "Artifact",
      "objectiveIds": []
    }
  ],
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z",
  "objectives": [],
  "versions": []
}
```

## Text

The text export is also what the "Copy" button copies to the clipboard. That button appears only when the "Text List" format is selected.

### Layout

Lines are joined with `\n` (LF). There is no trailing newline.

When the deck has a commander or partner:

```text
Commander
1 <commander name>
1 <partner name>

Deck
<quantity> <card name>
<quantity> <card name>
...
```

- The `Commander` header is followed by the commander, then the partner, each present only if set.
- One blank line separates the sections.
- The `Deck` header is followed by one line per `entries` item, in `entries` order.

When the deck has a sideboard, a blank line and a `Sideboard` header follow the main deck, then one line per `sideboard` item. A deck with a sideboard but no commander starts with the `Deck` header:

```text
Deck
4 Lightning Bolt
20 Mountain

Sideboard
2 Pyroblast
```

When the deck has no commander, partner, or sideboard, there are no headers or blank lines. The output is only the `<quantity> <card name>` lines.

Each card line is the entry's `quantity`, one space, and `card.name`. Set codes, collector numbers, categories, and Objectives are not included.

### Example

```text
Commander
1 Atraxa, Praetors' Voice

Deck
1 Sol Ring
10 Forest
```

## Excel (.xlsx)

### Workbook

| Property | Value |
| --- | --- |
| Sheets | One, named `Deck` |
| Header row | Row 1, the column names below |
| Data rows | One per card row, starting at row 2 |

### Row order

1. Commander, if set
2. Partner, if set
3. Each `entries` item, in `entries` order
4. Each `sideboard` item, in `sideboard` order

### Columns

| Column | Value |
| --- | --- |
| `Quantity` | `1` for commander and partner, otherwise the entry's `quantity` |
| `Name` | `card.name` |
| `Category` | `Commander` for commander and partner, `Sideboard` for sideboard cards, otherwise the entry's `category` |
| `Type Line` | `card.type_line` |
| `Mana Cost` | `card.mana_cost`, in Scryfall notation (for example `{2}{G}{U}`) |
| `CMC` | `card.cmc` |
| `Color Identity` | `card.color_identity` joined with no separator (for example `GU`; empty for colorless) |

Objectives, Strategy, versions, prices, and images are not included.

## Importing from other sites

**Import Deck** reads a decklist and then looks up every card name on Scryfall. How the source is detected:

| Source | Detected when |
| --- | --- |
| MTGO `.dek` (XML) | The file name ends in `.dek`, or the text starts with `<` |
| CSV | The file name ends in `.csv`, or the first line contains a comma and a name column |
| Text | Anything else, including pasted text and `.txt` files |

### Text

One card per line, as `<quantity> <name>`. Lines are trimmed and blank lines are allowed.

| Syntax | Example | Meaning | Used by |
| --- | --- | --- | --- |
| Quantity | `4 Name`, `4x Name`, `4 x Name` | Copies. A line with no quantity counts as 1. | All |
| Section header | `Commander`, `Deck`, `Main`, `Mainboard`, `Sideboard`, `Companion`, `Maybeboard`, `Considering`, `Tokens` | Sets the zone for the lines that follow. Case-insensitive, with an optional `//` prefix, `:` suffix or `(count)`. `Companion` goes to the sideboard. `Maybeboard`, `Considering` and `Tokens` are skipped. | MTG Arena, Deckstats, Moxfield |
| Type heading | `Creatures (20)`, `Lands` | Ignored | MTGGoldfish, Moxfield |
| `SB:` prefix | `SB: 2 Duress` | Sideboard | MTGO, TappedOut, Deckstats |
| Printing | `1 Sol Ring (C21) 263` | `C21` picks the printing; the collector number is ignored | MTG Arena, Moxfield, Archidekt |
| `*CMDR*` | `1x Atraxa, Praetors' Voice *CMDR*` | Commander | TappedOut |
| `[Category]` | `1x Atraxa (c16) 28 [Commander{top}]` | `Commander` marks the commander, `Sideboard` the sideboard, and `Maybeboard` skips the card. Other categories are dropped. | Archidekt |
| `# !Commander` | `1 Atraxa # !Commander` | Commander. Any other `#…` comment is dropped. | Deckstats |
| Flags | `*F*`, `*E*`, `^Have,#37d67a^` | Dropped | Moxfield, Archidekt |
| Deck name | `About` then `Name My Deck`; `//NAME: My Deck` | Fills **Deck name** | MTG Arena, Deckstats |
| Comment | a line starting with `#` or `//` | Ignored | Deckstats |

Split cards written with one slash (`Fire/Ice`, MTGO style) are read as `Fire // Ice`. Repeated lines for the same card in the same zone are added together.

When a list has no section headers at all, blank lines split it into blocks. The largest block is the main deck and every other block is the sideboard (MTGO, MTGGoldfish). A block of 1–2 cards is a **commander candidate**, which covers sites that list the commander apart from the deck without marking it.

### MTGO `.dek`

Each `<Cards Quantity="…" Name="…" Sideboard="true|false">` element is one line. `Sideboard="true"` puts it in the sideboard.

### CSV

The first row is the header. Column names are case-insensitive:

| Field | Accepted column names | Required |
| --- | --- | --- |
| Name | `Name`, `Card Name`, `Card` | Yes |
| Quantity | `Count`, `Quantity`, `Qty`, `Amount`, `Total Qty` | No; 1 when absent |
| Set | `Edition`, `Set`, `Set Code`, `Edition Code` | No; used only when it is a 2–6 character code |
| Zone | `Board`, `Category`, `Categories`, `Section`, `Zone` | No; a value containing `commander` → commander, `side` → sideboard, `maybe`/`consider`/`token` → skipped |

Quoted fields and doubled quotes (`""`) follow RFC 4180.

### Commander candidates

With no commander marker anywhere in the list, a sideboard of 1–2 cards (how MTGO exports a commander) is also treated as commander candidates.

### Format guess

The **Format** select defaults to Commander when the list marks a commander or has 98–101 cards in total. Otherwise the user chooses.

### Card lookup

Names go to Scryfall's `/cards/collection` in batches of 75, on the shared 550 ms schedule (see [External services](external-services.md)). A name sent with a set code that Scryfall can't match is retried by name alone. Matching is case- and accent-insensitive and also accepts the front face of a double-faced card. Names that still don't match are listed in the preview and skipped.

Basic lands (Plains, Island, Swamp, Mountain, Forest) use the builder's own basic land cards, so the Basic Lands panel adjusts the same entries.

### Building the deck

- **Commander**: the chosen commander and partner take one copy each out of the list. Other cards marked as commander, and unchosen commander candidates, go to the main deck. Every other sideboard card is left out, and the preview gives the count.
- **Other formats**: commander-marked cards go to the main deck. The sideboard is kept.

Copy-limit breaks, the same check JSON import uses (see [Copy-limit rejection](#copy-limit-rejection)), block the import. Banned or not-legal cards and cards outside the commander's color identity are imported and flagged in the builder. The preview lists up to five of them.
