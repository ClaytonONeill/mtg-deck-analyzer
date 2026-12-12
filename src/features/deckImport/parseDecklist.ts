// Types
import type { DeckFormat } from "@/types";

/**
 * Parses the decklist exports of other deckbuilding sites into plain
 * `quantity + name` lines. Pure: card names are resolved against Scryfall
 * later (`resolveCardsByName`). Recognised inputs:
 *
 * - Text, pasted or `.txt`: MTG Arena, Moxfield, Archidekt, TappedOut,
 *   Deckstats, MTGO and MTGGoldfish. See `parseText` for the syntax.
 * - MTGO `.dek` XML.
 * - CSV with a quantity and a name column (Moxfield, Archidekt, Deckbox,
 *   ManaBox exports).
 */

export type ImportZone = "commander" | "main" | "side";

export interface ParsedLine {
  qty: number;
  name: string;
  /** Set code hint, e.g. "m10". Only used to pick the printing. */
  set?: string;
  zone: ImportZone;
  /** A side-zone card that may really be the commander: lists without a
   * commander marker often put it in its own 1–2 card section, or (MTGO)
   * in the sideboard. Only matters when importing as Commander. */
  commanderCandidate?: boolean;
}

export interface ParsedDecklist {
  name?: string;
  lines: ParsedLine[];
  warnings: string[];
}

export function parseDecklist(text: string, filename?: string): ParsedDecklist {
  const ext = filename?.split(".").pop()?.toLowerCase();
  const trimmed = text.trim(); // trim() also drops a leading BOM
  let parsed: ParsedDecklist;
  if (ext === "dek" || trimmed.startsWith("<")) parsed = parseDek(trimmed);
  else if (ext === "csv" || looksLikeCsv(trimmed)) parsed = parseCsv(trimmed);
  else parsed = parseText(trimmed);
  return { ...parsed, lines: mergeLines(parsed.lines) };
}

/** Commander when the list marks a commander or is about 100 cards; null
 * when it can't tell, and the user picks. */
export function guessFormat(parsed: ParsedDecklist): DeckFormat | null {
  if (parsed.lines.some((l) => l.zone === "commander")) return "commander";
  const total = parsed.lines.reduce((n, l) => n + l.qty, 0);
  return total >= 98 && total <= 101 ? "commander" : null;
}

// --- Text -----------------------------------------------------------------

type Section = ImportZone | "skip" | "about";

const SECTIONS: Record<string, Section> = {
  commander: "commander",
  commanders: "commander",
  deck: "main",
  main: "main",
  mainboard: "main",
  maindeck: "main",
  "main deck": "main",
  sideboard: "side",
  side: "side",
  companion: "side",
  maybeboard: "skip",
  maybe: "skip",
  considering: "skip",
  tokens: "skip",
  token: "skip",
  about: "about",
};

/** Type group headings some exports insert ("Creatures (20)"); ignored. */
const GROUP_HEADING =
  /^(creatures?|instants?|sorcery|sorceries|artifacts?|enchantments?|lands?|planeswalkers?|battles?|spells?|other|non-?creature spells?)$/i;

const CARD_LINE = /^(\d+)\s*x?\s+(.+)$/i;

/**
 * Text lists. Supported syntax:
 * - `4 Name`, `4x Name`; a line with no quantity counts as one copy.
 * - Section headers (optionally `//`-prefixed, `:`-suffixed or with a
 *   count): Commander, Deck/Main, Sideboard, Companion, Maybeboard (skipped).
 * - `SB: 2 Name` (MTGO, TappedOut, Deckstats) goes to the sideboard.
 * - Trailing `(SET) 123` printings; `*F*`-style flags; `*CMDR*`
 *   (TappedOut), `[Commander{top}]` (Archidekt) and `# !Commander`
 *   (Deckstats) mark the commander; other `[...]`, `^...^` and `#tag`
 *   annotations are dropped.
 * - Arena's `About` / `Name ...` and Deckstats' `//NAME: ...` set the name.
 * - Without any section headers, blank lines split the list into blocks:
 *   the biggest is the main deck and the rest are the sideboard (MTGO,
 *   MTGGoldfish). Blocks of 1–2 cards are commander candidates.
 */
