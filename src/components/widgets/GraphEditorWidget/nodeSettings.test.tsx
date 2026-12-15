import { configFieldFor } from './nodeSettings';
import { NodeConfigField } from './types';

const level: NodeConfigField = {
  key: 'max_level',
  label: 'At most',
  type: 'select',
  hint: 'This caps it.',
  options: [
    { value: 'read', label: 'Read only' },
    { value: 'edit', label: 'Edit files' },
  ],
  variants: {
    key: 'agent',
    byValue: {
      opencode: {
        options: [{ value: 'read', label: 'Read only' }],
        note: 'Why.',
        capped: { edit: { value: 'read', hint: 'Capped.' } },
      },
    },
  },
};

describe('configFieldFor', () => {
  it('lays the variant for the key’s value over the field', () => {
    expect(configFieldFor(level, { agent: 'opencode' })).toEqual({
      ...level,
      options: [{ value: 'read', label: 'Read only' }],
      note: 'Why.',
      capped: { edit: { value: 'read', hint: 'Capped.' } },
    });
  });

  it.each([
    ['another value', { agent: 'claude-code' }],
    ['no value', {}],
    ['a value that is not a string', { agent: 3 }],
    ['a name every object has', { agent: 'toString' }],
  ])('reads as the field itself for %s', (_, config) => {
    expect(configFieldFor(level, config)).toBe(level);
  });

  it('returns a field with no variants as it is', () => {
    const plain: NodeConfigField = {
      key: 'model',
      label: 'Model',
      type: 'text',
    };
    expect(configFieldFor(plain, { agent: 'opencode' })).toBe(plain);
  });
});
