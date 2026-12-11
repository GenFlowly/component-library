import {
  DEFAULT_SYSTEM_PROMPT,
  includesHistory,
  previewOf,
} from './promptPreview';

const base = {
  answering: false,
  instructions: [
    {
      instructionId: 'INS1',
      name: 'Careful',
      latestVersion: 3,
      preview: 'Be careful.',
      text: 'Be careful.\nCheck every number.',
      versionTexts: { 2: 'Be careful.' },
    },
  ],
  known: [
    { key: 'answers_blind', label: 'Answers blind', sourceType: 'FOR_EACH' },
  ],
  sample: 'Why is the sky blue?',
  today: '2026-12-05',
};

describe('what an LLM step sends', () => {
  test('with no instructions, the runtime’s own system message and the question', () => {
    const preview = previewOf({ ...base, config: {} });
    expect(preview.source).toBe('default');
    expect(preview.system).toBe(DEFAULT_SYSTEM_PROMPT);
    expect(preview.message).toEqual([
      { kind: 'text', text: 'Why is the sky blue?' },
    ]);
    expect(preview.history).toBe(true);
  });

  test('a saved instruction pinned to a version shows that version, or its name when the text is unknown', () => {
    const pinned = (version: number) =>
      previewOf({
        ...base,
        config: { instruction_id: 'INS1', instruction_version: version },
      }).system;
    expect(pinned(2)).toBe('Be careful.');
    expect(pinned(3)).toBe('Be careful.\nCheck every number.');
    expect(pinned(1)).toBe('Careful');
  });

  test('its own instructions, and a saved instruction over them', () => {
    expect(
      previewOf({ ...base, config: { system_prompt: 'Answer briefly.' } })
    ).toMatchObject({ source: 'own', system: 'Answer briefly.' });
    expect(
      previewOf({
        ...base,
        config: { system_prompt: 'Answer briefly.', instruction_id: 'INS1' },
      })
    ).toMatchObject({
      source: 'saved',
      system: 'Be careful.\nCheck every number.',
    });
  });

  test('the answering step sends its own System Prompt, or the chat’s persona when it has none', () => {
    expect(
      previewOf({ ...base, answering: true, config: { system_prompt: 'x' } })
    ).toMatchObject({ source: 'own', system: 'x' });
    expect(
      previewOf({
        ...base,
        answering: true,
        config: { instruction_id: 'INS-1', system_prompt: 'x' },
      }).source
    ).toBe('saved');
    expect(previewOf({ ...base, answering: true, config: {} })).toMatchObject({
      source: 'persona',
      system: '',
    });
  });

  test('what it reads, with the question, today’s date and earlier values filled in', () => {
    const preview = previewOf({
      ...base,
      config: {
        input_template:
          'Q: {original_query} on {current_date}\n{answers_blind.label}',
        include_conversation_history: false,
      },
    });
    expect(preview.message).toEqual([
      { kind: 'text', text: 'Q: ' },
      { kind: 'text', text: 'Why is the sky blue?' },
      { kind: 'text', text: ' on ' },
      { kind: 'text', text: '2026-12-05' },
      { kind: 'text', text: '\n' },
      { kind: 'value', label: 'Answers blind › Label' },
    ]);
    expect(preview.history).toBe(false);
  });

  test('the earlier chat is in unless the step turns it off', () => {
    expect(includesHistory({})).toBe(true);
    expect(includesHistory({ include_conversation_history: true })).toBe(true);
    expect(includesHistory({ include_conversation_history: false })).toBe(
      false
    );
  });
});
