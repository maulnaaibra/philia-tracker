import { useEffect, useState } from 'react';

export const CATALOG_TOTAL = 3014;

type CatalogListener = () => void;

let cachedCatalog: unknown[] | null = null;
let inflightCatalogPromise: Promise<unknown[]> | null = null;
const listeners = new Set<CatalogListener>();

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  });
}

export function isCatalogLoaded(): boolean {
  return cachedCatalog !== null;
}

export function getCatalogSync<T = Record<string, unknown>>(): T[] | null {
  return cachedCatalog as T[] | null;
}

export function subscribeCatalogLoaded(listener: CatalogListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadCatalog<T = Record<string, unknown>>(): Promise<T[]> {
  if (cachedCatalog !== null) {
    return Promise.resolve(cachedCatalog as T[]);
  }
  if (!inflightCatalogPromise) {
    inflightCatalogPromise = import('../data/immersionCatalog.json')
      .then((mod) => {
        const list = (mod.default ?? mod) as unknown[];
        cachedCatalog = Array.isArray(list) ? list : [];
        notifyListeners();
        return cachedCatalog;
      })
      .catch((err) => {
        inflightCatalogPromise = null;
        throw err;
      });
  }
  return inflightCatalogPromise as Promise<T[]>;
}

export function useCatalog<T = Record<string, unknown>>(enabled = true): {
  items: T[];
  loading: boolean;
} {
  const [items, setItems] = useState<T[]>(() => getCatalogSync<T>() ?? []);
  const [loading, setLoading] = useState<boolean>(
    () => enabled && !isCatalogLoaded()
  );

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const sync = getCatalogSync<T>();
    if (sync !== null) {
      setItems(sync);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    void loadCatalog<T>()
      .then((loaded) => {
        if (!active) return;
        setItems(loaded);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return { items, loading };
}
