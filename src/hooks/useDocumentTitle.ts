import { useEffect } from 'react';

/** Keeps the browser tab title in step with the current page. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · KET Words`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
