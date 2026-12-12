// Modules
import { useState } from "react";

// Store
import { importDeckFromFile, deckStore } from "@/store/deckStore";

// Components
import ImportDeckModal from "./ImportDeckModal";

// Types
import type { Deck } from "@/types";

// Icons
import { Import } from "lucide-react";

type ConflictChoice = "keep" | "overwrite";

interface ImportDeckButtonProps {
  onImported: (deck: Deck) => void;
}

export default function ImportDeckButton({
  onImported,
}: ImportDeckButtonProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflictDeck, setConflictDeck] = useState<Deck | null>(null);
  const [incomingDeck, setIncomingDeck] = useState<Deck | null>(null);
  const [importing, setImporting] = useState(false);

  /** The app's own JSON export: restored as-is, with a conflict check on
   * its deck id. */
  const handleJsonFile = async (file: File) => {
    setModalOpen(false);
    setError(null);
    setImporting(true);

    try {
      const deck = await importDeckFromFile(file);
      const exists = (await deckStore.getById(deck.id)) ?? null;

      if (exists) {
        setImporting(false);
        setConflictDeck(exists);
        setIncomingDeck(deck);
      } else {
        await deckStore.save(deck);
        onImported(deck);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
      setImporting(false);
    }
  };

  const resolveConflict = async (choice: ConflictChoice) => {
    if (!incomingDeck) return;
    setImporting(true);

    try {
      if (choice === "overwrite") {
        await deckStore.save(incomingDeck);
        onImported(incomingDeck);
      } else {
        const deck = {
          ...incomingDeck,
          id: crypto.randomUUID(),
          name: `${incomingDeck.name} (imported)`,
        };
        await deckStore.save(deck);
        onImported(deck);
      }
    } catch {
      setError("Failed to save imported deck.");
      setImporting(false);
    } finally {
      setConflictDeck(null);
      setIncomingDeck(null);
    }
  };

  return (
    <>
      <button
        onClick={() => {
          setError(null);
          setModalOpen(true);
        }}
        disabled={importing}
        className="btn btn-sm bg-base-300 px-4 py-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {importing ? (
          <>
            <span className="loading loading-spinner loading-xs" />
            Importing...
          </>
        ) : (
          <>
            <Import size={16} />
            Import Deck
          </>
        )}
      </button>

      {error && (
        <p role="alert" className="text-xs md:text-sm text-error mt-1">
          {error}
        </p>
      )}

      {modalOpen && (
        <ImportDeckModal
          onClose={() => setModalOpen(false)}
          onImported={(deck) => {
            setModalOpen(false);
            onImported(deck);
          }}
          onJsonFile={(file) => void handleJsonFile(file)}
        />
      )}

      {/* Conflict modal (JSON files only) */}
      {conflictDeck && incomingDeck && (
        <dialog className="modal" open>
          <div className="modal-box max-w-md">
            <h2 className="text-lg font-bold text-base-content mb-2">
              Deck Already Exists
            </h2>
            <p className="text-sm md:text-base text-base-content/70 mb-6">
              A deck named{" "}
              <span className="font-semibold text-base-content">
                "{conflictDeck.name}"
              </span>{" "}
              already exists in your library. What would you like to do?
            </p>

            <div className="flex flex-col gap-3">
              <button
                onClick={() => resolveConflict("overwrite")}
                disabled={importing}
                className="btn btn-primary w-full"
              >
                {importing ? (
                  <>
                    <span className="loading loading-spinner loading-sm" />
                    Saving...
                  </>
                ) : (
                  "Overwrite existing deck"
                )}
              </button>
              <button
                onClick={() => resolveConflict("keep")}
                disabled={importing}
                className="btn btn-neutral w-full"
              >
                Keep both{" "}
                <span className="font-normal opacity-70">
                  (imported copy renamed)
                </span>
              </button>
              <button
                onClick={() => {
                  setConflictDeck(null);
                  setIncomingDeck(null);
                }}
                disabled={importing}
                className="btn btn-ghost w-full"
              >
                Cancel
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
