import type { EditorView } from '@codemirror/view';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A DOMRect, or its plain-object twin where the environment has none (jsdom). */
export function toDOMRect({ left, top, right, bottom }: Box): DOMRect {
  const width = right - left;
  const height = bottom - top;
  if (typeof DOMRect === 'function') {
    return new DOMRect(left, top, width, height);
  }
  return {
    x: left,
    y: top,
    left,
    top,
    right,
    bottom,
    width,
    height,
    toJSON() {
      return { x: left, y: top, left, top, right, bottom, width, height };
    },
  } as DOMRect;
}

/** The caret's box at `pos` in viewport coordinates, or null when it isn't drawn. */
export function caretRect(view: EditorView, pos: number): DOMRect | null {
  const coords = view.coordsAtPos(pos);
  return coords ? toDOMRect(coords) : null;
}

/**
 * The box around a range in viewport coordinates: the two ends' line boxes,
 * stretched to the content's width when the range spans lines (the shape a
 * DOM Range's bounding rect has). Null when neither end is drawn (both
 * outside the rendered viewport).
 */
export function rangeRect(
  view: EditorView,
  from: number,
  to: number
): DOMRect | null {
  const start = view.coordsAtPos(from, 1);
  const end = view.coordsAtPos(to, -1);
  if (!start && !end) return null;
  const a = start ?? end!;
  const b = end ?? start!;
  const top = Math.min(a.top, b.top);
  const bottom = Math.max(a.bottom, b.bottom);
  const sameLine = start && end && Math.abs(a.top - b.top) < 1;
  if (sameLine) {
    return toDOMRect({
      left: Math.min(a.left, b.left),
      right: Math.max(a.right, b.right),
      top,
      bottom,
    });
  }
  const content = view.contentDOM.getBoundingClientRect();
  return toDOMRect({ left: content.left, right: content.right, top, bottom });
}
