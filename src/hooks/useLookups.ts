import { useEffect, useState } from 'react';
import { dprApi } from '../api/dprApi';
import { FALLBACK_LOOKUPS, type Lookups } from '../lovs';

const bySortOrder = (lookups: Lookups): Lookups => {
  const sort = <T extends { sort_order?: number; display_value: string }>(items: T[]) =>
    [...items].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.display_value.localeCompare(b.display_value));
  return {
    requester_types: sort(lookups.requester_types ?? []),
    right_types: sort(lookups.right_types ?? []),
    requester_relations: sort(lookups.requester_relations ?? []),
    nominee_relationships: sort(lookups.nominee_relationships ?? []),
  };
};

export function useLookups() {
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);
  useEffect(() => {
    let cancelled = false;
    dprApi
      .getLookups()
      .then((data) => !cancelled && setLookups(bySortOrder(data)))
      .catch(() => {
        if (cancelled) return;
        setLookups(FALLBACK_LOOKUPS);
        setUsedFallback(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return { lookups, usedFallback };
}
