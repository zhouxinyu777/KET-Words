import type { MouseEvent } from 'react';
import { useI18n } from '../i18n/I18nContext';

/** Keyboard-first jump link shared by the app shell, quiz shell, and auth screens. */
export function SkipLink() {
  const { m } = useI18n();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  return (
    <a className="skip-link" href="#main-content" onClick={handleClick}>
      {m.common.skipToContent}
    </a>
  );
}
