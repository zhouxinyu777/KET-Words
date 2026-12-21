import { useId } from 'react';

interface ToggleSwitchProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Accessible name when the visible label is abbreviated. */
  inputLabel?: string;
  className?: string;
}

/** A labelled switch row used by test setup and other settings surfaces. */
export function ToggleSwitch({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
  inputLabel,
  className = '',
}: ToggleSwitchProps) {
  const id = useId();

  return (
    <label className={`toggle-switch${className ? ` ${className}` : ''}`} htmlFor={id}>
      <span className="toggle-switch__copy">
        <span className="toggle-switch__label">{label}</span>
        {hint && <span className="toggle-switch__hint">{hint}</span>}
      </span>
      <span className="toggle-switch__control">
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="switch-input"
          aria-label={inputLabel ?? label}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
      </span>
    </label>
  );
}