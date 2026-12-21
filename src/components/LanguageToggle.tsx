import { Languages } from 'lucide-react';
import { useI18n, type Language } from '../i18n/I18nContext';

const OPTIONS: ReadonlyArray<{ code: Language; label: string; lang: string }> = [
  { code: 'en', label: 'EN', lang: 'en' },
  { code: 'zh', label: '中文', lang: 'zh-CN' },
];

interface LanguageToggleProps {
  className?: string;
}

/**
 * Global language switch (EN / 中文). The active option is announced with
 * aria-pressed; choosing one updates every consumer without a page reload.
 */
export function LanguageToggle({ className = '' }: LanguageToggleProps) {
  const { language, setLanguage, m } = useI18n();

  return (
    <div
      className={`language-switch${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={m.common.language}
    >
      <Languages className="language-switch__icon" size={14} aria-hidden="true" />
      {OPTIONS.map((option) => (
        <button
          key={option.code}
          type="button"
          lang={option.lang}
          className={`language-switch__button${language === option.code ? ' is-active' : ''}`}
          aria-pressed={language === option.code}
          onClick={() => setLanguage(option.code)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
