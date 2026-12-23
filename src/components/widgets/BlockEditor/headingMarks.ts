import { RangeSetBuilder, type Extension } from '@codemirror/state';
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from '@codemirror/view';

/** The class on a line that reads as a heading. */
export const HEADING_CLASS = 'cm-blockHeading';

const SHORT_HEADING_MAX = 60;

/**
 * A markdown heading (`# Title`), or a short line ending in " -" or ":" (how
 * people head sections in a plain-text prompt: "Your thought process -").
 */
export function isHeadingLine(text: string): boolean {
  const line = text.trim();
  if (!line) return false;
  if (/^#{1,6}\s+\S/.test(line)) return true;
  return line.length <= SHORT_HEADING_MAX && /\S(\s+-|:)$/.test(line);
}

/** Marks heading lines in the rendered viewport; the text itself is untouched. */
export function headingMarks(): Extension {
  const mark = Decoration.line({ class: HEADING_CLASS });
  const build = (view: EditorView): DecorationSet => {
    const builder = new RangeSetBuilder<Decoration>();
    const { doc } = view.state;
    let next = 0;
    for (const { from, to } of view.visibleRanges) {
      let pos = Math.max(from, next);
      while (pos <= to) {
        const line = doc.lineAt(pos);
        if (isHeadingLine(line.text)) builder.add(line.from, line.from, mark);
        next = line.to + 1;
        if (next > doc.length) return builder.finish();
        pos = next;
      }
    }
    return builder.finish();
  };
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = build(view);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = build(update.view);
        }
      }
    },
    { decorations: plugin => plugin.decorations }
  );
}
