import React from 'react';
import styles from './VariableTag.module.scss';
import { Icon } from '../../common/Icon/Icon';
import { ICONS } from '../../../constants/icons';

/** The run's own values (the person's question, today's date). */
export const BUILTIN_SOURCE = 'BUILTIN';
const BUILTIN_COLOR = 'var(--color-success)';

/** The icon of the step type that writes a value. */
export function tagIconOf(sourceType: string): string {
  switch (sourceType) {
    case BUILTIN_SOURCE:
      return ICONS.SEND;
    case 'MEMORY':
      return ICONS.BRAIN;
    case 'HUMAN_INPUT':
    case 'APPROVAL':
      return ICONS.USER_CIRCLE;
    case 'FOR_EACH':
    case 'LOOP':
      return ICONS.REFRESH_ICON;
    case 'PARALLEL':
      return ICONS.GIT_FORK;
    default:
      return ICONS.DOCUMENT;
  }
}

export function tagColorOf(
  sourceType: string,
  colorOfType: (nodeType: string) => string | undefined
): string | undefined {
  return sourceType === BUILTIN_SOURCE
    ? BUILTIN_COLOR
    : colorOfType(sourceType);
}

export interface VariableTagProps {
  label: string;
  sourceType: string;
  color?: string;
  /** The step can't read it: error colour, and `errorText` as the hint. */
  error?: boolean;
  errorText?: string;
  /** Shown but not usable here (a later step's value). */
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
  'data-testid'?: string;
}

/** A value as a tag: the writing step's icon and colour, and a plain name. */
export default function VariableTag({
  label,
  sourceType,
  color,
  error = false,
  errorText,
  disabled = false,
  onClick,
  title,
  'data-testid': testId,
}: VariableTagProps): React.ReactElement {
  const className = `${styles.tag} ${error ? styles.error : ''} ${
    disabled ? styles.disabled : ''
  }`;
  const style = color
    ? ({ '--tag-color': color } as React.CSSProperties)
    : undefined;
  const content = (
    <>
      <span className={styles.icon} aria-hidden="true">
        <Icon src={tagIconOf(sourceType)} size={10} />
      </span>
      <span className={styles.label}>{label}</span>
    </>
  );
  return onClick ? (
    <button
      type="button"
      className={className}
      style={style}
      disabled={disabled}
      title={error ? errorText : title}
      onClick={onClick}
      data-testid={testId}
    >
      {content}
    </button>
  ) : (
    <span
      className={className}
      style={style}
      title={error ? errorText : title}
      data-testid={testId}
    >
      {content}
    </span>
  );
}
