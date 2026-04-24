// ===== SOCKET.IO RATE LIMITING WITH RATE-LIMITER-FLEXIBLE =====
// High-performance rate limiting optimized for 5000+ users
const { RateLimiterMemory } = require('rate-limiter-flexible');

class SocketIORateLimiter {
  constructor() {
    // Create rate limiters for different event types
    // Each rate limiter handles a specific event type efficiently
    this.limiters = {};
    this.userLimits = {}; // Cache of { userId: { eventName: remaining } }
    this.cleanupInterval = 120 * 1000; // 2 minutes
    this.startCleanup();
  }

  /**
   * Get or create a rate limiter for an event type
   */
  getLimiter(eventName, pointsPerMinute) {
    const limiterKey = `${eventName}_${pointsPerMinute}`;
    
    if (!this.limiters[limiterKey]) {
      this.limiters[limiterKey] = new RateLimiterMemory({
        points: pointsPerMinute, // Number of points per window
        duration: 60, // Window duration in seconds
        blockDurationMs: 60000, // Block duration if exceeded
        keyPrefix: `socket_io_${eventName}` // Unique prefix
      });
    }
    
    return this.limiters[limiterKey];
  }

  /**
   * Check if an event should be rate limited
   * Optimized for high throughput with 5000+ users
   * @param {string} userId - User ID
   * @param {string} eventName - Event name (e.g., 'send_message')
   * @param {number} maxPerMinute - Max events per minute
   * @returns {boolean} true if rate limited, false if allowed
   */
  checkLimit(userId, eventName, maxPerMinute = 30) {
    if (!userId) return true; // Unauthorized users are rate limited

    try {
      const limiter = this.getLimiter(eventName, maxPerMinute);
      const key = `${userId}:${eventName}`;
      
      // Consume a point from the rate limiter
      const res = limiter.consume(key, 1);
      
      // Update cache
      if (!this.userLimits[userId]) {
        this.userLimits[userId] = {};
      }
      this.userLimits[userId][eventName] = res.remainingPoints;
      
      return false; // Not rate limited
    } catch (err) {
      // If rate limit exceeded, error is thrown
      if (err.isFirstInDuration !== undefined) {
        // Rate limited
        return true;
      }
      // On other errors, allow to prevent system disruption
      console.error(`[RateLimiter] Error checking limit for ${userId}:${eventName}`, err.message);
      return false;
    }
  }

  /**
   * Get remaining quota for a user/event
   * Fast lookup from cache
   */
  getRemaining(userId, eventName, maxPerMinute = 30) {
    if (!userId || !this.userLimits[userId] || !(eventName in this.userLimits[userId])) {
      return maxPerMinute;
    }

    return Math.max(0, this.userLimits[userId][eventName]);
  }

  /**
   * Cleanup old cache entries periodically
   * Prevents memory bloat for long-running servers
   */
  startCleanup() {
    setInterval(() => {
      // Clear old user cache entries every 2 minutes to prevent memory bloat
      const keys = Object.keys(this.userLimits);
      if (keys.length > 10000) {
        // If cache grows too large, clear 30% of oldest entries
        const removeCount = Math.floor(keys.length * 0.3);
        const keysToRemove = keys.slice(0, removeCount);
        keysToRemove.forEach(key => delete this.userLimits[key]);
        console.log(`[RateLimiter] Cleaned up ${removeCount} old user cache entries`);
      }
    }, this.cleanupInterval);
  }

  /**
   * Get stats about current rate limiter state
   * Useful for monitoring large deployments
   */
  getStats() {
    return {
      activeLimiters: Object.keys(this.limiters).length,
      cachedUsers: Object.keys(this.userLimits).length,
      limiters: Object.keys(this.limiters)
    };
  }
}

module.exports = new SocketIORateLimiter();
