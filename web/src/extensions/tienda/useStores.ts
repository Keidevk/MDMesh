import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from '@mdmesh/console';
import { listStores, messageOf, type Store } from './api';

export interface StoreSelection {
  /** null while loading; [] when the account has no shops yet. */
  stores: Store[] | null;
  storeId: number | null;
  selected: Store | null;
  error: string | null;
  reload: () => void;
  selectStore: (id: number) => void;
}

/**
 * The shop a page works in: `?store=` wins when it names a real shop, else the first shop. Kept in the URL so links
 * between pages (inventory, clients, statistics) stay on the same shop.
 */
export function useStores(): StoreSelection {
  const [params, setParams] = useSearchParams();
  const urlStore = params.get('store');
  const requested = urlStore != null && urlStore !== '' ? Number(urlStore) : null;

  const [stores, setStores] = useState<Store[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    setError(null);
    listStores()
      .then((rows) => {
        if (alive) setStores(rows ?? []);
      })
      .catch((e) => {
        if (!alive) return;
        setStores([]);
        setError(messageOf(e));
      });
    return () => {
      alive = false;
    };
  }, [version]);

  const storeId = useMemo(() => {
    if (!stores || stores.length === 0) return null;
    if (requested != null && stores.some((s) => s.id === requested)) return requested;
    return stores[0].id;
  }, [stores, requested]);

  useEffect(() => {
    if (!stores || storeId == null || requested === storeId) return;
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set('store', String(storeId));
        return next;
      },
      { replace: true },
    );
  }, [stores, storeId, requested, setParams]);

  const selectStore = useCallback(
    (id: number) =>
      setParams((p) => {
        const next = new URLSearchParams(p);
        next.set('store', String(id));
        return next;
      }),
    [setParams],
  );

  const selected = stores?.find((s) => s.id === storeId) ?? null;

  return { stores, storeId, selected, error, reload, selectStore };
}
