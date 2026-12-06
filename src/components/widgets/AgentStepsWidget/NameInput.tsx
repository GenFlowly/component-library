import React from 'react';
import styles from './NameInput.module.scss';

interface NameInputProps {
  /** The name shown; a blank entry or Escape puts it back. */
  value: string;
  /** Called with the new name when the field loses focus or Enter is pressed. */
  onRename: (name: string) => void;
  /** The color of the step that writes the value, as its variable tags show it. */
  color?: string;
  maxLength?: number;
  'aria-label': string;
  'data-testid'?: string;
}

/** A value's name, renamed in place: Enter or leaving the field keeps it, Escape puts it back. */
export default function NameInput({
  value,
  onRename,
  color,
  maxLength,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: NameInputProps) {
  return (
    <input
      key={value}
      className={styles.name}
      style={color ? ({ '--name-color': color } as React.CSSProperties) : {}}
      defaultValue={value}
      maxLength={maxLength}
      aria-label={ariaLabel}
      onBlur={event => {
        const input = event.currentTarget;
        const name = input.value.trim();
        if (!name) input.value = value;
        else if (name !== value) onRename(name);
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          event.currentTarget.value = value;
          event.currentTarget.blur();
        }
      }}
      data-testid={testId}
    />
  );
}