function parseText(text: string): ParsedDecklist {
  const warnings: string[] = [];
  const lines: ParsedLine[] = [];
  let name: string | undefined;
  let section: Section = "main";
  let sawHeader = false;
  // Blocks of lines with no section header, split by blank lines.
  const blocks: ParsedLine[][] = [[]];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      if (blocks[blocks.length - 1].length) blocks.push([]);
      continue;
    }

    const nameMatch = /^\/\/\s*name\s*:\s*(.+)$/i.exec(line);
    if (nameMatch) {
      name = nameMatch[1].trim();
      continue;
    }

    const heading = line
      .replace(/^\/\/\s*/, "")
      .replace(/\s*\(\d+\)\s*$/, "")
      .replace(/:\s*$/, "")
      .trim()
      .toLowerCase();
    if (!/^\d/.test(heading) && !/^sb:/i.test(line)) {
      if (Object.prototype.hasOwnProperty.call(SECTIONS, heading)) {
        section = SECTIONS[heading];
        sawHeader = true;
        continue;
      }
      if (GROUP_HEADING.test(heading)) continue;
    }
    if (section === "about") {
      const arenaName = /^name\s+(.+)$/i.exec(line);
      if (arenaName) name = arenaName[1].trim();
      continue;
    }
    if (section === "skip" || line.startsWith("//") || line.startsWith("#")) {
      continue;
    }

    let rest = line;
    let zone: ImportZone = section;
    if (/^sb:\s*/i.test(rest)) {
      rest = rest.replace(/^sb:\s*/i, "");
      zone = "side";
    }
    const m = CARD_LINE.exec(rest);
    const qty = m ? parseInt(m[1], 10) : 1;
    const card = parseCardText(m ? m[2] : rest);
    if (!card || qty <= 0) {
      warnings.push(`Couldn't read line: "${line}"`);
      continue;
    }
    if (card.zone === "skip") continue;
    const parsed: ParsedLine = {
      qty,
      name: card.name,
      set: card.set,
      zone: card.zone ?? zone,
    };
    if (sawHeader || zone === "side" || parsed.zone !== "main") {
      lines.push(parsed);
    } else {
      blocks[blocks.length - 1].push(parsed);
    }
  }

  const filled = blocks.filter((b) => b.length);
  if (filled.length > 1) {
    const size = (b: ParsedLine[]) => b.reduce((n, l) => n + l.qty, 0);
    const mainIdx = filled.reduce(
      (best, b, i) => (size(b) > size(filled[best]) ? i : best),
      0,
    );
    filled.forEach((block, i) => {
      if (i === mainIdx) return;
      const candidate = size(block) <= 2;
      block.forEach((l) => {
        l.zone = "side";
        if (candidate) l.commanderCandidate = true;
      });
    });
  }
  lines.push(...filled.flat());
  markSmallSideboard(lines);

  return { name, lines, warnings };
}

/** Strips annotations from the part of a line after the quantity. */
function parseCardText(
  text: string,
): { name: string; set?: string; zone?: ImportZone | "skip" } | null {
  let s = text;
  let zone: ImportZone | "skip" | undefined;

  // Deckstats: "1 Atraxa # !Commander"; Moxfield/others: "#tag".
  const hash = /\s#(.*)$/.exec(s);
  if (hash) {
    if (/!commander/i.test(hash[1])) zone = "commander";
    s = s.slice(0, hash.index);
  }
  // Archidekt: "[Commander{top}]", "[Ramp,Draw]", "^Have,#37d67a^".
  s = s.replace(/\[([^\]]*)\]/g, (_, cats: string) => {
    const lower = cats.toLowerCase();
    if (/\bcommander\b/.test(lower)) zone = "commander";
    else if (/\bsideboard\b/.test(lower)) zone = "side";
    else if (/\bmaybeboard\b|\bconsidering\b/.test(lower)) zone = "skip";
    return " ";
  });
  s = s.replace(/\^[^^]*\^/g, " ");
  // TappedOut "*CMDR*"; foil / etched flags "*F*", "*E*".
  s = s.replace(/\*([A-Za-z]+)\*/g, (_, flag: string) => {
    if (flag.toUpperCase() === "CMDR") zone = "commander";
    return " ";
  });
  s = s.trim();

  // Printing: "(M10) 146", "(c21) 263", "(PLST) LRW-256", or just "(M10)".
  let set: string | undefined;
  const printing = /\s\(([A-Za-z0-9]{2,6})\)(?:\s+\S+)?$/.exec(s);
  if (printing) {
    set = printing[1].toLowerCase();
    s = s.slice(0, printing.index);
  }

  const name = normalizeName(s);
  return name ? { name, set, zone } : null;
}

