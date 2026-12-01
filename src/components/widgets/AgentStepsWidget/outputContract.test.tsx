import {
  creativityOf,
  CREATIVITY_PRESETS,
  fieldsToSchema,
  keyFromLabel,
  OutputField,
  outputFieldsOf,
  schemaToFields,
} from './outputContract';

/** The board's "Answer + claims" contract. */
const ANSWER_AND_CLAIMS: OutputField[] = [
  {
    key: 'answer',
    label: 'Answer',
    type: 'text',
    description: 'the vendor’s full answer',
  },
  {
    key: 'claims',
    label: 'Claims',
    type: 'list',
    description: 'one row per fact',
    fields: [
      {
        key: 'claim',
        label: 'Claim',
        type: 'text',
        description: 'one fact, one sentence',
      },
      {
        key: 'confidence',
        label: 'Confidence',
        type: 'number',
        description: 'how sure the vendor is',
      },
      {
        key: 'source',
        label: 'Source',
        type: 'choice',
        choices: ['Training', 'Web', 'Unknown'],
      },
    ],
  },
  { key: 'tags', label: 'Tags', type: 'list' },
];

describe('output contract', () => {
  test('rows → schema → rows gives the same rows, nested list and choices included', () => {
    const schema = fieldsToSchema(ANSWER_AND_CLAIMS);
    expect(schemaToFields(JSON.parse(JSON.stringify(schema)))).toEqual(
      ANSWER_AND_CLAIMS
    );
  });

  test('the schema is the one the runtime checks, with labels as titles', () => {
    expect(fieldsToSchema(ANSWER_AND_CLAIMS)).toEqual({
      type: 'object',
      properties: {
        answer: {
          title: 'Answer',
          type: 'string',
          description: 'the vendor’s full answer',
        },
        claims: {
          title: 'Claims',
          type: 'array',
          description: 'one row per fact',
          items: {
            type: 'object',
            properties: {
              claim: {
                title: 'Claim',
                type: 'string',
                description: 'one fact, one sentence',
              },
              confidence: {
                title: 'Confidence',
                type: 'number',
                description: 'how sure the vendor is',
              },
              source: {
                title: 'Source',
                type: 'string',
                enum: ['Training', 'Web', 'Unknown'],
              },
            },
            required: ['claim', 'confidence', 'source'],
            additionalProperties: false,
          },
        },
        tags: { title: 'Tags', type: 'array', items: { type: 'string' } },
      },
      required: ['answer', 'claims', 'tags'],
      additionalProperties: false,
    });
  });

  test('a schema without titles gets labels from its keys; integers are numbers', () => {
    expect(
      schemaToFields({
        type: 'object',
        properties: {
          disputed_claims: { type: 'array', items: { type: 'string' } },
          score: { type: 'integer' },
        },
      })
    ).toEqual([
      { key: 'disputed_claims', label: 'Disputed claims', type: 'list' },
      { key: 'score', label: 'Score', type: 'number' },
    ]);
  });

  test.each([
    [[], 'The schema must be an object with "type": "object".'],
    [
      { type: 'object', properties: {} },
      'The schema needs at least one property.',
    ],
    [
      { type: 'object', properties: { '1st': { type: 'string' } } },
      '"1st" isn\'t a valid name',
    ],
    [
      { type: 'object', properties: { pick: { type: 'string', enum: [] } } },
      '"pick" needs choices.',
    ],
    [
      { type: 'object', properties: { ok: { type: 'boolean' } } },
      '"ok" has type "boolean"',
    ],
  ])('an unusable schema says what is wrong (%#)', (schema, message) => {
    expect(() => schemaToFields(schema)).toThrow(message);
  });

  test('keys come from labels, unique at their level', () => {
    expect(keyFromLabel('Answer')).toBe('answer');
    expect(keyFromLabel('Disputed claims!')).toBe('disputed_claims');
    expect(keyFromLabel('Field', ['field', 'field_2'])).toBe('field_3');
    expect(keyFromLabel('3 vendors')).toBe('_3_vendors');
    expect(keyFromLabel('  ')).toBe('field');
  });

  test("a step's config reads back as rows; no contract is no rows", () => {
    expect(outputFieldsOf({ output: ANSWER_AND_CLAIMS })).toEqual(
      ANSWER_AND_CLAIMS
    );
    expect(outputFieldsOf({})).toEqual([]);
  });

  test('claim ids and audit stay on a field through rows, config and JSON', () => {
    const claims: OutputField[] = [
      {
        key: 'atomic_claims',
        label: 'Atomic claims',
        type: 'list',
        ids: ['answer', 'claim'],
        audit: true,
        fields: [
          { key: 'answer', label: 'Answer', type: 'text' },
          { key: 'claim', label: 'Claim', type: 'text' },
        ],
      },
      { key: 'verdict', label: 'Verdict', type: 'text', audit: true },
    ];
    expect(outputFieldsOf({ output: claims })).toEqual(claims);
    const schema = fieldsToSchema(claims);
    expect(
      (schema.properties as Record<string, Record<string, unknown>>)
        .atomic_claims
    ).toMatchObject({ 'x-ids': ['answer', 'claim'], 'x-audit': true });
    expect(schemaToFields(schema)).toEqual(claims);
  });

  test('Creativity: each preset is its number; any other number is custom', () => {
    expect(CREATIVITY_PRESETS.map(p => [p.id, p.value])).toEqual([
      ['none', 0],
      ['low', 0.2],
      ['medium', 0.7],
      ['high', 1],
    ]);
    CREATIVITY_PRESETS.forEach(p => expect(creativityOf(p.value)).toBe(p.id));
    expect(creativityOf(0.4)).toBe('custom');
    expect(creativityOf(undefined)).toBe('default');
  });
});
