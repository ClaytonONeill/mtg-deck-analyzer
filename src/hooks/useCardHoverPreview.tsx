// Modules
import { useCallback, useEffect, useState, type FocusEvent, type MouseEvent } from "react";

// Components
import CardImageTooltip from "@/components/CardImageTooltip/CardImageTooltip";

// Types
import type { ScryfallCard } from "@/types";

// Mouse hover only with a real pointer. Touch browsers emulate mouseenter on
// tap, and iOS Safari swallows the click when that changes the page, so taps
// on a row's buttons or a search result would need two taps. Touch screens get
// the preview from focus instead. No width limit: the tooltip fits any viewport.
const HOVER_MEDIA = "(hover: hover)";

type Hovered = { card: ScryfallCard; rect: DOMRect } | null;

/**
 * Card-image-on-hover for any list of cards.
 *
 *   const { previewProps, preview } = useCardHoverPreview();
 *   <li {...previewProps(card)}>…</li>
 *   {preview}
 *
 * Also responds to focus, which is how a tap shows it on touch screens (rows
 * are focusable), and hides on scroll (the preview is placed from the row's
 * rect at hover time, so it would drift once the list moves).
 */
export function useCardHoverPreview() {
  const [hovered, setHovered] = useState<Hovered>(null);

  const show = useCallback(
    (card: ScryfallCard, e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
      setHovered({ card, rect: e.currentTarget.getBoundingClientRect() });
    },
    [],
  );
  const hide = useCallback(() => setHovered(null), []);

  useEffect(() => {
    if (!hovered) return;
    window.addEventListener("scroll", hide, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", hide, { capture: true });
  }, [hovered, hide]);

  const previewProps = useCallback(
    (card: ScryfallCard) => ({
      onMouseEnter: (e: MouseEvent<HTMLElement>) => {
        if (window.matchMedia(HOVER_MEDIA).matches) show(card, e);
      },
      onMouseLeave: hide,
      onFocus: (e: FocusEvent<HTMLElement>) => show(card, e),
      onBlur: hide,
    }),
    [show, hide],
  );

  return {
    previewProps,
    hidePreview: hide,
    preview: <CardImageTooltip card={hovered?.card ?? null} anchorRect={hovered?.rect ?? null} />,
  };
}
