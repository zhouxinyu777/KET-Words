import { useEffect, useState } from 'react';

function readHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/** True while the tab is hidden; used to pause ambient motion/audio. */
export function usePageHidden(): boolean {
  const [hidden, setHidden] = useState<boolean>(readHidden);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const update = () => setHidden(readHidden());
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  return hidden;
}
