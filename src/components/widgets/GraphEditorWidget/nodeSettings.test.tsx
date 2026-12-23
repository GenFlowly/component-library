import { configFieldFor, splitFieldSuffix } from './nodeSettings';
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

describe('splitFieldSuffix', () => {
  const effort: NodeConfigField['suffix'] = {
    label: 'Effort',
    placeholder: "Codex's default",
    options: [
      { value: 'low', label: 'Low' },
      { value: 'high', label: 'High' },
    ],
  };

  it('reads the last word as the suffix when it is one of the options and a value comes before it', () => {
    expect(splitFieldSuffix('gpt-6.2-sol low', effort)).toEqual({
      value: 'gpt-6.2-sol',
      suffix: 'low',
    });
    expect(splitFieldSuffix('  gpt-6.2-sol   high ', effort)).toEqual({
      value: 'gpt-6.2-sol',
      suffix: 'high',
    });
  });

  it('reads a value alone, an unknown last word, or a lone option as the value, like the Mac app does', () => {
    expect(splitFieldSuffix('gpt-6.2-sol', effort)).toEqual({
      value: 'gpt-6.2-sol',
      suffix: '',
    });
    expect(splitFieldSuffix('gpt-6.2-sol ultra', effort)).toEqual({
      value: 'gpt-6.2-sol ultra',
      suffix: '',
    });
    expect(splitFieldSuffix('low', effort)).toEqual({
      value: 'low',
      suffix: '',
    });
    expect(splitFieldSuffix('', effort)).toEqual({ value: '', suffix: '' });
  });

  it('reads a field without a suffix whole', () => {
    expect(splitFieldSuffix('gpt-6.2-sol low', undefined)).toEqual({
      value: 'gpt-6.2-sol low',
      suffix: '',
    });
  });
});
