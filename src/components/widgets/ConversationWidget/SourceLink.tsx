import React, { createContext, useCallback, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SourceKind,
  WebSource,
  opensConversation,
  sourceKind,
  sourcePage,
} from './conversation.models';
import styles from './SourceLink.module.scss';

const KIND_NOTES: Record<SourceKind, string> = {
  training: 'conversation.response.fromTraining',
  knowledge: 'conversation.response.fromKnowledge',
  note: 'conversation.response.fromNote',
  conversation: 'conversation.response.fromConversation',
  email: 'conversation.response.fromEmail',
  attachment: 'conversation.response.fromAttachment',
};

export interface SourceKindText {
  kind: SourceKind;
  /** Where a page shows its site, e.g. "Note". */
  label: string;
  /** After its title in the reply's source list, e.g. "(note)". */
  note: string;
}

/** What a source without a page is, in words; null for a page. */
export function useSourceKindText(): (
  source: WebSource
) => SourceKindText | null {
  const { t } = useTranslation();
  return useCallback(
    (source: WebSource) => {
      const kind = sourceKind(source);
      if (!kind) return null;
      return {
        kind,
        label: t(`conversation.activity.evidence.${kind}`),
        note: t(KIND_NOTES[kind]),
      };
    },
    [t]
  );
}

/** Opens a source that has somewhere in the app to go (a past conversation). */
export type OpenSource = (source: WebSource) => void;

const SourceOpenerContext = createContext<OpenSource | null>(null);

/**
 * Lets every source below it (the reply's list, citation cards, the thinking
 * panel) open what it points at in the app. The conversation widget provides
 * its services' openSource; a host showing sources outside the widget wraps
 * them in one itself. Without an opener such a source shows as text.
 */
export function SourceOpenerProvider({
  openSource,
  children,
}: {
  openSource?: OpenSource | null;
  children: React.ReactNode;
}): React.ReactElement {
  const outer = useContext(SourceOpenerContext);
  return (
    <SourceOpenerContext.Provider value={openSource ?? outer}>
      {children}
    </SourceOpenerContext.Provider>
  );
}

export function useSourceOpener(): OpenSource | null {
  return useContext(SourceOpenerContext);
}

export interface SourceLinkProps {
  source: WebSource;
  className?: string;
  title?: string;
  'aria-label'?: string;
  'data-testid'?: string;
  children: React.ReactNode;
}

/**
 * A source as what it opens: a link to its page, a link that opens its
 * conversation through the opener, or plain text when it has nowhere to go.
 * The in-app link is an anchor without an href, so it takes the look of the
 * links around it.
 */
export default function SourceLink({
  source,
  className,
  title,
  'aria-label': ariaLabel,
  'data-testid': testId,
  children,
}: SourceLinkProps) {
  const open = useSourceOpener();
  const page = sourcePage(source);
  if (page) {
    return (
      <a
        className={className}
        href={page}
        target="_blank"
        rel="noopener noreferrer"
        title={title}
        aria-label={ariaLabel}
        data-testid={testId}
      >
        {children}
      </a>
    );
  }
  if (open && opensConversation(source)) {
    return (
      // Focusable and opened with Enter like any link; the host, not an
      // href, knows where the conversation lives.
      // eslint-disable-next-line jsx-a11y/anchor-is-valid
      <a
        className={`${className ?? ''} ${styles.inApp}`}
        role="link"
        tabIndex={0}
        onClick={() => open(source)}
        onKeyDown={event => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          open(source);
        }}
        title={title}
        aria-label={ariaLabel}
        data-testid={testId}
      >
        {children}
      </a>
    );
  }
  return (
    <span
      className={className}
      title={title}
      aria-label={ariaLabel}
      data-testid={testId}
    >
      {children}
    </span>
  );
}
