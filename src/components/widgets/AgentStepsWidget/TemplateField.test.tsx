import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import TemplateField from './TemplateField';
import { ReadableKey } from './variables';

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
};
const agreement: ReadableKey = {
  key: 'agreement',
  label: 'Agreement',
  sourceStepId: 'align',
  sourceType: 'GENERATION',
};
const names: Record<string, string> = {
  vendors: 'For each vendor',
  extract: 'Extract claims',
  align: 'Align',
};

function Field({
  initial,
  latest,
  readable = [question, item, claims],
}: {
  initial: string;
  latest: { value?: string };
  readable?: ReadableKey[] | null;
}) {
  const [value, setValue] = useState(initial);
  return (
    <TemplateField
      value={value}
      onChange={next => {
        latest.value = next;
        setValue(next);
      }}
      readable={readable}
      later={[agreement]}
      stepName={id => names[id] ?? id}
      colorOfType={() => 'var(--color-accent-violet)'}
      aria-label="Prompt"
    />
  );
}

const editor = () => screen.getByTestId('template-field-editor');
const tags = () =>
  Array.from(editor().querySelectorAll<HTMLElement>('[data-key]'));

/** Opens "+ Variable" and picks `key`. */
function pick(key: string) {
  fireEvent.click(screen.getByTestId('template-field-picker-toggle'));
  fireEvent.click(screen.getByTestId(`template-field-pick-${key}`));
}

