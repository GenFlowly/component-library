import React from 'react';
import styles from './VersionModeRadios.module.scss';

export interface VersionModeRadiosLabels {
  followLatest: string;
  pinToVersion: string;
  /** Accessible name of the pinned version's number field. */
  versionField?: string;
}

export const DEFAULT_VERSION_MODE_LABELS: VersionModeRadiosLabels = {
  followLatest: 'Follow latest version',
  pinToVersion: 'Pin to version',
};

export interface VersionModeRadiosProps {
  /** The pinned version, or null to follow the latest. */
  version: number | null;
  /** The version Pin to version starts at. @default 1 */
  latestVersion?: number | null;
  /** The highest version the number field takes, when the host knows it. */
  maxVersion?: number | null;
  /** Null to follow the latest, else the version to pin (1 or more). */
  onChange: (version: number | null) => void;
  /** The radio group's name, unique on the page. */
  name: string;
  disabled?: boolean;
  /**
   * 'column' stacks the two choices, as in the agent editor's step settings;
   * 'row' puts them side by side and wraps when there's no room.
   * @default 'column'
   */
  direction?: 'column' | 'row';
  labels?: Partial<VersionModeRadiosLabels>;
  /**
   * Base test id: the radios get `-follow-latest` and `-pin-version`, the
   * pinned number field `-version-input`.
   */
  'data-testid'?: string;
}

/**
 * Follow latest version / Pin to version, with the pinned version's number
 * field: how a reference to a versioned item (an agent step's instruction, a
 * part in an instruction) picks the version it runs on.
 */
export default function VersionModeRadios({
  version,
  latestVersion,
  maxVersion,
  onChange,
  name,
  disabled = false,
  direction = 'column',
  labels,
  'data-testid': testId,
}: VersionModeRadiosProps): React.ReactElement {
  const strings = { ...DEFAULT_VERSION_MODE_LABELS, ...labels };
  const max = maxVersion ?? undefined;
  const clamp = (value: number) =>
    Math.max(1, max === undefined ? value : Math.min(value, max));
  const id = (suffix: string) => (testId ? `${testId}-${suffix}` : undefined);
  return (
    <div
      className={[
        styles.versionMode,
        direction === 'row' && styles.row,
        disabled && styles.disabled,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <label className={styles.radioLabel}>
        <input
          type="radio"
          name={name}
          checked={version === null}
          disabled={disabled}
          onChange={() => onChange(null)}
          data-testid={id('follow-latest')}
        />
        {strings.followLatest}
      </label>
      <label className={styles.radioLabel}>
        <input
          type="radio"
          name={name}
          checked={version !== null}
          disabled={disabled}
          onChange={() => onChange(latestVersion ?? 1)}
          data-testid={id('pin-version')}
        />
        {strings.pinToVersion}
        {version !== null && (
          <input
            className={styles.versionInput}
            type="number"
            min={1}
            max={max}
            value={version}
            disabled={disabled}
            aria-label={strings.versionField}
            onChange={e => onChange(clamp(Number(e.target.value) || 1))}
            data-testid={id('version-input')}
          />
        )}
      </label>
    </div>
  );
}
