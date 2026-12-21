import { Moon, Sun } from 'lucide-react';
import { usePreferences } from '../context/PreferencesContext';

interface ThemeToggleProps {
  /** Plain icon styling is used inside toolbars; elsewhere it gets a surface. */
  plain?: boolean;
  className?: string;
}

/** Sun/moon switch between the default dark UI and the Qwerty-style light UI. */
export function ThemeToggle({ plain = false, className = '' }: ThemeToggleProps) {
  const { theme, toggleTheme } = usePreferences();
  const isLight = theme === 'light';
  const label = isLight ? 'Switch to dark mode' : 'Switch to light mode';

  return (
    <button
      type="button"
      className={`icon-button theme-toggle${plain ? ' theme-toggle--plain' : ''}${
        className ? ` ${className}` : ''
      }`}
      aria-label={label}
      title={label}
      onClick={toggleTheme}
    >
      {isLight ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
    </button>
  );
}