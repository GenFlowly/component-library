import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import RunOutput from './RunOutput';
import { OutputField } from './outputContract';

const labels = {
  runGaveBack: 'Gave back',
  runOutputCut: 'The first {shown} of {chars} characters',
};

const answerAndClaims: OutputField[] = [
  { key: 'answer', label: 'Answer', type: 'text' },
  {
    key: 'claims',
    label: 'Claims',
    type: 'list',
    fields: [
      { key: 'claim', label: 'Claim', type: 'text' },
      { key: 'kind', label: 'Kind', type: 'choice', choices: ['date'] },
    ],
  },
];

describe('RunOutput', () => {
  test('a step’s fields show under their names, one list item per row', () => {
    render(
      <RunOutput
        text={JSON.stringify({
          claims: [
            { claim: 'Founded on 24 October 1945.', kind: 'date' },
            { claim: '51 founding members.', kind: 'number' },
          ],
          answer: 'The UN was founded in 1945.',
        })}
        fields={answerAndClaims}
        labels={labels}
        data-testid="out"
      />
    );
    const out = screen.getByTestId('out');
    expect(out).toHaveTextContent('Gave back');
    const names = Array.from(out.querySelectorAll(':scope > dl > div > dt'));
    expect(names.map(n => n.textContent)).toEqual(['Answer', 'Claims']);
    const items = within(out).getAllByRole('listitem');
    expect(items.map(i => i.textContent)).toEqual([
      'ClaimFounded on 24 October 1945.Kinddate',
      'Claim51 founding members.Kindnumber',
    ]);
    expect(out).toHaveTextContent('The UN was founded in 1945.');
  });

  test('a field the step doesn’t list shows under its key', () => {
    render(
      <RunOutput
        text='{"verdict":"approved"}'
        fields={[]}
        labels={labels}
        data-testid="out"
      />
    );
    expect(screen.getByText('verdict')).toBeInTheDocument();
    expect(screen.getByText('approved')).toBeInTheDocument();
  });

  test('text, or JSON that isn’t an object, shows as written', () => {
    const { rerender } = render(
      <RunOutput
        text={'**Short answer:** 330 m.\nBuilt 1887–1889.'}
        fields={[]}
        labels={labels}
        data-testid="out"
      />
    );
    expect(screen.getByTestId('out')).toHaveTextContent(
      '**Short answer:** 330 m. Built 1887–1889.'
    );
    rerender(
      <RunOutput text="42" fields={[]} labels={labels} data-testid="out" />
    );
    const out = screen.getByTestId('out');
    expect(out.querySelector('dl')).toBeNull();
    expect(out).toHaveTextContent('42');
  });

  test('an output cut short says how much of it shows', () => {
    render(
      <RunOutput
        text={'{"answer": "' + 'x'.repeat(10)}
        chars={4200}
        fields={answerAndClaims}
        labels={labels}
        data-testid="out"
      />
    );
    expect(screen.getByTestId('out')).toHaveTextContent(
      'The first 22 of 4,200 characters'
    );
  });
});
