import { useEffect, useState } from 'react';
import { useMutationState } from '@tanstack/react-query';

/** How long a save keeps the switcher off: longer than the API takes to answer or give up. */
const SAVE_WAIT_MS = 30_000;

/**
 * Whether a save is under way. It belongs to the context on screen, and its page has to
 * stay to tell how it ended. One that is never answered counts only for SAVE_WAIT_MS.
 */
export function useSaving(): boolean {
  // When the newest save under way began; 0 when there is none. An older one that hangs
  // must not use up the time of the next.
  const newest = Math.max(
    0,
    ...useMutationState({ filters: { status: 'pending' }, select: (m) => m.state.submittedAt }),
  );
  const [gaveUpOn, setGaveUpOn] = useState(0);
  useEffect(() => {
    if (newest === 0) return;
    const timer = setTimeout(() => setGaveUpOn(newest), newest + SAVE_WAIT_MS - Date.now());
    return () => clearTimeout(timer);
  }, [newest]);
  return newest > gaveUpOn;
}
