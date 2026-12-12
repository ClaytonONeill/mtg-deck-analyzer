// Modules
import { createPortal } from "react-dom";

// Components
import CardPrice from "@/components/CardPrice/CardPrice";

// Types
import type { ScryfallCard } from "@/types";

// Utils
import { getCardImageUris, isFlippableCard } from "@/utils/cardImage";

interface CardImageTooltipProps {
  card: ScryfallCard | null;
  anchorRect: DOMRect | null;
}

// Card images are 488x680 (~0.718).
const ASPECT = 0.718;
// Rendered width of one face, in px: full size when there's room, never
// smaller than MIN_FACE_WIDTH beside the row.
const FACE_WIDTH = 240;
const MIN_FACE_WIDTH = 160;
const GAP = 12;
const EDGE = 8;

type Placement = { top: number; left: number; faceWidth: number };

/** Where the preview goes, and at what face width, for `faces` faces. */
function place(anchor: DOMRect, faces: number, vw: number, vh: number): Placement {
  const span = (w: number) => w * faces + GAP * (faces - 1);
  // Largest face width that fits `room` px of width and the viewport height.
  const fit = (room: number) =>
    Math.min(FACE_WIDTH, (room - GAP * (faces - 1)) / faces, (vh - 2 * EDGE) * ASPECT);
  const clampTop = (top: number, h: number) =>
    Math.min(Math.max(EDGE, top), vh - h - EDGE);

  // Beside the row: right first, then left (e.g. the deck builder's sidebar).
  const roomRight = vw - anchor.right - GAP - EDGE;
  const roomLeft = anchor.left - GAP - EDGE;
  for (const [room, right] of [[roomRight, true], [roomLeft, false]] as const) {
    const w = fit(room);
    if (w < MIN_FACE_WIDTH) continue;
    const h = w / ASPECT;
    return {
      faceWidth: w,
      left: right ? anchor.right + GAP : anchor.left - GAP - span(w),
      top: clampTop(anchor.top + anchor.height / 2 - h / 2, h),
    };
  }

  // No room beside it (narrow viewports, full-width rows): centred above or
  // below the row, whichever has more space, shrunk to fit that space if it
  // can stay legible, otherwise over the row.
  const roomBelow = vh - anchor.bottom - GAP - EDGE;
  const roomAbove = anchor.top - GAP - EDGE;
  const below = roomBelow >= roomAbove;
  const byWidth = fit(vw - 2 * EDGE);
  const byHeight = Math.max(roomBelow, roomAbove) * ASPECT;
  const w = byHeight >= MIN_FACE_WIDTH ? Math.min(byWidth, byHeight) : byWidth;
  const h = w / ASPECT;
  return {
    faceWidth: w,
    left: (vw - span(w)) / 2,
    top: clampTop(below ? anchor.bottom + GAP : anchor.top - GAP - h, h),
  };
}

/**
 * Floating card image shown beside a hovered (or tapped) list row, with
 * `position: fixed` from the anchor's viewport rect. It goes to the anchor's
 * right, else its left, shrinking down to MIN_FACE_WIDTH to fit; when neither
 * side has room (narrow viewports) it's centred above or below the row. It
 * never leaves the viewport. Double-faced cards show both faces side by side.
 *
 * Prefer `useCardHoverPreview`, which owns the hover state and handlers.
 */
export default function CardImageTooltip({
  card,
  anchorRect,
}: CardImageTooltipProps) {
  if (!card || !anchorRect) return null;

  const front = getCardImageUris(card, 0)?.normal;
  if (!front) return null;
  const back = isFlippableCard(card) ? getCardImageUris(card, 1)?.normal : undefined;

  // clientWidth excludes a vertical scrollbar, unlike innerWidth.
  const { top, left, faceWidth } = place(
    anchorRect,
    back ? 2 : 1,
    document.documentElement.clientWidth,
    window.innerHeight,
  );

  return createPortal(
    // Always-on-top tier (docs/design-tokens.md §3): a hover preview must
    // never be occluded, including by an open search dropdown.
    <div
      className="fixed z-[1000] pointer-events-none flex animate-card-preview"
      style={{ top, left, gap: GAP }}
      aria-hidden
    >
      {[front, back].filter(Boolean).map((src, i) => (
        <div key={i} className="relative" style={{ width: faceWidth }}>
          <img
            src={src}
            alt=""
            width={Math.round(faceWidth)}
            height={Math.round(faceWidth / ASPECT)}
            className="w-full rounded-[4.75%/3.5%] shadow-2xl ring-1 ring-black/40 bg-base-300"
          />
          {i === 0 && (
            <div className="absolute bottom-2 left-2 rounded-md bg-black/75 backdrop-blur-sm px-2 py-0.5">
              <CardPrice card={card} className="text-white" />
            </div>
          )}
        </div>
      ))}
    </div>,
    document.body,
  );
}
