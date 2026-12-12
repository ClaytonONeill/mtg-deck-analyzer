# Import and export a deck

Move a deck out of the app as a file, bring a previously exported JSON deck back in, or import a decklist from another deckbuilding site.

## Goal

Use this guide to back up a deck, share it, paste its list into another deckbuilding site, restore a deck from a JSON file, or bring in a deck you built on Moxfield, Archidekt, MTG Arena, MTGO, TappedOut, Deckstats or MTGGoldfish. It assumes you already have a deck in the app. If you don't, start with [Build your first Commander deck](../tutorials/build-your-first-deck.md).

## Export a deck

1. From the home page, open the deck.
2. In the version dropdown next to the **Export** button, choose the build to export: the main build or a saved version. Whatever is selected is exported, with that version's swaps applied. A version's export uses the deck name with the version name in parentheses after it, for example `Atraxa (Budget)`.
3. Select **Export**. The **Export Deck** dialog opens and shows the build it will export under **Exporting**.
4. Under **Format**, choose one:
   - **JSON**: the full deck record. The only format that keeps everything (versions, Objectives, strategy), so use it for backups and moving decks between accounts.
   - **Excel (.xlsx)**: one row per card, with quantity, name, category, type line, mana cost, mana value, and color identity. Use it for spreadsheets and printing.
   - **Text List**: `quantity card name` lines, with commanders under a `Commander` header, the main deck under `Deck`, and any sideboard under `Sideboard`. Use it to paste the list into other deckbuilding sites.
5. Optional: edit **File name**. It defaults to the deck name with spaces replaced by underscores, and the extension follows the format you pick.
6. Optional: under **Save to**, select **Browse** to pick a folder. The **Browse** button appears only in browsers that support choosing a folder. Otherwise the file goes to your default downloads folder.
7. Select **Export**.

If you chose **Text List** and only need the list on your clipboard, select **Copy** instead of **Export**. The button changes to **Copied!** when the copy succeeds.

The dialog closes when the file is saved. If saving fails, the dialog stays open and shows "Failed to export deck. Please try again."

For what each file contains, see [Deck file formats](../reference/deck-file-formats.md).

## Import a deck

**Import Deck** reads a decklist pasted from another site, a `.txt`, `.dek` (MTGO) or `.csv` file, or a JSON file exported from this app. The accepted syntax for each source is listed in [Deck file formats](../reference/deck-file-formats.md#importing-from-other-sites).

1. On the other site, export or copy the deck as text. Most sites call this **Export → Text**, **Copy to clipboard**, or **Export for MTG Arena/MTGO**. A CSV or MTGO `.dek` download also works.
2. In this app, select **+ New Deck** in the header. The deck builder opens for a new deck.
3. In the bar at the top of the builder, select **Import Deck**. The button appears only for a new deck, not when you edit an existing one. The **Import Deck** dialog opens.
4. Paste the list into **Decklist**, or select **Choose file**. Choosing a `.json` file closes the dialog and restores the deck directly (see [Restore a JSON export](#restore-a-json-export)).
5. Select **Preview**. The app looks up each card on Scryfall, which takes a second or two for a 100-card deck.
6. Check the preview:
   - **Deck name**: filled from the list (MTG Arena and Deckstats include it) or the file name, if it was empty. Edit it if needed. A name is required.
   - **Format**: guessed as Commander when the list marks a commander or has about 100 cards. Otherwise choose one.
   - **Commander** and **Partner** (Commander only): preselected from the list's commander marker. If the list has none, the app guesses from a separate 1–2 card section or sideboard. You can pick any legendary creature in the list, or **None (choose later)**. **Partner** appears only when the chosen commander has Partner.
   - The card counts for the main deck and sideboard.
   - Cards that weren't found are listed in a warning and will be skipped. Fix their spelling in **Decklist**; editing the list clears the preview, so select **Preview** again.
7. Select **Import**. The deck is saved to your library and its deck page opens.

In a Commander import, sideboard cards are left out (other than a commander guessed from it), because Commander decks don't use a sideboard. The preview says how many. Maybeboard and token sections are always skipped. Set codes in the list pick the printing shown in the app; when Scryfall doesn't know the set, the card is looked up by name alone.

### Restore a JSON export

1. In the **Import Deck** dialog, select **Choose file** and pick a `.json` file exported from this app. The button shows **Importing...** while the file is read.
2. If the file's deck ID already matches a deck in your library, the **Deck Already Exists** dialog asks what to do:
   - **Overwrite existing deck**: replace your current deck with the file's contents.
   - **Keep both (imported copy renamed)**: save the file as a new deck with a new ID, named `<deck name> (imported)`.
   - **Cancel**: import nothing.

When the import succeeds, the deck is saved to your library and its deck page opens.

## If the import fails

Errors from a pasted list or text file appear inside the dialog:

- **"No cards found in the list."** No line looked like a card. Check that you pasted the decklist itself.
- **"Couldn't look up cards on Scryfall: …"** The lookup failed, usually because you're offline or Scryfall is rate-limiting. Wait a few seconds and select **Preview** again.
- **"Commander decks can only contain one copy of: …"** or **"Too many copies for &lt;format&gt; of: …"** The list breaks the format's copy limit, and **Import** stays disabled. Remove the extra copies, or choose a different format. Other rule problems, such as a banned card or a card outside the commander's colors, don't stop the import: the preview lists them, and the deck builder flags them.
- **"Failed to save imported deck."** The cards were fine, but saving to the database failed. Check your connection and select **Import** again.

Errors from a JSON file appear in red under **Import Deck**:

- **"Could not parse file. Make sure it is a valid deck JSON."** The file is not valid JSON.
- **"Invalid deck file — missing required fields."** The file is JSON but lacks a string `id`, `name`, `createdAt` or `updatedAt`, or an `entries` array.
- **"Invalid deck file — Commander decks can only contain one copy of: …"** or **"Invalid deck file — too many copies for &lt;format&gt; of: …"** The file breaks its format's copy limit. A file exported before formats existed imports as a Commander deck.
- **"Failed to save imported deck."** Saving failed after you chose an option in the **Deck Already Exists** dialog.

For other causes and fixes, see [Troubleshooting](../troubleshooting.md).

## Next steps

- [Deck file formats](../reference/deck-file-formats.md): the exact contents of the JSON, Excel, and Text List files, and the syntax accepted from other sites.
- [Manage deck versions](manage-deck-versions.md): create the versions you can choose between when you export.
- [Troubleshooting](../troubleshooting.md)
