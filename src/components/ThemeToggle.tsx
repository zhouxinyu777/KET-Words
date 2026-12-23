import { Moon, Sun } from 'lucide-react';
import { usePreferences } from '../context/PreferencesContext';
import { useI18n } from '../i18n/I18nContext';

interface ThemeToggleProps {
  /** Plain icon styling is used inside toolbars; elsewhere it gets a surface. */
  plain?: boolean;
  className?: string;
}

/** Sun/moon switch between the default dark UI and the Test-Focus-style light UI. */
export function ThemeToggle({ plain = false, className = '' }: ThemeToggleProps) {
  const { theme, toggleTheme } = usePreferences();
  const { m } = useI18n();
  const isLight = theme === 'light';
  const label = isLight ? m.common.switchToDark : m.common.switchToLight;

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