/** Collapses whitespace and writes split cards as "Fire // Ice". */
function normalizeName(name: string): string {
  return name
    .replace(/\s*\/\/?\s*/g, " // ")
    .replace(/\s+/g, " ")
    .trim();
}

/** With no explicit commander, a 1–2 card sideboard (MTGO's way of
 * exporting a commander) holds commander candidates. */
function markSmallSideboard(lines: ParsedLine[]): void {
  if (lines.some((l) => l.zone === "commander")) return;
  const side = lines.filter((l) => l.zone === "side");
  const total = side.reduce((n, l) => n + l.qty, 0);
  if (total > 0 && total <= 2) side.forEach((l) => (l.commanderCandidate = true));
}

// --- MTGO .dek ------------------------------------------------------------

function parseDek(xml: string): ParsedDecklist {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) {
    return { lines: [], warnings: ["Couldn't read the .dek file."] };
  }
  const lines: ParsedLine[] = [];
  doc.querySelectorAll("Cards").forEach((el) => {
    const qty = parseInt(el.getAttribute("Quantity") ?? "", 10);
    const name = normalizeName(el.getAttribute("Name") ?? "");
    if (!name || !(qty > 0)) return;
    const side = el.getAttribute("Sideboard")?.toLowerCase() === "true";
    lines.push({ qty, name, zone: side ? "side" : "main" });
  });
  markSmallSideboard(lines);
  return { lines, warnings: [] };
}

// --- CSV ------------------------------------------------------------------

const QTY_COLUMNS = ["count", "quantity", "qty", "amount", "total qty"];
const NAME_COLUMNS = ["name", "card name", "card"];
const SET_COLUMNS = ["edition", "set", "set code", "edition code"];
const BOARD_COLUMNS = ["board", "category", "categories", "section", "zone"];

function looksLikeCsv(text: string): boolean {
  const header = text.split(/\r?\n/, 1)[0] ?? "";
  if (!header.includes(",")) return false;
  const cols = splitCsv(header)[0]?.map((c) => c.trim().toLowerCase()) ?? [];
  return cols.some((c) => NAME_COLUMNS.includes(c));
}

function parseCsv(text: string): ParsedDecklist {
  const rows = splitCsv(text);
  const header = (rows.shift() ?? []).map((c) => c.trim().toLowerCase());
  const col = (names: string[]) => header.findIndex((h) => names.includes(h));
  const qtyCol = col(QTY_COLUMNS);
  const nameCol = col(NAME_COLUMNS);
  const setCol = col(SET_COLUMNS);
  const boardCol = col(BOARD_COLUMNS);
  if (nameCol < 0) {
    return {
      lines: [],
      warnings: ["The CSV file has no Name column."],
    };
  }

  const lines: ParsedLine[] = [];
  for (const row of rows) {
    const name = normalizeName(row[nameCol] ?? "");
    if (!name) continue;
    const qty = qtyCol >= 0 ? parseInt(row[qtyCol] ?? "", 10) : 1;
    if (!(qty > 0)) continue;
    const board = boardCol >= 0 ? (row[boardCol] ?? "").toLowerCase() : "";
    if (/maybe|consider|token/.test(board)) continue;
    const zone: ImportZone = /commander/.test(board)
      ? "commander"
      : /side/.test(board)
        ? "side"
        : "main";
    // Some exports put the full set name here; only codes help Scryfall.
    const set = setCol >= 0 ? row[setCol]?.trim().toLowerCase() : undefined;
    const isCode = !!set && /^[a-z0-9]{2,6}$/.test(set);
    lines.push({ qty, name, zone, set: isCode ? set : undefined });
  }
  markSmallSideboard(lines);
  return { lines, warnings: [] };
}

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, CRLF. */
function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

// --- Shared ---------------------------------------------------------------

/** Combines repeated lines for the same card and zone. */
function mergeLines(lines: ParsedLine[]): ParsedLine[] {
  const byKey = new Map<string, ParsedLine>();
  for (const l of lines) {
    const key = `${l.zone}|${l.name.toLowerCase()}`;
    const existing = byKey.get(key);
    if (existing) existing.qty += l.qty;
    else byKey.set(key, { ...l });
  }
  return [...byKey.values()];
}
