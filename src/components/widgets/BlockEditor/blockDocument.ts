/**
 * The instruction sheet's content (the I-8 contract's blocks) and the one
 * CodeMirror document that holds it. A box (a part or a new part) is one line
 * of its own holding SENTINEL plus a key; text blocks are the text between
 * those lines, without the line breaks that separate them from a box.
 */

export interface TextBlock {
  type: 'text';
  text: string;
}

/** A placed part: `version` pins it, null follows the latest version. */
export interface PartBlock {
  type: 'part';
  partId: string;
  version: number | null;
}

/** A part being written in the draft; publishing turns it into a part block. */
export interface NewPartBlock {
  type: 'newpart';
  name: string;
  text: string;
}

export type BoxBlock = PartBlock | NewPartBlock;
export type Block = TextBlock | BoxBlock;

export const isBox = (block: Block): block is BoxBlock => block.type !== 'text';

export const SENTINEL = '';
const DIGIT_BASE = 0xe001;
const DIGIT_COUNT = 0xff;
const isDigit = (code: number) =>
  code >= DIGIT_BASE && code < DIGIT_BASE + DIGIT_COUNT;

/** Every character this editor writes into the document (sentinel, key digits). */
export const PRIVATE_CHARS = /[-]/g;
/** One box line's content: the sentinel and its key. */
export const BOX_TOKEN = /[-]+/g;

/** The key for the n-th box this editor ever made, in private-use digits. */
export function encodeKey(n: number): string {
  let key = '';
  let rest = n;
  do {
    key = String.fromCharCode(DIGIT_BASE + (rest % DIGIT_COUNT)) + key;
    rest = Math.floor(rest / DIGIT_COUNT);
  } while (rest > 0);
  return key;
}

/** A box line's content for `key`. */
export const boxToken = (key: string) => SENTINEL + key;

/** One box as found in the document: its line content spans [from, to). */
export interface BoxSpan {
  key: string;
  from: number;
  to: number;
}

/** The key whose token starts at `pos` in `text`, and where the token ends. */
export function readToken(
  text: string,
  pos: number
): { key: string; end: number } | null {
  if (text.charCodeAt(pos) !== 0xe000) return null;
  let end = pos + 1;
  while (end < text.length && isDigit(text.charCodeAt(end))) end++;
  if (end === pos + 1) return null;
  return { key: text.slice(pos + 1, end), end };
}

/** The boxes in `doc` whose keys `known` holds, in document order. */
export function findBoxes(
  doc: string,
  known: (key: string) => boolean
): BoxSpan[] {
  const boxes: BoxSpan[] = [];
  let pos = doc.indexOf(SENTINEL);
  while (pos >= 0) {
    const token = readToken(doc, pos);
    if (token && known(token.key)) {
      boxes.push({ key: token.key, from: pos, to: token.end });
      pos = doc.indexOf(SENTINEL, token.end);
    } else {
      pos = doc.indexOf(SENTINEL, pos + 1);
    }
  }
  return boxes;
}

const stripPrivate = (text: string) =>
  text.indexOf(SENTINEL) < 0 && !/[-]/.test(text)
    ? text
    : text.replace(PRIVATE_CHARS, '');

/**
 * The blocks `doc` holds. Text between boxes loses the one line break on each
 * side that separates it from a box; empty text is dropped. Text blocks equal
 * to the one at the same place in `previous` keep that object, and boxes are
 * the objects `blockFor` holds for their keys.
 */
export function docToBlocks(
  doc: string,
  boxes: BoxSpan[],
  blockFor: (key: string) => BoxBlock,
  previous: readonly Block[] = []
): Block[] {
  const blocks: Block[] = [];
  const pushText = (from: number, to: number) => {
    if (to <= from) return;
    const text = stripPrivate(doc.slice(from, to));
    if (!text) return;
    const prior = previous[blocks.length];
    blocks.push(
      prior && prior.type === 'text' && prior.text === text
        ? prior
        : { type: 'text', text }
    );
  };
  let cursor = 0;
  for (const box of boxes) {
    const end =
      box.from > 0 && doc[box.from - 1] === '\n' ? box.from - 1 : box.from;
    pushText(cursor, end);
    blocks.push(blockFor(box.key));
    cursor = doc[box.to] === '\n' ? box.to + 1 : box.to;
  }
  pushText(cursor, doc.length);
  return blocks;
}

/**
 * The document for `blocks`, given each box's key. A box gets a line of its
 * own; adjacent text blocks join with a blank line (the way the renderer
 * joins segments); a box at the very end is followed by an empty line, so
 * there is always somewhere to type after it.
 */
export function blocksToDoc(
  blocks: readonly Block[],
  keys: readonly string[]
): string {
  let doc = '';
  let boxIndex = 0;
  let previous: 'none' | 'text' | 'box' = 'none';
  for (const block of blocks) {
    if (block.type === 'text') {
      const text = stripPrivate(block.text);
      if (previous === 'text') doc += '\n\n';
      else if (previous === 'box') doc += '\n';
      doc += text;
      previous = 'text';
    } else {
      if (previous !== 'none') doc += '\n';
      doc += boxToken(keys[boxIndex++]);
      previous = 'box';
    }
  }
  if (previous === 'box') doc += '\n';
  return doc;
}

/** Whether two block lists hold the same blocks (by object, in order). */
export function sameBlocks(a: readonly Block[], b: readonly Block[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Whitespace-separated words that hold more than markdown punctuation. */
export function countWords(text: string): number {
  let count = 0;
  let wordStart = -1;
  const closeWord = (end: number) => {
    if (wordStart < 0) return;
    if (!/^[!-/:-@[-`{-~]+$/.test(text.slice(wordStart, end))) count++;
    wordStart = -1;
  };
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const space =
      code === 32 || code === 10 || code === 9 || code === 13 || code === 160;
    if (space) closeWord(i);
    else if (wordStart < 0) wordStart = i;
  }
  closeWord(text.length);
  return count;
}

/** The smallest single change that turns `from` into `to`. */
export function diffDocs(
  from: string,
  to: string
): { from: number; to: number; insert: string } | null {
  if (from === to) return null;
  const max = Math.min(from.length, to.length);
  let start = 0;
  while (start < max && from.charCodeAt(start) === to.charCodeAt(start))
    start++;
  let endFrom = from.length;
  let endTo = to.length;
  while (
    endFrom > start &&
    endTo > start &&
    from.charCodeAt(endFrom - 1) === to.charCodeAt(endTo - 1)
  ) {
    endFrom--;
    endTo--;
  }
  return { from: start, to: endFrom, insert: to.slice(start, endTo) };
}
