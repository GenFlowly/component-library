import React from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../Icon/Icon';
import { ICONS } from '../../../constants/icons';
import styles from './MobileMenu.module.scss';

export interface MobileMenuAction {
  label: string;
  onClick: () => void;
  'data-testid'?: string;
}

export interface MobileMenuProps {
  /**
   * Accessible name of the menu (e.g. "History", "Saved Notes"). The top bar
   * shows no visible title.
   */
  title?: string;
  /** The page's create action: a floating + at the bottom right, over the content. */
  action?: MobileMenuAction;
  /** Opens the app-wide menu, which the consuming app owns. */
  onOpenAppMenu: () => void;
  /** Page-context content (conversation history, saved notes, ...). */
  children: React.ReactNode;
  /** Escape leaves the menu; picking a row is the usual way out, there is no close button. */
  onClose?: () => void;
  'data-testid'?: string;
}

/**
 * 📱 Full-width mobile menu of a page's context (history, saved notes, ...).
 * Its hamburger leads to the app-wide menu; a pick in the content leads to
 * the page. The page's create action floats at the bottom right.
 */
export default function MobileMenu({
  title,
  action,
  onOpenAppMenu,
  children,
  onClose,
  'data-testid': testId,
}: MobileMenuProps): React.ReactElement {
  const { t } = useTranslation();

  return (
    <div
      className={styles.mobileMenu}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId || 'mobile-menu'}
      onKeyDown={event => {
        if (event.key === 'Escape' && onClose) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className={styles.header}>
        <button
          onClick={onOpenAppMenu}
          className={styles.iconButton}
          aria-label={t('layout.mobileMenu.menu')}
          data-testid="mobile-menu-app-toggle"
        >
          <Icon src={ICONS.MENU} size={20} />
        </button>
      </div>

      <div className={styles.content} data-testid="mobile-menu-content">
        {children}
      </div>

      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className={styles.fab}
          aria-label={action.label}
          data-testid={action['data-testid'] || 'mobile-menu-action'}
        >
          <Icon src={ICONS.PLUS} size={26} />
        </button>
      )}
    </div>
  );
}
