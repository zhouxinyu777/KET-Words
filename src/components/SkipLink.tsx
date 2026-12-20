import type { MouseEvent } from 'react';

/** Keyboard-first jump link shared by the app shell, quiz shell, and auth screens. */
export function SkipLink() {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  return (
    <a className="skip-link" href="#main-content" onClick={handleClick}>
      Skip to content
    </a>
  );
}
