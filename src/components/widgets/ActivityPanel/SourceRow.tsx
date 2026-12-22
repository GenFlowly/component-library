import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Brain, Database } from 'lucide-react';
import { ActivitySource } from './activity.models';
import {
  SourceKind,
  sourceDisplayTitle,
  sourceKind,
  sourcePage,
} from '../ConversationWidget/conversation.models';
import SourceLink, {
  useSourceKindText,
} from '../ConversationWidget/SourceLink';
import { Icon } from '../../common/Icon/Icon';
import { ICONS } from '../../../constants/icons';
import {
  domainOf,
  formatSourceDate,
  monogramOf,
  usableFavicon,
} from './activity.format';
import styles from './ActivityPanel.module.scss';

export interface SourceRowProps {
  source: ActivitySource;
  /** true / false once the answer exists; null while the turn runs. */
  cited?: boolean | null;
  /** 'compact': one line under a query in the story; 'ledger': two lines in the evidence view. */
  variant?: 'compact' | 'ledger';
  /** Extra text on the ledger's second line, e.g. which query found it. */
  meta?: string;
  'data-testid'?: string;
}

const KIND_ICONS: Partial<Record<SourceKind, string>> = {
  conversation: ICONS.CHAT_BUBBLE,
  note: ICONS.DOCUMENT_TEXT,
  attachment: ICONS.ATTACHMENT,
};

/**
 * The site's own icon, or its first letter when there is none or it fails to
 * load. Loaded straight from the site without a referrer. A source without a
 * site shows what it is instead: the thinking icon for the model's own
 * knowledge, a note, a conversation, an attachment, or the knowledge base.
 */
export function SiteIcon({
  url,
  favicon,
  origin,
  sourceRef,
}: {
  url: string;
  favicon?: string;
  origin?: ActivitySource['origin'];
  sourceRef?: ActivitySource['ref'];
}) {
  const [failed, setFailed] = useState(false);
  const kind = sourceKind({ origin, ref: sourceRef });
  if (kind === 'training') {
    return (
      <Brain
        className={styles.siteIcon}
        size={16}
        aria-hidden="true"
        data-testid="activity-training-icon"
      />
    );
  }
  if (kind) {
    const icon = KIND_ICONS[kind];
    // The row's size for icons is the wrapper's; the icon fills it.
    return icon ? (
      <span
        className={styles.siteIcon}
        aria-hidden="true"
        data-testid="activity-kind-icon"
        data-kind={kind}
      >
        <Icon src={icon} size="100%" />
      </span>
    ) : (
      <Database
        className={styles.siteIcon}
        size={16}
        aria-hidden="true"
        data-testid="activity-kind-icon"
        data-kind={kind}
      />
    );
  }
  const src = usableFavicon(favicon);
  const domain = domainOf(url);
  if (src && !failed) {
    return (
      <img
        className={styles.siteIcon}
        src={src}
        alt=""
        width={16}
        height={16}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        data-testid="activity-site-icon"
      />
    );
  }
  return (
    <span
      className={`${styles.siteIcon} ${styles.monogram}`}
      aria-hidden="true"
      data-testid="activity-site-monogram"
    >
      {monogramOf(domain)}
    </span>
  );
}

/** One source: where it came from, what it is, when it was published, whether the answer cites it. */
export default function SourceRow({
  source,
  cited = null,
  variant = 'compact',
  meta,
  'data-testid': testId = 'activity-source',
}: SourceRowProps) {
  const { t, i18n } = useTranslation();
  const kind = useSourceKindText()(source);
  const title = sourceDisplayTitle(source, kind?.label);
  const domain = kind ? kind.label : domainOf(source.url);
  // An untitled source is already named by what it is.
  const showDomain = !kind || !!source.title?.trim();
  const date = formatSourceDate(source.published_date, i18n?.language);
  const page = sourcePage(source);
  const icon = (
    <SiteIcon
      url={source.url}
      favicon={source.favicon}
      origin={source.origin}
      sourceRef={source.ref}
    />
  );
  const badge =
    cited === true ? (
      <span className={styles.citedBadge}>
        {t('conversation.activity.evidence.citedBadge', {
          index: source.index,
        })}
      </span>
    ) : null;

  if (variant === 'ledger') {
    const line = [showDomain && domain, date, meta].filter(Boolean).join(' · ');
    return (
      <li
        className={`${styles.source} ${styles.sourceLarge}`}
        data-testid={testId}
        data-cited={cited === null ? undefined : String(cited)}
      >
        {cited === true && (
          <SourceLink
            source={source}
            className={styles.indexBadge}
            aria-label={t('conversation.activity.evidence.citedBadge', {
              index: source.index,
            })}
          >
            [{source.index}]
          </SourceLink>
        )}
        {icon}
        <span className={styles.sourceStack}>
          <SourceLink
            source={source}
            className={styles.sourceTitle}
            title={page ?? title}
          >
            {title}
          </SourceLink>
          <span className={styles.sourceMeta}>{line}</span>
        </span>
      </li>
    );
  }

  return (
    <li
      className={`${styles.source} ${cited === false ? styles.notCited : ''}`}
      data-testid={testId}
      data-cited={cited === null ? undefined : String(cited)}
    >
      {icon}
      {showDomain && <span className={styles.sourceDomain}>{domain}</span>}
      <SourceLink
        source={source}
        className={styles.sourceTitle}
        title={date ? `${title} · ${date}` : title}
      >
        {title}
      </SourceLink>
      {badge}
    </li>
  );
}
