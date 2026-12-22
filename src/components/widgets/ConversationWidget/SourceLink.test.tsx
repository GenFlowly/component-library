import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import SourceLink, { SourceOpenerProvider } from './SourceLink';
import {
  WebSource,
  opensConversation,
  sourceDisplayTitle,
  sourceKind,
  sourcePage,
} from './conversation.models';

const page: WebSource = {
  index: 1,
  title: 'Fed holds rates',
  url: 'https://example.com/fed',
};
const conversation: WebSource = {
  index: 2,
  title: 'Trip planning',
  url: '',
  origin: 'knowledge',
  ref: { type: 'conversation', key: 'conv-7', messageId: 'msg-3' },
};
const note: WebSource = {
  index: 3,
  title: 'Salary notes',
  url: '',
  origin: 'knowledge',
  ref: { type: 'note', key: 'note-9' },
};

describe('source kinds', () => {
  test('a page has no kind; everything else says what it is', () => {
    expect(sourceKind(page)).toBeNull();
    expect(sourceKind({ ...page, origin: 'web' })).toBeNull();
    expect(sourceKind({ origin: 'training' })).toBe('training');
    expect(sourceKind(conversation)).toBe('conversation');
    expect(sourceKind(note)).toBe('note');
    expect(sourceKind({ origin: 'knowledge', ref: null })).toBe('knowledge');
    expect(sourceKind({ origin: 'attachment' })).toBe('attachment');
    expect(
      sourceKind({ origin: 'knowledge', ref: { type: 'email', key: 'e' } })
    ).toBe('email');
  });

  test('only a web address is a page', () => {
    expect(sourcePage(page)).toBe('https://example.com/fed');
    expect(sourcePage({ ...page, url: ' http://a.example/x ' })).toBe(
      'http://a.example/x'
    );
    expect(sourcePage({ ...page, url: '' })).toBeNull();
    expect(sourcePage({ ...page, url: 'data:text/html,hi' })).toBeNull();
    expect(sourcePage({ ...page, url: 'example.com/fed' })).toBeNull();
    expect(sourcePage({ ...page, origin: 'training' })).toBeNull();
    expect(sourcePage({ ...note, url: 'https://example.com/n' })).toBeNull();
  });

  test('a conversation opens only with its key; a title falls back to the kind', () => {
    expect(opensConversation(conversation)).toBe(true);
    expect(opensConversation(note)).toBe(false);
    expect(
      opensConversation({
        ...conversation,
        ref: { type: 'conversation', key: '' },
      })
    ).toBe(false);
    expect(sourceDisplayTitle(note, 'Note')).toBe('Salary notes');
    expect(sourceDisplayTitle({ ...note, title: ' ' }, 'Note')).toBe('Note');
    expect(sourceDisplayTitle({ ...page, title: '' })).toBe(
      'https://example.com/fed'
    );
  });
});

describe('SourceLink', () => {
  test('a page opens in a new tab', () => {
    render(<SourceLink source={page}>Fed</SourceLink>);
    const link = screen.getByRole('link', { name: 'Fed' });
    expect(link).toHaveAttribute('href', 'https://example.com/fed');
    expect(link).toHaveAttribute('target', '_blank');
  });

  test('a past conversation opens through the nearest opener, by click or Enter', () => {
    const outer = jest.fn();
    const inner = jest.fn();
    render(
      <SourceOpenerProvider openSource={outer}>
        <SourceOpenerProvider openSource={inner}>
          <SourceLink source={conversation}>Trip</SourceLink>
        </SourceOpenerProvider>
        <SourceOpenerProvider>
          <SourceLink source={{ ...conversation, index: 9 }}>Other</SourceLink>
        </SourceOpenerProvider>
      </SourceOpenerProvider>
    );
    const trip = screen.getByRole('link', { name: 'Trip' });
    expect(trip).not.toHaveAttribute('href');
    expect(trip).toHaveAttribute('tabindex', '0');
    fireEvent.click(trip);
    fireEvent.keyDown(trip, { key: 'Enter' });
    fireEvent.keyDown(trip, { key: 'a' });
    expect(inner).toHaveBeenCalledTimes(2);
    expect(inner).toHaveBeenCalledWith(conversation);
    // A provider without its own opener keeps the one around it.
    fireEvent.click(screen.getByRole('link', { name: 'Other' }));
    expect(outer).toHaveBeenCalledWith({ ...conversation, index: 9 });
  });

  test('with nowhere to open it is text', () => {
    const { container } = render(
      <SourceOpenerProvider openSource={jest.fn()}>
        <SourceLink source={note}>Salary</SourceLink>
        <SourceLink source={{ ...page, url: '' }}>Untitled page</SourceLink>
      </SourceOpenerProvider>
    );
    render(<SourceLink source={conversation}>Trip</SourceLink>);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(container).toHaveTextContent('SalaryUntitled page');
    expect(container.querySelector('a')).toBeNull();
  });
});
