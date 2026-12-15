import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import styles from './RequestCardParts.module.scss';
import { Icon } from '../../../common/Icon/Icon';
import { ICONS } from '../../../../constants/icons';
import type {
  ActivityEvent,
  StepEndEvent,
} from '../../ActivityPanel/activity.models';
import { PROSE_ARGS, toolArgRows, ToolApprovalRequest } from './runRequest';

/** The call a tool approval asks about: the tool and exactly the arguments it would run with. */
export function ToolCallArgs({
  request,
  inDock = false,
}: {
  request: ToolApprovalRequest;
  /** Inside the request dock, which spaces its own rows. */
  inDock?: boolean;
}): React.ReactElement {
  const { t } = useTranslation();
  return (
    <div
      className={`${styles.toolCall} ${inDock ? styles.inDock : ''}`}
      data-testid="run-request-tool-call"
    >
      <div className={styles.toolHead}>
        <span className={styles.toolName}>{request.label}</span>
        <span className={styles.muted}>
          {t('conversation.approval.wantsToRun')}
        </span>
      </div>
      <div className={styles.args}>
        {toolArgRows(t, request.args).map(row => (
          <React.Fragment key={row.key}>
            <span className={styles.argKey}>{row.label}</span>
            <span
              className={`${styles.argValue} ${
                PROSE_ARGS.includes(row.key) ? styles.prose : ''
              }`}
              data-testid={`run-request-arg-${row.key}`}
            >
              {row.value}
            </span>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function approvalEnds(activity?: ActivityEvent[] | null): StepEndEvent[] {
  return (activity ?? []).filter(
    (e): e is StepEndEvent =>
      e.type === 'step.end' &&
      (e as StepEndEvent).kind === 'approval' &&
      !(e as StepEndEvent).interrupted &&
      !!(e as StepEndEvent).outcome
  );
}

/** "Draft 1 · You asked for changes: …", one per earlier round the person sent back. */
export function ApprovalRounds({
  activity,
}: {
  activity?: ActivityEvent[] | null;
}): React.ReactElement | null {
  const { t } = useTranslation();
  const changed = approvalEnds(activity).filter(e => e.outcome === 'changes');
  if (!changed.length) return null;
  return (
    <div className={styles.rounds}>
      {changed.map(end => (
        <div
          key={end.id}
          className={styles.round}
          data-testid="approval-round-changed"
        >
          <Icon src={ICONS.REFRESH_ICON} size={14} />
          <span>
            {t('conversation.approval.roundChanged', {
              name: end.shown || end.name,
              round: end.round ?? 1,
            })}{' '}
            {end.note && <q>{end.note}</q>}
          </span>
        </div>
      ))}
    </div>
  );
}

/** How the last Approval step ended: Approved, Rejected or no reply, with its question and round. */
export function ApprovalDecision({
  activity,
}: {
  activity?: ActivityEvent[] | null;
}): React.ReactElement | null {
  const { t } = useTranslation();
  const last = approvalEnds(activity).pop();
  if (!last || last.outcome === 'changes') return null;
  const round = t('conversation.approval.round', { round: last.round ?? 1 });
  const word =
    last.outcome === 'approved'
      ? t('conversation.approval.decided.approved')
      : last.outcome === 'rejected'
        ? t('conversation.approval.decided.rejected')
        : t('conversation.approval.decided.noReply');
  const rest =
    last.outcome === 'no_reply'
      ? t('conversation.approval.decided.notApproved')
      : [last.question, round].filter(Boolean).join(' · ');
  return (
    <div
      className={`${styles.decided} ${
        last.outcome === 'approved' ? styles.approved : styles.notApproved
      }`}
      data-testid="approval-decision"
      data-outcome={last.outcome}
    >
      {last.outcome === 'approved' ? (
        <Check size={14} aria-hidden />
      ) : (
        <X size={14} aria-hidden />
      )}
      <b>{word}</b>
      <span className={styles.muted}>· {rest}</span>
    </div>
  );
}
