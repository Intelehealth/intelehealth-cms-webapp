import { useCallback, useEffect, useState } from 'react';
import { dprApi } from '../api/dprApi';
import type { LovItem } from '../lovs';

export function useApps(enabled: boolean) {
  const [apps, setApps] = useState<LovItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || apps) return;
    let cancelled = false;
    dprApi
      .getApps()
      .then((data) => !cancelled && setApps(data))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [enabled, apps, attempt]);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  return { apps, failed, retry };
}
