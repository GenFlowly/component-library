import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import OutputFieldsEditor from './OutputFieldsEditor';
import { OutputField, outputFieldsOf } from './outputContract';

const claims: OutputField = {
  key: 'claims',
  label: 'Claims',
  type: 'list',
  audit: true,
  ids: ['answer', 'claim'],
  fields: [
    { key: 'answer', label: 'Answer', type: 'text' },
    { key: 'claim', label: 'Claim', type: 'text' },
  ],
};

function Harness({
  initial,
  latest,
}: {
  initial: OutputField[];
  latest: { fields?: OutputField[] };
}) {
  const [fields, setFields] = useState(initial);
  return (
    <OutputFieldsEditor
      fields={fields}
      onChange={next => {
        latest.fields = next;
        setFields(next);
      }}
    />
  );
}

describe('OutputFieldsEditor', () => {
  test("renaming a list's item field renames it in the list's claim ids", () => {
    const latest: { fields?: OutputField[] } = {};
    render(<Harness initial={[claims]} latest={latest} />);

    fireEvent.change(
      screen.getByTestId('output-fields-field-claims-claim-label'),
      {
        target: { value: 'Claim text' },
      }
    );

    const list = latest.fields![0];
    expect(list.fields!.map(f => f.key)).toEqual(['answer', 'claim_text']);
    expect(list.ids).toEqual(['answer', 'claim_text']);
  });

  test('removing an item field drops it from the claim ids, and the last one removes them', () => {
    const latest: { fields?: OutputField[] } = {};
    render(<Harness initial={[claims]} latest={latest} />);

    fireEvent.click(
      screen.getByTestId('output-fields-field-claims-claim-remove')
    );
    expect(latest.fields![0].ids).toEqual(['answer']);
    fireEvent.click(
      screen.getByTestId('output-fields-field-claims-answer-remove')
    );
    expect(latest.fields![0].ids).toBeUndefined();
  });

  test('changing a field type keeps its audit mark, and a list keeps its ids', () => {
    const latest: { fields?: OutputField[] } = {};
    const verdict: OutputField = {
      key: 'verdict',
      label: 'Verdict',
      type: 'text',
      audit: true,
    };
    render(<Harness initial={[verdict, claims]} latest={latest} />);

    fireEvent.change(screen.getByTestId('output-fields-field-verdict-type'), {
      target: { value: 'choice' },
    });
    expect(latest.fields![0]).toMatchObject({ type: 'choice', audit: true });

    fireEvent.change(screen.getByTestId('output-fields-field-claims-type'), {
      target: { value: 'text' },
    });
    fireEvent.change(screen.getByTestId('output-fields-field-claims-type'), {
      target: { value: 'list' },
    });
    expect(latest.fields![1].audit).toBe(true);
  });

  test('a valid edit in the JSON keeps the text as typed, ids and audit included', () => {
    const latest: { fields?: OutputField[] } = {};
    // As the step settings do: the rows are stored as the step's output and read back.
    function StepOutput() {
      const [config, setConfig] = useState<Record<string, unknown>>({
        output: JSON.parse(JSON.stringify([claims])),
      });
      return (
        <OutputFieldsEditor
          fields={outputFieldsOf(config)}
          onChange={next => {
            latest.fields = next;
            setConfig({ output: JSON.parse(JSON.stringify(next)) });
          }}
        />
      );
    }
    render(<StepOutput />);
    fireEvent.click(screen.getByTestId('output-fields-json-toggle'));
    const box = screen.getByTestId('output-fields-json') as HTMLTextAreaElement;
    // Valid JSON, laid out as typed rather than as the editor prints it.
    const typed = box.value
      .replace('"Claim"', '"Claim made"')
      .replace(/\n\s*/g, ' ');
    fireEvent.change(box, { target: { value: typed } });

    expect(latest.fields![0].fields![1].label).toBe('Claim made');
    expect(box.value).toBe(typed);
  });
});
