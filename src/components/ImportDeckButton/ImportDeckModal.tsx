// Modules
import { useEffect, useMemo, useRef, useState } from "react";

// Types
import type { Deck, DeckFormat, ScryfallCard } from "@/types";
import type { ParsedDecklist } from "@/features/deckImport/parseDecklist";

// Store
import { deckStore } from "@/store/deckStore";

// Utils
import { FORMATS, FORMAT_ORDER } from "@/features/formats/formats";
import {
  guessFormat,
  parseDecklist,
} from "@/features/deckImport/parseDecklist";
import {
  buildDeckFromParsed,
  canBeCommander,
  cardForLine,
  guessCommanders,
} from "@/features/deckImport/buildDeckFromParsed";
import { resolveCardsByName } from "@/features/recommendations/utils/scryfallRecs";
import {
  getPartnerInfo,
  isValidPartner,
} from "@/features/deckBuilder/utils/partnerUtils";

// Icons
import { AlertTriangle, FileUp, Info, SearchCheck } from "lucide-react";

interface ImportDeckModalProps {
  onClose: () => void;
  onImported: (deck: Deck) => void;
  /** The app's own JSON exports keep their old path (with its conflict
   * check), so they're handed back instead of parsed here. */
  onJsonFile: (file: File) => void;
}

interface Preview {
  parsed: ParsedDecklist;
  found: Map<string, ScryfallCard>;
  notFound: string[];
}

const PLACEHOLDER = `Paste a decklist exported from Moxfield, Archidekt, MTG Arena, MTGO, TappedOut, Deckstats or MTGGoldfish, e.g.

Commander
1 Atraxa, Praetors' Voice

Deck
1 Sol Ring (C21) 263
1 Arcane Signet
35 Forest`;

