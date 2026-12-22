import { useEffect, useState } from 'react';

/**
 * Returns the current date and refreshes it on a fixed interval.
 * Used by the shell and the Clock feature so each can refresh at its own pace.
 */
export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);

  return now;
}
