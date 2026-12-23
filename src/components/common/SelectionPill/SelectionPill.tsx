import React from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icon/Icon';
import styles from './SelectionPill.module.scss';

/** Vertical gap between the selection's bounding box and the pill. */
const BUTTON_GAP = 8;
// Selections hugging the scope's top edge get the pill below the selection
// instead — above it would be clipped by the card
const FLIP_THRESHOLD = 40;

/** A selection the host tracks itself (see `SelectionPillProps.selection`). */
export interface SelectionPillSelection<R> {
  /** The selected text handed to `onPick`; blank text shows no pill. */
  text: string;
  /** Whatever identifies the selection to the host, handed back to `onPick`. */
  range: R;
  /** The selection's box in viewport coordinates; null docks the pill. */
  rect: DOMRect | null;
}

export interface SelectionPillProps<R = Range> {
  /**
   * The positioned element the pill anchors in (absolute, relative to it, so
   * it rides along when the page scrolls). Without `selection`, it is also
   * where a document selection must live to show the pill.
   */
  scopeRef: React.RefObject<HTMLElement | null>;
  label: string;
  /** Icon source drawn before the label. */
  icon?: string;
  /** Activated: the selected text and its range; the pill then hides. */
  onPick: (selectedText: string, range: R) => void;
  /**
   * The selection to show the pill for, when the host keeps its own. Leave it
   * undefined to follow the document's selection inside `scopeRef` (rendered
   * text). Pass it (null for none) for a CodeMirror editor: CodeMirror's
   * selection is not always the DOM's (a selection past the rendered viewport
   * has no DOM range, and the DOM catches up after the editor does), so feed
   * it from `TextEditor`/`BlockEditor` `onSelectionChange`:
   * `{ text, range: {from, to}, rect }`. The document is then never read.
   */
  selection?: SelectionPillSelection<R> | null;
  'data-testid'?: string;
}

type Placement<R> =
  | {
      mode: 'anchored';
      top: number;
      left: number;
      below: boolean;
      text: string;
      range: R;
    }
  | { mode: 'docked'; text: string; range: R };

// Touch selections come with the OS's own Copy/Look Up callout, which is
// drawn over the page wherever the selection sits — an anchored pill can't
// avoid it, so touch devices get a pill docked at the viewport bottom instead.
const isCoarsePointer = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches;

function placementFor<R>(
  scope: HTMLElement,
  text: string,
  range: R,
  rect: { top: number; bottom: number; left: number; width: number } | null
): Placement<R> {
  if (!rect || isCoarsePointer()) return { mode: 'docked', text, range };
  const scopeRect = scope.getBoundingClientRect();
  const below = rect.top - scopeRect.top < FLIP_THRESHOLD;
  return {
    mode: 'anchored',
    top: below
      ? rect.bottom - scopeRect.top + BUTTON_GAP
      : rect.top - scopeRect.top - BUTTON_GAP,
    left: Math.min(
      Math.max(rect.left - scopeRect.left + rect.width / 2, 0),
      scopeRect.width
    ),
    below,
    text,
    range,
  };
}

/**
 * Floating pill that follows a text selection: "Ask" on a chat response,
 * "Make this a part" on the instruction sheet. Desktop mouse/keyboard
 * selection and mobile-web long-press both arrive through the document's
 * selectionchange event, so one listener covers every input (or the host
 * feeds `selection`). On fine-pointer devices the pill anchors to the
 * selection; on coarse-pointer devices it docks at the bottom of the viewport
 * (portaled past paint containment, which would otherwise clip a
 * fixed-position descendant). Activating it hands the selected text to the
 * host and clears a document selection.
 */
export default function SelectionPill<R = Range>({
  scopeRef,
  label,
  icon,
  onPick,
  selection,
  'data-testid': testId = 'selection-pill',
}: SelectionPillProps<R>) {
  const controlled = selection !== undefined;
  const [placement, setPlacement] = React.useState<Placement<R> | null>(null);
  const pickedRef = React.useRef<SelectionPillSelection<R> | null>(null);

  React.useEffect(() => {
    if (controlled) return undefined;
    const handleSelectionChange = () => {
      const scope = scopeRef.current;
      const domSelection = document.getSelection();
      if (
        !scope ||
        !domSelection ||
        domSelection.rangeCount === 0 ||
        domSelection.isCollapsed
      ) {
        setPlacement(null);
        return;
      }
      const range = domSelection.getRangeAt(0);
      if (!scope.contains(range.commonAncestorContainer)) {
        setPlacement(null);
        return;
      }
      // Selection.toString() is unreliable in jsdom; the Range's is not
      const text = domSelection.toString() || range.toString();
      if (!text.trim()) {
        setPlacement(null);
        return;
      }
      // jsdom has no range layout: the zero rect keeps the pill working there
      const rect =
        typeof range.getBoundingClientRect === 'function'
          ? range.getBoundingClientRect()
          : { top: 0, bottom: 0, left: 0, width: 0 };
      setPlacement(
        placementFor(scope, text, range.cloneRange() as unknown as R, rect)
      );
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () =>
      document.removeEventListener('selectionchange', handleSelectionChange);
  }, [scopeRef, controlled]);

  // A passive effect: the scope's ref is attached after this component's
  // layout effects run on mount
  React.useEffect(() => {
    if (!controlled) return;
    const scope = scopeRef.current;
    if (
      !scope ||
      !selection ||
      !selection.text.trim() ||
      selection === pickedRef.current
    ) {
      setPlacement(null);
      return;
    }
    setPlacement(
      placementFor(scope, selection.text, selection.range, selection.rect)
    );
  }, [controlled, selection, scopeRef]);

  if (!placement) return null;

  const activate = () => {
    onPick(placement.text, placement.range);
    if (controlled) {
      pickedRef.current = selection ?? null;
    } else {
      document.getSelection()?.removeAllRanges();
    }
    setPlacement(null);
  };

  const button = (
    <button
      type="button"
      className={
        placement.mode === 'docked'
          ? `${styles.pill} ${styles.docked}`
          : `${styles.pill} ${placement.below ? styles.below : ''}`
      }
      style={
        placement.mode === 'anchored'
          ? { top: placement.top, left: placement.left }
          : undefined
      }
      // Keep the selection: a press on the pill must not collapse it (or blur
      // the editor) before the activation lands. On touch, preventDefault also
      // suppresses the synthetic click, so activate() runs once per tap.
      onMouseDown={e => e.preventDefault()}
      onTouchEnd={e => {
        e.preventDefault();
        activate();
      }}
      onClick={activate}
      data-testid={testId}
    >
      {icon && <Icon src={icon} size={15} />}
      {label}
    </button>
  );

  // The docked pill is viewport-fixed; portal it out of the card so ancestor
  // containment/transforms can't re-anchor or clip it
  return placement.mode === 'docked'
    ? createPortal(button, document.body)
    : button;
}
