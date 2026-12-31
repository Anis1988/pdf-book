/**
 * Memory-bounded LRU cache for rendered page object URLs.
 * Automatically revokes blob: URLs on eviction so 1,000+ page PDFs stay low-RAM.
 */
export class PageRenderCache {
  private readonly maxEntries: number;
  private readonly cache = new Map<string, string>();
  private readonly inflight = new Map<string, Promise<string>>();

  constructor(maxEntries = 36) {
    this.maxEntries = maxEntries;
  }

  get(key: string): string | undefined {
    const val = this.cache.get(key);
    if (val !== undefined) {
      // Refresh LRU position
      this.cache.delete(key);
      this.cache.set(key, val);
    }
    return val;
  }

  async getOrCompute(key: string, compute: () => Promise<string>): Promise<string> {
    const existing = this.get(key);
    if (existing !== undefined) {
      return existing;
    }

    const pending = this.inflight.get(key);
    if (pending) {
      return pending;
    }

    const promise = compute()
      .then((url) => {
        this.set(key, url);
        return url;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  set(key: string, url: string): void {
    if (this.cache.has(key)) {
      const old = this.cache.get(key);
      if (old && old !== url && old.startsWith('blob:')) {
        URL.revokeObjectURL(old);
      }
      this.cache.delete(key);
    }

    this.cache.set(key, url);

    while (this.cache.size > this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestVal = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (oldestVal && oldestVal.startsWith('blob:')) {
        URL.revokeObjectURL(oldestVal);
      }
    }
  }

  clear(): void {
    for (const url of this.cache.values()) {
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    }
    this.cache.clear();
    this.inflight.clear();
  }
}
