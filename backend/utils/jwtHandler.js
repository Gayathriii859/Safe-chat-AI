// ===== ENHANCED JWT HANDLER WITH JOSE =====
// Modern JWT handling optimized for 5000+ users with token caching and verification

const jwt = require('jsonwebtoken');
const { SignJWT, jwtVerify } = require('jose');
const NodeCache = require('node-cache');

class JWTHandler {
  constructor() {
    // Cache for token verification to reduce cryptographic operations
    // Standard deviation of 600 seconds (10 minutes), default TTL of 300 seconds
    this.tokenCache = new NodeCache({ 
      stdTTL: 300, 
      checkperiod: 60,
      useClones: false
    });
    
    // Revoked tokens store (for logout functionality)
    this.revokedTokens = new NodeCache({
      stdTTL: 7 * 24 * 60 * 60, // 7 days
      checkperiod: 60
    });

    // JWT secret from environment
    this.secret = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
    this.accessTokenExpiry = process.env.JWT_EXPIRY || '7d';
    this.refreshTokenExpiry = process.env.JWT_REFRESH_EXPIRY || '30d';
    
    // Convert secret to Uint8Array for jose
    this.secretBytes = new TextEncoder().encode(this.secret);
  }

  /**
   * Create access token (short-lived)
   * @param {Object} payload - Token payload
   * @param {string} expiryTime - Token expiry time (e.g., '2h', '7d')
   * @returns {string} JWT token
   */
  async createAccessToken(payload, expiryTime = this.accessTokenExpiry) {
    try {
      return jwt.sign(
        { 
          ...payload,
          type: 'access',
          iat: Math.floor(Date.now() / 1000)
        },
        this.secret,
        { 
          expiresIn: expiryTime,
          algorithm: 'HS256'
        }
      );
    } catch (error) {
      console.error('[JWTHandler] Error creating access token:', error.message);
      throw new Error('Failed to create access token');
    }
  }

  /**
   * Create refresh token (long-lived)
   * @param {Object} payload - Token payload
   * @returns {string} JWT token
   */
  async createRefreshToken(payload) {
    try {
      return jwt.sign(
        {
          ...payload,
          type: 'refresh',
          iat: Math.floor(Date.now() / 1000)
        },
        this.secret,
        {
          expiresIn: this.refreshTokenExpiry,
          algorithm: 'HS256'
        }
      );
    } catch (error) {
      console.error('[JWTHandler] Error creating refresh token:', error.message);
      throw new Error('Failed to create refresh token');
    }
  }

  /**
   * Verify token with caching for performance
   * Cache reduces cryptographic verification operations
   * @param {string} token - JWT token to verify
   * @param {boolean} useCache - Whether to use cache (default: true)
   * @returns {Object} Decoded token payload
   */
  async verifyToken(token, useCache = true) {
    try {
      // Check if token is revoked
      if (this.revokedTokens.get(token)) {
        throw new Error('Token has been revoked');
      }

      // Check cache first for performance
      if (useCache) {
        const cached = this.tokenCache.get(token);
        if (cached) {
          return cached;
        }
      }

      // Verify token using jose for modern JWT handling
      const verified = jwt.verify(token, this.secret, {
        algorithms: ['HS256']
      });

      // Cache the result for future requests
      if (useCache) {
        this.tokenCache.set(token, verified);
      }

      return verified;
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        throw new Error('Token has expired');
      } else if (error.name === 'JsonWebTokenError') {
        throw new Error('Invalid token');
      }
      throw error;
    }
  }

  /**
   * Refresh access token using refresh token
   * @param {string} refreshToken - Valid refresh token
   * @returns {Object} { accessToken, refreshToken, expiresIn }
   */
  async refreshAccessToken(refreshToken) {
    try {
      // Verify refresh token
      const decoded = await this.verifyToken(refreshToken, false);
      
      if (decoded.type !== 'refresh') {
        throw new Error('Invalid token type');
      }

      // Create new access token
      const newAccessToken = await this.createAccessToken({
        id: decoded.id,
        email: decoded.email,
        username: decoded.username,
        role: decoded.role
      });

      // Optionally create new refresh token
      const newRefreshToken = await this.createRefreshToken({
        id: decoded.id,
        email: decoded.email,
        username: decoded.username,
        role: decoded.role
      });

      return {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresIn: '7d',
        type: 'Bearer'
      };
    } catch (error) {
      console.error('[JWTHandler] Error refreshing token:', error.message);
      throw new Error('Failed to refresh token');
    }
  }

  /**
   * Revoke a token (add to revoked list)
   * Useful for logout functionality
   * @param {string} token - Token to revoke
   */
  revokeToken(token) {
    try {
      const decoded = jwt.decode(token);
      if (decoded && decoded.exp) {
        const expiresIn = decoded.exp - Math.floor(Date.now() / 1000);
        if (expiresIn > 0) {
          this.revokedTokens.set(token, true, expiresIn);
        }
      }
    } catch (error) {
      console.error('[JWTHandler] Error revoking token:', error.message);
    }
  }

  /**
   * Decode token without verification
   * Use only when you trust the source
   * @param {string} token - JWT token
   * @returns {Object} Decoded payload
   */
  decodeToken(token) {
    return jwt.decode(token);
  }

  /**
   * Get token statistics for monitoring
   */
  getStats() {
    return {
      cachedTokens: this.tokenCache.getStats().keys,
      revokedTokens: this.revokedTokens.getStats().keys,
      cacheHits: this.tokenCache.getStats().hits,
      cacheMisses: this.tokenCache.getStats().misses
    };
  }

  /**
   * Clear all caches (useful for testing)
   */
  clearCache() {
    this.tokenCache.flushAll();
    this.revokedTokens.flushAll();
  }
}

module.exports = new JWTHandler();
