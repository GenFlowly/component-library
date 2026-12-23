import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PillButton from '../PillButton/PillButton';
import IconButton from '../IconButton/IconButton';
import { ICONS } from '../../../constants/icons';
import styles from './Toast.module.scss';

export interface ToastAction {
  label: string;
  onClick: () => void;
  /** The accent button: the step the toast suggests. */
  primary?: boolean;
}

export interface ToastMessage {
  id: string;
  message: string;
  duration?: number;
  /** Buttons under the message; each closes the toast after its own click. */
  actions?: ToastAction[];
  /** No timer: the toast stays, with a close button, until it's acted on. */
  sticky?: boolean;
  /**
   * A bar under the message: how far something is, from 0 to 1, or null for
   * a bar that moves on its own while the whole isn't known.
   */
  progress?: number | null;
}

/**
 * Fixed-position wrapper that stacks toasts; hosts the module's
 * toastContainer class so consumers don't need access to the stylesheet.
 */
export const ToastContainer: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => <div className={styles.toastContainer}>{children}</div>;

interface ToastProps {
  toast: ToastMessage;
  onRemove: (id: string) => void;
  'data-testid'?: string;
}

export const Toast: React.FC<ToastProps> = ({
  toast,
  onRemove,
  'data-testid': testId,
}) => {
  const { t } = useTranslation();
  const [isExiting, setIsExiting] = useState(false);
  const actions = toast.actions ?? [];
  const actionable =
    toast.sticky || actions.length > 0 || toast.progress !== undefined;
  const progress =
    toast.progress === undefined
      ? undefined
      : toast.progress === null
        ? null
        : Math.min(1, Math.max(0, toast.progress));

  useEffect(() => {
    if (toast.sticky) return undefined;
    const duration = toast.duration || 3000;

    const timer = setTimeout(() => {
      setIsExiting(true);
    }, duration);

    return () => clearTimeout(timer);
  }, [toast.duration, toast.sticky]);

  // Wait for exit animation to finish before removing from DOM
  useEffect(() => {
    if (isExiting) {
      const timer = setTimeout(() => {
        onRemove(toast.id);
      }, 300); // Match animation duration
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isExiting, onRemove, toast.id]);

  return (
    <div
      className={`${styles.toast} ${actionable ? styles.actionable : ''} ${isExiting ? styles.exiting : ''}`}
      role="status"
      aria-live="polite"
      data-testid={testId}
    >
      {actionable ? (
        <span className={styles.message}>{toast.message}</span>
      ) : (
        toast.message
      )}
      {toast.sticky && (
        <IconButton
          icon={ICONS.CLOSE}
          label={t('common.toast.close')}
          size="sm"
          hideTooltip
          className={styles.close}
          onClick={() => onRemove(toast.id)}
          data-testid={testId ? `${testId}-close` : undefined}
        />
      )}
      {progress !== undefined && (
        <div
          className={`${styles.progress} ${progress === null ? styles.indeterminate : ''}`}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={
            progress === null ? undefined : Math.round(progress * 100)
          }
        >
          <div
            className={styles.progressBar}
            style={
              progress === null ? undefined : { width: `${progress * 100}%` }
            }
          />
        </div>
      )}
      {actions.length > 0 && (
        <div className={styles.actions}>
          {actions.map(action => (
            <PillButton
              key={action.label}
              label={action.label}
              size="sm"
              variant={action.primary ? 'primary' : 'secondary'}
              className={action.primary ? '' : styles.quietAction}
              onClick={() => {
                action.onClick();
                onRemove(toast.id);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
