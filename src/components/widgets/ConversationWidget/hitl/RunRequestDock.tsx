import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './RunRequestDock.module.scss';
import { ToolCallArgs } from './RequestCardParts';
import PillButton from '../../../common/PillButton/PillButton';
import { Icon } from '../../../common/Icon/Icon';
import { ICONS } from '../../../../constants/icons';
import {
  decisionAnswer,
  isDecisionRequest,
  NOTE_MAX_CHARS,
  replyAnswer,
  requestMeta,
  requestOptions,
  requestQuestion,
  RunAnswer,
  RunRequest,
} from './runRequest';

export interface RunRequestDockProps {
  request: RunRequest;
  /** False for someone who can read the chat but not answer (a viewer). */
  canAnswer: boolean;
  /** Who can answer, named on a viewer's line. */
  answererName?: string;
  /** Whose run asks (e.g. the model, when the turn has several). */
  source?: string;
  /** Sends the answer; false (or a rejected promise) keeps the dock open to try again. */
  onAnswer: (answer: RunAnswer) => Promise<boolean | void> | boolean | void;
  /** Stops the run; the normal composer comes back. */
  onStop?: () => void;
  /**
   * Shows a tool call's arguments in the dock itself, where no response card
   * shows them (the agent editor's Try it).
   */
  showCall?: boolean;
  'data-testid'?: string;
}

/**
 * What a paused run asks, in the composer's place: Approve, Ask for changes
 * (a note) or Reject for an approval, a typed reply for a question, or one of
 * the options a coding agent's question offers (several when it allows that),
 * with typing still open. Stop ends the run instead.
 */
