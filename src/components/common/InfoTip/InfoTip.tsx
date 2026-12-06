import React from 'react';
import Tooltip from '../Tooltip/Tooltip';
import { Icon } from '../Icon/Icon';
import { ICONS } from '../../../constants/icons';
import styles from './InfoTip.module.scss';

interface InfoTipProps {
  /** The explanation, shown on hover or focus; a click or tap keeps it open. */
  text: string;
  /**
   * The icon sits inside a button (a palette tile), so it can't be a button of
   * its own: it shows on hover and its text is part of the button's name.
   */
  inButton?: boolean;
  className?: string;
  'data-testid'?: string;
}

/** An (i) beside a label whose explanation shows in a tooltip. */
export default function InfoTip({
  text,
  inButton = false,
  className = '',
  'data-testid': testId,
}: InfoTipProps) {
  const icon = <Icon src={ICONS.INFO} size={13} />;
  return (
    <Tooltip
      content={text}
      as="span"
      position="top"
      prefer="vertical"
      openOnClick={!inButton}
      className={`${styles.tip} ${className}`}
      data-testid={testId}
    >
      {inButton ? (
        <span
          role="img"
          aria-label={text}
          className={styles.icon}
          data-testid={testId && `${testId}-icon`}
        >
          {icon}
        </span>
      ) : (
        <button
          type="button"
          aria-label={text}
          className={styles.icon}
          data-testid={testId && `${testId}-icon`}
        >
          {icon}
        </button>
      )}
    </Tooltip>
  );
}