function caretAfter(node: Node) {
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

describe('TemplateField', () => {
  test('placeholders show as named tags and the text keeps them exactly', () => {
    render(
      <Field
        initial="Answer {original_query} as {item.model}, given {claims}."
        latest={{}}
      />
    );
    expect(tags().map(t => [t.dataset.key, t.textContent])).toEqual([
      ['original_query', 'Question'],
      ['item.model', 'Item › Model'],
      ['claims', 'Claims'],
    ]);
    expect(editor()).not.toHaveTextContent('{');
    tags().forEach(t => expect(t).toHaveAttribute('contenteditable', 'false'));
  });

  test('Backspace right after a tag removes the whole placeholder', () => {
    const latest: { value?: string } = {};
    render(<Field initial="Ask {original_query} now" latest={latest} />);
    caretAfter(tags()[0]);
    fireEvent.keyDown(editor(), { key: 'Backspace' });
    expect(latest.value).toBe('Ask  now');
    expect(tags()).toHaveLength(0);
  });

  test('the picker lists exactly the step’s values; later ones are greyed and can’t be added', () => {
    const latest: { value?: string } = {};
    render(<Field initial="Hi " latest={latest} />);
    fireEvent.click(screen.getByTestId('template-field-picker-toggle'));
    const picker = screen.getByTestId('template-field-picker');
    const offered = Array.from(
      picker.querySelectorAll<HTMLButtonElement>(
        '[data-testid^="template-field-pick-"]'
      )
    );
    expect(
      offered.map(b => [
        b.getAttribute('data-testid')!.replace('template-field-pick-', ''),
        b.disabled,
      ])
    ).toEqual([
      ['original_query', false],
      ['item.vendor', false],
      ['item.model', false],
      ['claims', false],
      ['agreement', true],
    ]);
    expect(within(picker).getByText('from Align')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('template-field-pick-agreement'));
    expect(latest.value).toBeUndefined();

    fireEvent.click(screen.getByTestId('template-field-pick-claims'));
    expect(latest.value).toBe('Hi {claims}');
    expect(
      screen.queryByTestId('template-field-picker')
    ).not.toBeInTheDocument();
  });

  test('"+ Variable" sits above the field beside its label, with no list of values under it', () => {
    render(
      <TemplateField
        value="Hi"
        onChange={jest.fn()}
        readable={[question, claims]}
        stepName={id => names[id] ?? id}
        colorOfType={() => undefined}
        label="What this step is given"
        aria-label="Prompt"
      />
    );
    const field = screen.getByTestId('template-field');
    const toggle = screen.getByTestId('template-field-picker-toggle');
    expect(toggle).toHaveTextContent('+ Variable');
    expect(toggle.parentElement).toHaveTextContent('What this step is given');
    expect(
      toggle.compareDocumentPosition(editor()) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(within(field).queryByText('Claims')).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(screen.getByTestId('template-field-picker')).getByText('Claims')
    ).toBeInTheDocument();
  });

  test('a value picked from "+ Variable" goes in at the cursor', () => {
    const latest: { value?: string } = {};
    render(<Field initial="Before  after" latest={latest} />);
    const text = editor().firstChild!;
    const range = document.createRange();
    range.setStart(text, 7);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.mouseUp(editor());
    pick('original_query');
    expect(latest.value).toBe('Before {original_query} after');
  });

  test('leaving the field keeps the cursor: a value picked after typing goes where the typing ended', () => {
    const latest: { value?: string } = {};
    render(<Field initial="Ask {original_query} as " latest={latest} />);
    // The cursor as the browser leaves it after typing: on the field itself, at its end.
    const range = document.createRange();
    range.setStart(editor(), editor().childNodes.length);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.keyUp(editor());
    fireEvent.blur(editor());
    pick('item.model');
    expect(latest.value).toBe('Ask {original_query} as {item.model}');
  });

  test('a placeholder typed by hand becomes a tag when the field is left, and the cursor stays', () => {
    const latest: { value?: string } = {};
    render(<Field initial="Ask " latest={latest} />);
    editor().firstChild!.textContent = 'Ask {claims} now ';
    fireEvent.input(editor());
    const range = document.createRange();
    range.setStart(editor().firstChild!, 'Ask {claims} now '.length);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.keyUp(editor());
    fireEvent.blur(editor());
    expect(tags().map(t => t.dataset.key)).toEqual(['claims']);
    pick('original_query');
    expect(latest.value).toBe('Ask {claims} now {original_query}');
  });

  test('"Use which part" from Model to Name rewrites {item.model} to {item.vendor}; Remove takes the tag out', () => {
    const latest: { value?: string } = {};
    render(<Field initial="Answer as {item.model}." latest={latest} />);
    fireEvent.click(tags()[0]);
    const popover = screen.getByTestId('template-field-tag-popover');
    expect(popover).toHaveTextContent('Comes from For each vendor.');
    expect(screen.getByTestId('template-field-part-item.model')).toBeChecked();
    fireEvent.click(screen.getByTestId('template-field-part-item.vendor'));
    expect(latest.value).toBe('Answer as {item.vendor}.');
    expect(tags()[0].textContent).toBe('Item');

    fireEvent.click(screen.getByTestId('template-field-tag-remove'));
    expect(latest.value).toBe('Answer as .');
  });

  test('Remove takes out the tag clicked, even after a placeholder typed before it', () => {
    const latest: { value?: string } = {};
    render(<Field initial="Answer as {item.model}." latest={latest} />);
    editor().firstChild!.textContent = 'Ask {original_query}. Answer as ';
    fireEvent.input(editor());
    expect(latest.value).toBe('Ask {original_query}. Answer as {item.model}.');

    fireEvent.click(tags()[0]);
    fireEvent.click(screen.getByTestId('template-field-tag-remove'));
    expect(latest.value).toBe('Ask {original_query}. Answer as .');
  });

  test('a placeholder the step can’t read shows the error tag', () => {
    render(<Field initial="Use {agreement} and {query}." latest={{}} />);
    const [unreadable, runValue] = tags();
    expect(unreadable.className).toMatch(/error/);
    expect(unreadable).toHaveAttribute('title', 'Not available here');
    expect(unreadable.textContent).toBe('Agreement');
    // The run's own state is always readable.
    expect(runValue.className).not.toMatch(/error/);
    fireEvent.click(unreadable);
    expect(screen.getByTestId('template-field-tag-popover')).toHaveTextContent(
      'Not available here: no step before this one gives this value.'
    );
  });

  test('before the agent is checked there are no error tags and only the run’s values', () => {
    render(<Field initial="Use {agreement}." latest={{}} readable={null} />);
    expect(tags()[0].className).not.toMatch(/error/);
    expect(
      screen.getByText('Save the agent to see the values from earlier steps.')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('template-field-picker-toggle'));
    expect(
      screen.getByTestId('template-field-pick-original_query')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('template-field-pick-claims')
    ).not.toBeInTheDocument();
  });

  test('copy keeps the placeholders, and pasting them makes tags', () => {
    const latest: { value?: string } = {};
    render(<Field initial="Ask {original_query}" latest={latest} />);
    const range = document.createRange();
    range.selectNodeContents(editor());
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    const setData = jest.fn();
    fireEvent.copy(editor(), { clipboardData: { setData } });
    expect(setData).toHaveBeenCalledWith('text/plain', 'Ask {original_query}');

    caretAfter(tags()[0]);
    fireEvent.mouseUp(editor());
    fireEvent.paste(editor(), {
      clipboardData: { getData: () => ' and {claims}' },
    });
    expect(latest.value).toBe('Ask {original_query} and {claims}');
    expect(tags().map(t => t.dataset.key)).toEqual([
      'original_query',
      'claims',
    ]);
  });
});
