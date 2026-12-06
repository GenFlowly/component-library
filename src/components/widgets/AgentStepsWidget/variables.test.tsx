import {
  groupBySource,
  laterValues,
  parseTemplate,
  partsOf,
  ReadableKey,
  ReadableKeys,
  replaceVariable,
  serializeTemplate,
  variableLabel,
  withRenames,
} from './variables';

const question: ReadableKey = {
  key: 'original_query',
  label: 'Question',
  sourceType: 'BUILTIN',
};
const item: ReadableKey = {
  key: 'item',
  label: 'Item',
  sourceStepId: 'vendors',
  sourceType: 'FOR_EACH',
  fields: ['vendor', 'model'],
};
const claims: ReadableKey = {
  key: 'claims',
  label: 'Claims',
  sourceStepId: 'extract',
  sourceType: 'GENERATION',
  fields: ['claim', 'confidence'],
};

describe('variables', () => {
  test('parse → serialize a template with three placeholders gives the same text', () => {
    const text =
      'Answer {original_query} as {item.model}.\nKnown: {claims}. {{tone}} {?notes}Notes: {notes}{/notes}';
    const parts = parseTemplate(text);
    expect(
      parts
        .filter(p => p.kind === 'variable')
        .map(p => p.kind === 'variable' && p.key)
    ).toEqual(['original_query', 'item.model', 'claims', 'notes']);
    // A request variable and the section markers stay text.
    expect(serializeTemplate(parts)).toBe(text);
    expect(parseTemplate('no placeholders')).toEqual([
      { kind: 'text', text: 'no placeholders' },
    ]);
  });

  test('a tag reads as the value’s name; an item’s part follows it', () => {
    const known = [question, item, claims];
    expect(variableLabel('original_query', known)).toBe('Question');
    expect(variableLabel('item.model', known)).toBe('Item › Model');
    // The part that names the item reads as the item.
    expect(variableLabel('item.vendor', known)).toBe('Item');
    expect(variableLabel('claims', known)).toBe('Claims');
    expect(variableLabel('draft_reply', known)).toBe('Draft reply');
  });

  test('"Use which part": each field, then Everything; Model → Name rewrites the placeholder', () => {
    expect(partsOf('item.model', [item])).toEqual([
      { key: 'item.vendor', label: 'Name' },
      { key: 'item.model', label: 'Model' },
      { key: 'item', label: 'Everything' },
    ]);
    expect(partsOf('original_query', [question])).toEqual([]);
    const text = 'Ask {item.model} about {original_query}, then {item.model}.';
    expect(replaceVariable(text, 2, 'item.vendor')).toBe(
      'Ask {item.model} about {original_query}, then {item.vendor}.'
    );
    expect(replaceVariable(text, 0, null)).toBe(
      'Ask  about {original_query}, then {item.model}.'
    );
  });

  test('values group by the step that writes them, the run first', () => {
    expect(
      groupBySource([question, claims, item]).map(g => [
        g.sourceStepId,
        g.values.map(v => v.key),
      ])
    ).toEqual([
      [null, ['original_query']],
      ['extract', ['claims']],
      ['vendors', ['item']],
    ]);
  });

  test('later values are the ones other steps can read and this one can’t', () => {
    const readableKeys: ReadableKeys = {
      extract: [question],
      align: [question, claims],
      report: [
        question,
        claims,
        {
          key: 'agreement',
          label: 'Agreement',
          sourceStepId: 'align',
          sourceType: 'GENERATION',
        },
      ],
    };
    expect(laterValues('extract', readableKeys).map(v => v.key)).toEqual([
      // Extract writes claims itself: not "later" for it.
      'agreement',
    ]);
    expect(laterValues('align', readableKeys).map(v => v.key)).toEqual([]);
    expect(laterValues('report', readableKeys)).toEqual([]);
  });
});

describe('withRenames', () => {
  test('values renamed since the check read by their new names', () => {
    const readable: ReadableKeys = {
      report: [
        {
          key: 'answers',
          label: 'Answers',
          sourceStepId: 'each',
          sourceType: 'FOR_EACH',
        },
        { key: 'original_query', label: 'Question', sourceType: 'BUILTIN' },
      ],
    };
    const renamed = withRenames(readable, [
      { from: 'answers', to: 'replies', label: 'Replies' },
      { from: 'replies', to: 'vendor_replies', label: 'Vendor replies' },
    ]);
    expect(renamed?.report.map(v => [v.key, v.label, v.sourceStepId])).toEqual([
      ['vendor_replies', 'Vendor replies', 'each'],
      ['original_query', 'Question', undefined],
    ]);
    expect(withRenames(readable, [])).toBe(readable);
    expect(
      withRenames(undefined, [{ from: 'a', to: 'b', label: 'B' }])
    ).toBeUndefined();
  });
});