export default function RunRequestDock({
  request,
  canAnswer,
  answererName,
  source,
  onAnswer,
  onStop,
  showCall = false,
  'data-testid': testId = 'run-request',
}: RunRequestDockProps): React.ReactElement {
  const { t } = useTranslation();
  const decides = isDecisionRequest(request);
  const [writing, setWriting] = useState(!decides);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const question = requestQuestion(t, request);
  const meta = [source, requestMeta(t, request)].filter(Boolean).join(' · ');
  const options = requestOptions(request);
  const multi = !decides && request.multiSelect === true;
  const header = decides ? undefined : request.header;

  if (!canAnswer) {
    return (
      <div
        className={`${styles.dock} ${styles.viewer}`}
        data-testid={`${testId}-viewer`}
      >
        <span className={styles.waitDot} />
        <span className={styles.viewerText}>
          {answererName
            ? t('conversation.approval.waitingFor', { name: answererName })
            : t('conversation.approval.waitingForOwner')}{' '}
          <b>{question}</b>
        </span>
      </div>
    );
  }

  const send = async (answer: RunAnswer) => {
    if (sending) return;
    setSending(true);
    try {
      const ok = await onAnswer(answer);
      if (ok === false) setSending(false);
    } catch {
      setSending(false);
    }
  };
  const sendText = () => {
    const value = text.trim();
    if (!value) return;
    void send(
      decides
        ? decisionAnswer(request, 'changes', value)
        : replyAnswer(request, value)
    );
  };
  const pick = (label: string) => {
    if (!multi) {
      void send(replyAnswer(request, label, [label]));
      return;
    }
    setPicked(p =>
      p.includes(label) ? p.filter(l => l !== label) : [...p, label]
    );
  };
  const sendPicked = () => {
    const labels = options.map(o => o.label).filter(l => picked.includes(l));
    if (labels.length)
      void send(replyAnswer(request, labels.join(', '), labels));
  };
  const stop = onStop && (
    <PillButton
      label={t('conversation.approval.stop')}
      variant="secondary"
      onClick={onStop}
      disabled={sending}
      data-testid={`${testId}-stop`}
    />
  );

  if (writing) {
    return (
      <div
        className={`${styles.dock} ${styles.writing}`}
        data-testid={`${testId}-${decides ? 'note' : 'reply'}`}
      >
        <div className={styles.head}>
          {decides ? (
            <span className={styles.label}>
              {t('conversation.approval.whatShouldChange')}
            </span>
          ) : (
            <>
              <span className={styles.waitDot} />
              <span className={styles.question}>
                {header && (
                  <span
                    className={styles.header}
                    data-testid={`${testId}-header`}
                  >
                    {header}
                  </span>
                )}
                {question}
              </span>
            </>
          )}
          {decides ? (
            <span className={styles.meta}>
              {meta ? `${question} · ${meta}` : question}
            </span>
          ) : (
            meta && <span className={styles.meta}>{meta}</span>
          )}
        </div>
        {options.length > 0 && (
          <div
            className={styles.options}
            role={multi ? 'group' : undefined}
            data-testid={`${testId}-options`}
          >
            {options.map(option => (
              <button
                key={option.label}
                type="button"
                className={`${styles.option} ${picked.includes(option.label) ? styles.optionPicked : ''}`}
                role={multi ? 'checkbox' : undefined}
                aria-checked={multi ? picked.includes(option.label) : undefined}
                onClick={() => pick(option.label)}
                disabled={sending}
                data-testid={`${testId}-option`}
              >
                <span className={styles.optionLabel}>{option.label}</span>
                {option.description && (
                  <span className={styles.optionDetail}>
                    {option.description}
                  </span>
                )}
              </button>
            ))}
            {multi && (
              <PillButton
                label={t('conversation.approval.send')}
                variant="primary"
                onClick={sendPicked}
                disabled={sending || !picked.length}
                data-testid={`${testId}-send-picked`}
              />
            )}
          </div>
        )}
        {options.length > 0 && (
          <span className={styles.label}>
            {t('conversation.approval.orType')}
          </span>
        )}
        <textarea
          className={styles.input}
          value={text}
          rows={2}
          maxLength={NOTE_MAX_CHARS}
          autoFocus={!options.length}
          disabled={sending}
          placeholder={
            decides
              ? t('conversation.approval.notePlaceholder')
              : t('conversation.approval.replyPlaceholder')
          }
          aria-label={
            decides ? t('conversation.approval.whatShouldChange') : question
          }
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendText();
            } else if (e.key === 'Escape' && decides) {
              setWriting(false);
            }
          }}
          data-testid={`${testId}-text`}
        />
        <div className={styles.bar}>
          {decides && (
            <PillButton
              label={t('conversation.approval.back')}
              variant="secondary"
              icon={ICONS.ALT_ARROW_LEFT}
              onClick={() => setWriting(false)}
              disabled={sending}
              data-testid={`${testId}-back`}
            />
          )}
          <span className={styles.spacer} />
          {stop}
          <button
            type="button"
            className={styles.send}
            onClick={sendText}
            disabled={sending || !text.trim()}
            aria-label={t('conversation.approval.send')}
            data-testid={`${testId}-send`}
          >
            <Icon src={ICONS.SEND} size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.dock} data-testid={testId}>
      <div className={styles.head}>
        <span className={styles.waitDot} />
        <span className={styles.question}>{question}</span>
        {meta && <span className={styles.meta}>{meta}</span>}
      </div>
      {showCall && request.type === 'tool_approval' && (
        <ToolCallArgs request={request} inDock />
      )}
      <div className={styles.bar}>
        <PillButton
          label={t('conversation.approval.approve')}
          variant="primary"
          onClick={() => void send(decisionAnswer(request, 'approve'))}
          disabled={sending}
          data-testid={`${testId}-approve`}
        />
        {decides && request.can_change && (
          <PillButton
            label={t('conversation.approval.askForChanges')}
            variant="secondary"
            onClick={() => setWriting(true)}
            disabled={sending}
            data-testid={`${testId}-changes`}
          />
        )}
        <PillButton
          label={t('conversation.approval.reject')}
          variant="danger"
          onClick={() => void send(decisionAnswer(request, 'reject'))}
          disabled={sending}
          data-testid={`${testId}-reject`}
        />
        <span className={styles.spacer} />
        {stop}
      </div>
    </div>
  );
}
