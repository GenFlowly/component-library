/** Space kept between a menu and the window's edges. */
export const MENU_EDGE_MARGIN = 8;
/** Space between a menu and what it opens from. */
export const MENU_ANCHOR_GAP = 4;

/** What a menu opens from: a button's box, or a caret's rectangle. */
export interface MenuAnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface Size {
  width: number;
  height: number;
}

export interface MenuPlacement {
  top: number;
  left: number;
  /** Set when the menu fits on neither side and must scroll to fit. */
  maxHeight?: number;
}

/**
 * Where a dropdown menu goes: under its anchor, or above it when there is no
 * room below and there is room above, aligned to the anchor's left edge
 * ('start') or right edge ('end'), and kept inside the window. With `shrink`,
 * a menu too tall for either side goes on the roomier one with a maxHeight.
 */
export function placeMenu(
  anchor: MenuAnchorRect,
  menu: Size,
  viewport: Size,
  align: 'start' | 'end' = 'end',
  { shrink = false }: { shrink?: boolean } = {}
): MenuPlacement {
  const preferred = align === 'end' ? anchor.right - menu.width : anchor.left;
  const left = Math.max(
    MENU_EDGE_MARGIN,
    Math.min(preferred, viewport.width - menu.width - MENU_EDGE_MARGIN)
  );
  const below = anchor.bottom + MENU_ANCHOR_GAP;
  const above = anchor.top - MENU_ANCHOR_GAP - menu.height;
  const fitsBelow = below + menu.height <= viewport.height - MENU_EDGE_MARGIN;
  if (fitsBelow) return { top: below, left };
  if (above >= MENU_EDGE_MARGIN) return { top: above, left };
  if (!shrink) return { top: below, left };
  const roomBelow = viewport.height - MENU_EDGE_MARGIN - below;
  const roomAbove = anchor.top - MENU_ANCHOR_GAP - MENU_EDGE_MARGIN;
  return roomBelow >= roomAbove
    ? { top: below, left, maxHeight: Math.max(0, roomBelow) }
    : { top: MENU_EDGE_MARGIN, left, maxHeight: roomAbove };
}