export default function ImportDeckModal({
  onClose,
  onImported,
  onJsonFile,
}: ImportDeckModalProps) {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | undefined>();
  const [name, setName] = useState("");
  const [format, setFormat] = useState<DeckFormat | "">("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [commanderName, setCommanderName] = useState<string | null>(null);
  const [partnerName, setPartnerName] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const busy = resolving || saving;

  const handleClose = () => {
    if (saving) return;
    onClose();
  };

  const editText = (next: string, file?: string) => {
    setText(next);
    setFileName(file);
    setPreview(null);
    setError(null);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (/\.json$/i.test(file.name)) {
      onJsonFile(file);
      return;
    }
    try {
      editText(await file.text(), file.name);
      if (!name.trim()) setName(file.name.replace(/\.[^.]+$/, "").replace(/_/g, " "));
    } catch {
      setError("Failed to read file.");
    }
  };

  const handlePreview = async () => {
    const parsed = parseDecklist(text, fileName);
    if (!parsed.lines.length) {
      setError(parsed.warnings[0] ?? "No cards found in the list.");
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setResolving(true);
    setError(null);
    try {
      const { found, notFound } = await resolveCardsByName(
        parsed.lines.map((l) => ({ name: l.name, set: l.set })),
        controller.signal,
      );
      const nextFormat = format || guessFormat(parsed) || "";
      setFormat(nextFormat);
      if (!name.trim() && parsed.name) setName(parsed.name);
      const [commander, partner] = guessCommanders(parsed, found);
      setCommanderName(commander ?? null);
      setPartnerName(partner ?? null);
      setPreview({ parsed, found, notFound });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setError(
        err instanceof Error
          ? `Couldn't look up cards on Scryfall: ${err.message}`
          : "Couldn't look up cards on Scryfall.",
      );
    } finally {
      if (abortRef.current === controller) setResolving(false);
    }
  };

  /** Resolved cards in the list that can lead a Commander deck. */
  const commanderOptions = useMemo(() => {
    if (!preview) return [];
    const byName = new Map<string, ScryfallCard>();
    for (const line of preview.parsed.lines) {
      const card = cardForLine(line, preview.found);
      if (card && canBeCommander(card)) byName.set(card.name, card);
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [preview]);

  const commanderCard = commanderOptions.find((c) => c.name === commanderName);
  const partnerOptions = useMemo(() => {
    if (!commanderCard || getPartnerInfo(commanderCard).type === "none") return [];
    return commanderOptions.filter(
      (c) =>
        c.name !== commanderCard.name && isValidPartner(commanderCard, c).valid,
    );
  }, [commanderCard, commanderOptions]);
  const effectivePartner = partnerOptions.some((c) => c.name === partnerName)
    ? partnerName
    : null;

  const result = useMemo(() => {
    if (!preview || !format) return null;
    return buildDeckFromParsed({
      parsed: preview.parsed,
      found: preview.found,
      name,
      format,
      commanderName,
      partnerName: effectivePartner,
    });
  }, [preview, format, name, commanderName, effectivePartner]);

  const mainCount = result
    ? result.deck.entries.reduce((n, e) => n + e.quantity, 0) +
      (result.deck.commander ? 1 : 0) +
      (result.deck.partner ? 1 : 0)
    : 0;
  const sideCount = result
    ? (result.deck.sideboard ?? []).reduce((n, e) => n + e.quantity, 0)
    : 0;

  const canImport =
    !!result && !result.errors.length && !!name.trim() && !busy;

  const handleImport = async () => {
    if (!result || !canImport) return;
    setSaving(true);
    setError(null);
    try {
      const deck = { ...result.deck, name: name.trim() };
      await deckStore.save(deck);
      onImported(deck);
    } catch {
      setError("Failed to save imported deck.");
      setSaving(false);
    }
  };

  return (
    <dialog className="modal" open>
      <div className="modal-box w-11/12 max-w-2xl">
        <h3 className="text-lg font-semibold text-base-content">Import Deck</h3>
        <p className="text-sm md:text-base text-base-content/60 mt-1">
          Paste a decklist, or choose a .txt, .dek (MTGO), .csv or JSON file.
        </p>

        <div className="mt-5 space-y-4">
          <div>
            <div className="flex items-end justify-between gap-2 mb-1">
              <label
                htmlFor="import-decklist"
                className="label-text text-sm md:text-base"
              >
                Decklist
                {fileName && (
                  <span className="text-base-content/60"> · {fileName}</span>
                )}
              </label>
              <button
                type="button"
                className="btn btn-sm btn-neutral shrink-0"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
              >
                <FileUp size={16} />
                Choose file
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".txt,.dek,.csv,.json,text/plain,text/csv,application/json"
                className="hidden"
                onChange={handleFile}
              />
            </div>
            <textarea
              id="import-decklist"
              className="textarea textarea-bordered w-full h-48 md:h-56 font-mono text-xs md:text-sm"
              placeholder={PLACEHOLDER}
              value={text}
              onChange={(e) => editText(e.target.value)}
              disabled={busy}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="import-name"
                className="label-text text-sm md:text-base block mb-1"
              >
                Deck name
              </label>
              <input
                id="import-name"
                type="text"
                className="input input-bordered w-full"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name your deck"
              />
            </div>
            <div>
              <label
                htmlFor="import-format"
                className="label-text text-sm md:text-base block mb-1"
              >
                Format
              </label>
              <select
                id="import-format"
                className="select select-bordered w-full"
                value={format}
                onChange={(e) => setFormat(e.target.value as DeckFormat)}
              >
                <option value="" disabled>
                  Choose a format
                </option>
                {FORMAT_ORDER.map((f) => (
                  <option key={f} value={f}>
                    {FORMATS[f].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {preview && format === "commander" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="import-commander"
                  className="label-text text-sm md:text-base block mb-1"
                >
                  Commander
                </label>
                <select
                  id="import-commander"
                  className="select select-bordered w-full"
                  value={commanderName ?? ""}
                  onChange={(e) => setCommanderName(e.target.value || null)}
                >
                  <option value="">None (choose later)</option>
                  {commanderOptions.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {partnerOptions.length > 0 && (
                <div>
                  <label
                    htmlFor="import-partner"
                    className="label-text text-sm md:text-base block mb-1"
                  >
                    Partner
                  </label>
                  <select
                    id="import-partner"
                    className="select select-bordered w-full"
                    value={effectivePartner ?? ""}
                    onChange={(e) => setPartnerName(e.target.value || null)}
                  >
                    <option value="">None</option>
                    {partnerOptions.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {preview && (
            <div className="space-y-2" aria-live="polite">
              {result ? (
                <p className="text-sm md:text-base text-base-content">
                  <span className="font-semibold">{mainCount}</span> main deck
                  {result.deck.commander ? " (including commander)" : ""}
                  {sideCount > 0 && (
                    <>
                      {" · "}
                      <span className="font-semibold">{sideCount}</span>{" "}
                      sideboard
                    </>
                  )}
                </p>
              ) : (
                <p className="text-sm md:text-base text-base-content/70">
                  Choose a format to see the deck.
                </p>
              )}

              {preview.notFound.length > 0 && (
                <div role="alert" className="alert alert-warning items-start py-2">
                  <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                  <div className="text-sm md:text-base">
                    <p className="font-semibold">
                      {preview.notFound.length} card
                      {preview.notFound.length === 1 ? "" : "s"} not found and
                      will be skipped. Fix the spelling above and preview again
                      to include {preview.notFound.length === 1 ? "it" : "them"}.
                    </p>
                    <p className="text-xs md:text-sm mt-1 break-words">
                      {preview.notFound.join(", ")}
                    </p>
                  </div>
                </div>
              )}

              {result?.errors.map((msg) => (
                <div key={msg} role="alert" className="alert alert-error py-2">
                  <AlertTriangle size={18} className="shrink-0" />
                  <span className="text-sm md:text-base">{msg}</span>
                </div>
              ))}

              {[...preview.parsed.warnings, ...(result?.notices ?? [])].map(
                (msg) => (
                  <div key={msg} className="alert py-2 items-start">
                    <Info size={18} className="shrink-0 mt-0.5" />
                    <span className="text-xs md:text-sm break-words">{msg}</span>
                  </div>
                ),
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm md:text-base text-error">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-3 mt-6">
          <button
            type="button"
            className="btn btn-md flex-1 min-w-[100px]"
            onClick={handleClose}
            disabled={saving}
          >
            Cancel
          </button>
          {!preview ? (
            <button
              type="button"
              className="btn btn-md btn-primary flex-1 min-w-[100px]"
              onClick={handlePreview}
              disabled={!text.trim() || busy}
            >
              {resolving ? (
                <span className="loading loading-spinner loading-sm" />
              ) : (
                <>
                  <SearchCheck size={16} /> Preview
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-md btn-primary flex-1 min-w-[100px]"
              onClick={handleImport}
              disabled={!canImport}
            >
              {saving ? (
                <span className="loading loading-spinner loading-sm" />
              ) : (
                "Import"
              )}
            </button>
          )}
        </div>
      </div>
      <div className="modal-backdrop" onClick={handleClose} />
    </dialog>
  );
}
