import React, { ReactNode } from 'react';
import styles from './ApprovalSettings.module.scss';
import {
  ApprovalSettingsValue,
  DEFAULT_APPROVAL_QUESTION,
  MAX_APPROVAL_ROUNDS,
} from './approvalModel';

export interface ApprovalLabels {
  show: string;
  showHint: string;
  pickShow: string;
  noShow: string;
  question: string;
  sendBack: string;
  sendBackHint: string;
  nowhere: string;
  nowhereHint: string;
  rounds: string;
  saves: string;
}

export const DEFAULT_APPROVAL_LABELS: ApprovalLabels = {
  show: 'Show',
  showHint: 'The person reads this in the chat, exactly as the step wrote it.',
  pickShow: 'Pick a step…',
  noShow: 'Add a step that writes a response before this one.',
  question: 'Question',
  sendBack: 'Send back to',
  sendBackHint:
    '{name} gets its last response and the person’s note, and writes a new one.',
  nowhere: 'Nowhere',
  nowhereHint: 'The person can approve or reject, not ask for changes.',
  rounds: 'Rounds',
  saves: 'Saves',
};

export interface ApprovalStepChoice {
  id: string;
  name: string;
}

export interface ApprovalSettingsProps {
  value: ApprovalSettingsValue;
  onChange: (value: ApprovalSettingsValue) => void;
  /** Earlier steps that write a response, top to bottom. */
  showChoices: ApprovalStepChoice[];
  /** Earlier LLM steps the step can send back to, given the step it shows. */
  sendBackChoicesFor: (show: string) => ApprovalStepChoice[];
  /** Edits the question; a plain text field when absent. */
  questionField?: ReactNode;
  /** The values the step writes, drawn as the editor's variable tags. */
  saves?: ReactNode;
  readOnly?: boolean;
  labels?: Partial<ApprovalLabels>;
  'data-testid'?: string;
}

/** An Approval step's settings: what it shows, what it asks, where Ask for changes goes, and how many rounds. */
export default function ApprovalSettings({
  value,
  onChange,
  showChoices,
  sendBackChoicesFor,
  questionField,
  saves,
  readOnly = false,
  labels: labelsProp,
  'data-testid': testId = 'approval',
}: ApprovalSettingsProps): React.ReactElement {
  const labels = { ...DEFAULT_APPROVAL_LABELS, ...labelsProp };
  const sendBackChoices = sendBackChoicesFor(value.show);
  const nameOf = (id: string, choices: ApprovalStepChoice[]) =>
    choices.find(c => c.id === id)?.name ?? id;

  const pickShow = (show: string) => {
    const next = sendBackChoicesFor(show);
    const sendBack = next.some(c => c.id === value.sendBack)
      ? value.sendBack
      : (next.find(c => c.id === show)?.id ?? '');
    onChange({ ...value, show, sendBack });
  };

  return (
    <div className={styles.approval} data-testid={testId}>
      <label className={styles.field}>
        <span className={styles.label}>{labels.show}</span>
        <select
          className={styles.select}
          value={value.show}
          disabled={readOnly}
          onChange={e => pickShow(e.target.value)}
          data-testid={`${testId}-show`}
        >
          <option value="" disabled>
            {labels.pickShow}
          </option>
          {value.show && !showChoices.some(c => c.id === value.show) && (
            <option value={value.show}>{value.show}</option>
          )}
          {showChoices.map(c => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <span className={styles.hint}>
          {showChoices.length > 0 ? labels.showHint : labels.noShow}
        </span>
      </label>

      {questionField ?? (
        <label className={styles.field}>
          <span className={styles.label}>{labels.question}</span>
          <input
            className={styles.input}
            value={value.question}
            disabled={readOnly}
            placeholder={DEFAULT_APPROVAL_QUESTION}
            onChange={e => onChange({ ...value, question: e.target.value })}
            data-testid={`${testId}-question`}
          />
        </label>
      )}

      <div className={styles.row}>
        <label className={styles.field}>
          <span className={styles.label}>{labels.sendBack}</span>
          <select
            className={styles.select}
            value={value.sendBack}
            disabled={readOnly}
            onChange={e => onChange({ ...value, sendBack: e.target.value })}
            data-testid={`${testId}-send-back`}
          >
            <option value="">{labels.nowhere}</option>
            {value.sendBack &&
              !sendBackChoices.some(c => c.id === value.sendBack) && (
                <option value={value.sendBack}>{value.sendBack}</option>
              )}
            {sendBackChoices.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span
            className={styles.hint}
            data-testid={`${testId}-send-back-hint`}
          >
            {value.sendBack
              ? labels.sendBackHint.replace(
                  '{name}',
                  nameOf(value.sendBack, sendBackChoices)
                )
              : labels.nowhereHint}
          </span>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{labels.rounds}</span>
          <select
            className={styles.select}
            value={value.rounds}
            disabled={readOnly || !value.sendBack}
            onChange={e =>
              onChange({ ...value, rounds: Number(e.target.value) })
            }
            data-testid={`${testId}-rounds`}
          >
            {Array.from({ length: MAX_APPROVAL_ROUNDS }, (_, i) => i + 1).map(
              n => (
                <option key={n} value={n}>
                  {n}
                </option>
              )
            )}
          </select>
        </label>
      </div>

      {saves && (
        <div className={styles.saves} data-testid={`${testId}-saves`}>
          <span>{labels.saves}</span>
          {saves}
        </div>
      )}
    </div>
  );
}
