/**
 * A small in-memory cache: least recently used entries are dropped past `maxEntries`, and every
 * entry expires after `ttlMs`. It counts hits and misses so its hit rate can be reported.
 *
 * Entries live in this process only. That is enough for one server; with several processes each
 * keeps its own copy, which stays correct as long as keys change whenever the cached answer would
 * (see mergeCheckCache).
 */
export class LruCache<V> {
  private readonly entries = new Map<string, { value: V; expires: number }>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now
  ) {}

  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry || entry.expires <= this.now()) {
      if (entry) this.entries.delete(key);
      this.misses++;
      return undefined;
    }
    // Move to the back: Map keeps insertion order, so the front is the least recently used.
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.hits++;
    return entry.value;
  }

  set(key: string, value: V): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expires: this.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value as string);
      this.evictions++;
    }
  }

  clear(): void {
    this.entries.clear();
  }

  stats() {
    const lookups = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: lookups ? Math.round((this.hits / lookups) * 1000) / 1000 : 0,
      size: this.entries.size,
      evictions: this.evictions,
    };
  }

  resetStats(): void {
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }
}
