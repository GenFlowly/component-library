import React, { useEffect, useRef, useState } from 'react';

interface NumberInputProps {
  /** The stored number; undefined shows the field empty, with its placeholder. */
  value: number | undefined;
  /** Called with each number in range as it is typed, and undefined when the field is cleared. */
  onChange: (value: number | undefined) => void;
  /** The range; without one a side is open. */
  min?: number;
  max?: number;
  /** Whole numbers only. */
  integer?: boolean;
  step?: number | 'any';
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  readOnly?: boolean;
  'aria-label'?: string;
  'data-testid'?: string;
}

/**
 * A number setting held to its range. It keeps the text as typed while it has
 * focus and saves each number that fits; one out of range is brought into it
 * when the field is left, and clearing the field removes the setting.
 */
export default function NumberInput({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  integer = false,
  step,
  placeholder,
  className,
  disabled,
  readOnly,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: NumberInputProps) {
  const external = value === undefined ? '' : String(value);
  const [text, setText] = useState(external);
  const focused = useRef(false);
  // Only a typed value is brought into range: leaving a stored one untouched changes nothing.
  const typed = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(external);
  }, [external]);

  const fits = (n: number) =>
    Number.isFinite(n) &&
    n >= min &&
    n <= max &&
    (!integer || Number.isInteger(n));

  return (
    <input
      className={className}
      type="number"
      inputMode={integer ? 'numeric' : 'decimal'}
      min={Number.isFinite(min) ? min : undefined}
      max={Number.isFinite(max) ? max : undefined}
      step={step ?? (integer ? 1 : 'any')}
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      aria-label={ariaLabel}
      onFocus={() => {
        focused.current = true;
        typed.current = false;
      }}
      onChange={e => {
        typed.current = true;
        const next = e.target.value;
        setText(next);
        if (next.trim() === '') {
          if (value !== undefined) onChange(undefined);
          return;
        }
        const n = Number(next);
        if (fits(n) && n !== value) onChange(n);
      }}
      onBlur={() => {
        focused.current = false;
        const n = Number(text);
        if (typed.current && text.trim() !== '' && Number.isFinite(n)) {
          const whole = integer ? Math.round(n) : n;
          const kept = Math.min(max, Math.max(min, whole));
          if (kept !== value) onChange(kept);
          setText(String(kept));
        } else {
          setText(external);
        }
        typed.current = false;
      }}
      data-testid={testId}
    />
  );
}
