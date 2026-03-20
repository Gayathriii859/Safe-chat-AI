/**
 * Search cache utility - caches profile search results with TTL
 * Reduces unnecessary backend requests during active searching
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number; // TTL in milliseconds
}

interface SearchCacheConfig {
  maxSize?: number;
  defaultTTL?: number; // Default TTL in milliseconds (default: 5 minutes)
}

export class SearchCache<T> {
  private cache: Map<string, CacheEntry<T>> = new Map();
  private maxSize: number;
  private defaultTTL: number;

  constructor(config: SearchCacheConfig = {}) {
    this.maxSize = config.maxSize || 50;
    this.defaultTTL = config.defaultTTL || 5 * 60 * 1000; // 5 minutes
  }

  /**
   * Get cached data if available and not expired
   */
  get(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    const isExpired = Date.now() - entry.timestamp > entry.ttl;
    if (isExpired) {
      this.cache.delete(key);
      return null;
    }

    return entry.data;
  }

  /**
   * Set cache entry with optional TTL
   */
  set(key: string, data: T, ttl?: number): void {
    // Remove oldest entry if cache is full
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }

    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl: ttl || this.defaultTTL
    });
  }

  /**
   * Clear specific cache entry
   */
  delete(key: string): void {
    this.cache.delete(key);
  }

  /**
   * Clear all cache
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get cache statistics
   */
  getStats() {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      entries: Array.from(this.cache.entries()).map(([key, entry]) => ({
        key,
        age: Date.now() - entry.timestamp,
        ttl: entry.ttl,
        expired: Date.now() - entry.timestamp > entry.ttl
      }))
    };
  }
}

// Export singleton instance for profile search
export const profileSearchCache = new SearchCache<any[]>({
  maxSize: 50,
  defaultTTL: 5 * 60 * 1000 // 5 minutes
});

/**
 * Normalize search query for consistent cache keys
 */
export const normalizeSearchQuery = (query: string): string => {
  return (query || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
};
