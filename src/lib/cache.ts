const CACHE_PREFIX = 'talabati_cache_v1_';

interface CacheEntry<T> {
  data: T;
  ts: number;
  ttlMs: number;
}

export function cacheSet<T>(key: string, data: T, ttlMs = 1000 * 60 * 10): void {
  try {
    const entry: CacheEntry<T> = { data, ts: Date.now(), ttlMs };
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore quota errors on tight mobile storage
  }
}

export function cacheGet<T>(key: string): { data: T | null; isStale: boolean } {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return { data: null, isStale: true };
    const entry = JSON.parse(raw) as CacheEntry<T>;
    const isStale = Date.now() - entry.ts > entry.ttlMs;
    return { data: entry.data, isStale };
  } catch {
    return { data: null, isStale: true };
  }
}

export function cacheRemove(key: string): void {
  try {
    localStorage.removeItem(CACHE_PREFIX + key);
  } catch {
    // noop
  }
}

export async function staleWhileRevalidate<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs = 1000 * 60 * 5,
  onFresh?: (data: T) => void
): Promise<T> {
  const { data: cached, isStale } = cacheGet<T>(key);
  if (cached !== null) {
    if (isStale) {
      fetcher()
        .then((fresh) => {
          cacheSet(key, fresh, ttlMs);
          onFresh?.(fresh);
        })
        .catch(() => {
          // Keep serving stale cache when offline
        });
    }
    return cached;
  }
  const fresh = await fetcher();
  cacheSet(key, fresh, ttlMs);
  return fresh;
}
