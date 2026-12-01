import {
  dropRulesOf,
  HARNESS_OPENING,
  isRuleOn,
  recommendedRules,
  ruleTextParts,
  rulesOn,
  setRule,
  WORKING_RULES,
} from './workingRules';

const sentence = (id: string) => WORKING_RULES.find(r => r.id === id)!.sentence;

/** The agent template's working rules, every rule on. */
const ALL_ON = [
  HARNESS_OPENING,
  sentence('todos'),
  [
    sentence('knowledge'),
    sentence('refine'),
    sentence('web'),
    sentence('cite'),
  ].join(' '),
  sentence('files'),
  sentence('helpers'),
  [sentence('skip'), sentence('stop'), sentence('fail')].join(' '),
].join('\n\n');

/** Rules saved before they were switches: knowledge and refine in one sentence. */
const JOINED = ALL_ON.replace(
  `${sentence('knowledge')} ${sentence('refine')}`,
  "Knowledge: when the answer may depend on the user's own data, search the knowledge base with search_knowledge_base before answering, and refine the query and search again if the first results do not cover the question."
);

describe('working rules', () => {
  test('the agent template reads as all ten rules on', () => {
    expect(rulesOn(ALL_ON)).toEqual(WORKING_RULES.map(r => r.id));
    expect(WORKING_RULES).toHaveLength(10);
  });

  test.each(WORKING_RULES.map(r => r.id))(
    'turning "%s" off removes exactly its sentence, and on again puts it back',
    id => {
      const off = setRule(ALL_ON, id, false);
      expect(isRuleOn(off, id)).toBe(false);
      // The sentence and one separator: a space inside a paragraph, else the
      // blank line before it (two characters).
      const removed = ALL_ON.length - off.length - sentence(id).length;
      expect([1, 2]).toContain(removed);
      WORKING_RULES.filter(r => r.id !== id).forEach(r =>
        expect(isRuleOn(off, r.id)).toBe(true)
      );
      expect(setRule(off, id, true)).toBe(ALL_ON);
    }
  );

  test('a rule already in the state asked for leaves the text alone', () => {
    expect(setRule(ALL_ON, 'web', true)).toBe(ALL_ON);
    const off = setRule(ALL_ON, 'web', false);
    expect(setRule(off, 'web', false)).toBe(off);
  });

  test('custom text is kept, and a rule goes back next to its neighbours', () => {
    const custom = `${ALL_ON}\n\nAnswer in British English.`;
    const off = setRule(custom, 'stop', false);
    expect(off).toContain('Answer in British English.');
    expect(setRule(off, 'stop', true)).toBe(custom);
  });

  test('turning a rule on in an empty text writes just that sentence', () => {
    expect(setRule('', 'stop', true)).toBe(sentence('stop'));
    expect(setRule(sentence('stop'), 'skip', true)).toBe(
      `${sentence('skip')} ${sentence('stop')}`
    );
  });

  test('the joined knowledge sentence reads as both rules on and splits when one changes', () => {
    expect(isRuleOn(JOINED, 'knowledge')).toBe(true);
    expect(isRuleOn(JOINED, 'refine')).toBe(true);
    const off = setRule(JOINED, 'knowledge', false);
    expect(isRuleOn(off, 'knowledge')).toBe(false);
    expect(off).toContain(sentence('refine'));
    expect(setRule(off, 'knowledge', true)).toBe(ALL_ON);
  });

  test('recommended: every rule whose tool is on', () => {
    const text = recommendedRules('', tool => tool !== 'helpers');
    expect(rulesOn(text)).toEqual(
      WORKING_RULES.filter(r => r.id !== 'helpers').map(r => r.id)
    );
  });

  test("a tool going off takes its rules' sentences with it", () => {
    const text = dropRulesOf(ALL_ON, 'web');
    expect(isRuleOn(text, 'web')).toBe(false);
    expect(rulesOn(text)).toHaveLength(9);
  });

  test('the text parts give back the saved text, with each off rule placed where it goes', () => {
    const text = setRule(setRule(ALL_ON, 'helpers', false), 'todos', false);
    const parts = ruleTextParts(text);
    expect(
      parts
        .filter(p => p.kind !== 'off')
        .map(p => p.text)
        .join('')
    ).toBe(text);
    const order = parts.flatMap(p =>
      p.kind === 'off'
        ? [`off:${p.ruleId}`]
        : p.kind === 'rule'
          ? p.ruleIds
          : []
    );
    expect(order).toEqual([
      'off:todos',
      'knowledge',
      'refine',
      'web',
      'cite',
      'files',
      'off:helpers',
      'skip',
      'stop',
      'fail',
    ]);
    expect(ruleTextParts(JOINED).find(p => p.kind === 'rule')).toEqual(
      expect.objectContaining({ ruleIds: ['todos'] })
    );
    expect(
      ruleTextParts(JOINED).some(
        p => p.kind === 'rule' && p.ruleIds.join() === 'knowledge,refine'
      )
    ).toBe(true);
  });
});
