/**
 * MLModerator Service - Optimized Toxicity Analysis
 * Uses ensemble models and multiple fallback strategies
 */

const axios = require('axios');
const path = require('path');
const fs = require('fs');
const logger = require('../utils/logger');

class MLModerator {
  constructor(options = {}) {
    this.inferenceUrl = options.inferenceUrl || 'http://localhost:8001';
    this.timeout = options.timeout || 10000;
    this.cache = new Map();
    this.cacheMaxSize = 10000;
    this.initialized = false;
    
    logger.info('[MLModerator] Initialized - toxicity analysis service ready');
  }

  /**
   * Analyze text for toxicity
   * @param {string} text - Text to analyze
   * @returns {Promise<Object>} Analysis result
   */
  async analyzeText(text) {
    try {
      if (!text || typeof text !== 'string') {
        return this._safeResult(false, 0, 'safe', null);
      }

      const trimmed = text.trim().slice(0, 1000);
      const cacheKey = this._hashText(trimmed);

      // Check cache
      if (this.cache.has(cacheKey)) {
        return this.cache.get(cacheKey);
      }

      let result;

      // Try inference server first
      try {
        result = await this._analyzeViaServer(trimmed);
      } catch (error) {
        logger.warn('[MLModerator] Server analysis failed:', error.message);
        result = this._analyzeWithLexicon(trimmed);
      }

      // Cache result
      if (this.cache.size >= this.cacheMaxSize) {
        const firstKey = this.cache.keys().next().value;
        this.cache.delete(firstKey);
      }
      this.cache.set(cacheKey, result);

      return result;
    } catch (error) {
      logger.error('[MLModerator] Analysis error:', error);
      return this._safeResult(false, 0, 'safe', null);
    }
  }

  /**
   * Analyze via FastAPI inference server
   */
  async _analyzeViaServer(text) {
    try {
      const response = await axios.post(
        `${this.inferenceUrl}/predict`,
        { text },
        { timeout: this.timeout, validateStatus: (s) => s < 500 }
      );

      if (response.status === 200 && response.data) {
        const { toxic, confidence, toxicity_type } = response.data;
        const score = confidence || (toxic ? 0.75 : 0.25);
        const severity = this._getSeverity(score);

        return {
          isToxic: toxic || score > 0.5,
          score: Math.min(1, Math.max(0, parseFloat(score) || 0)),
          severity,
          type: toxicity_type || null,
          warning: this._generateWarning(toxic || score > 0.5, severity),
          confidence: Math.min(1, Math.max(0, confidence || 0.5)),
          models_used: ['inference_server'],
        };
      }

      // If status is not 200, fallback to lexicon
      logger.warn(`[Moderation] Server returned status ${response.status}, using fallback analysis`);
      return this._analyzeWithLexicon(text);
    } catch (error) {
      // Handle timeout and connection errors gracefully
      if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        logger.warn(`[Moderation] Local server unavailable: The operation was aborted due to timeout`, {
          timeout: this.timeout,
          url: this.inferenceUrl
        });
        logger.info('[Moderation] Using rule-based fallback analysis');
      } else if (error.code === 'ECONNREFUSED') {
        logger.warn(`[Moderation] Local server unavailable: Connection refused`, {
          url: this.inferenceUrl
        });
        logger.info('[Moderation] Using rule-based fallback analysis');
      } else {
        logger.error('[Moderation] Unexpected error during server analysis:', error.message);
      }
      // Always fallback to lexicon analysis on error
      return this._analyzeWithLexicon(text);
    }
  }

  /**
   * Fallback lexicon analyzer
   */
  _analyzeWithLexicon(text) {
    const lowerText = text.toLowerCase();
    const toxicWords = {
      high: [
        'hate',
        'kill',
        'death',
        'racist',
        'sexist',
        'nigger',
        'fag',
      ],
      medium: ['stupid', 'idiot', 'dumb', 'ugly', 'worthless', 'bully'],
      low: ['bad', 'gross', 'awful'],
    };

    let maxScore = 0;
    let detectedType = null;

    for (const [severity, words] of Object.entries(toxicWords)) {
      for (const word of words) {
        if (lowerText.includes(word)) {
          const score = severity === 'high' ? 0.8 : severity === 'medium' ? 0.6 : 0.3;
          if (score > maxScore) {
            maxScore = score;
            detectedType = severity === 'high' ? 'hate_speech' : 'offensive';
          }
        }
      }
    }

    const isToxic = maxScore > 0.5;
    const severity = this._getSeverity(maxScore);

    return {
      isToxic,
      score: parseFloat(maxScore.toFixed(4)),
      severity,
      type: detectedType,
      warning: this._generateWarning(isToxic, severity),
      confidence: 0.6,
      models_used: ['lexicon_fallback'],
    };
  }

  /**
   * Determine severity from score
   */
  _getSeverity(score) {
    if (score < 0.3) return 'safe';
    if (score < 0.5) return 'low';
    if (score < 0.75) return 'medium';
    return 'high';
  }

  /**
   * Generate warning message
   */
  _generateWarning(isToxic, severity) {
    if (!isToxic) return null;

    const warnings = {
      high: 'This message contains highly toxic content and will be flagged.',
      medium: 'This message may be inappropriate. Please reconsider.',
      low: 'This message contains mildly inappropriate language.',
    };

    return warnings[severity] || 'This message may violate guidelines.';
  }

  /**
   * Safe result object
   */
  _safeResult(isToxic, score, severity, type) {
    return {
      isToxic,
      score: parseFloat(score.toFixed(4)),
      severity,
      type,
      warning: this._generateWarning(isToxic, severity),
      confidence: 0,
    };
  }

  /**
   * Simple hash function
   */
  _hashText(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) - hash) + text.charCodeAt(i);
      hash = hash & hash;
    }
    return hash.toString();
  }

  /**
   * Get model info
   */
  getModelInfo() {
    return {
      status: 'loaded',
      cache_size: this.cache.size,
      inference_url: this.inferenceUrl,
    };
  }

// Export singleton instance
module.exports = new MLModerator();
        }
        
        // Calculate average
        const total = this.metrics.response_times.reduce((a, b) => a + b, 0);
        this.metrics.avg_response_time_ms = Math.round(total / this.metrics.response_times.length);
    }

    /** Get metrics */
    getMetrics() {
        const total = this.metrics.total_requests || 1;
        const successRate = ((this.metrics.successful / total) * 100).toFixed(1);
        
        return {
            total_requests: this.metrics.total_requests,
            successful: this.metrics.successful,
            failed: this.metrics.failed,
            success_rate: `${successRate}%`,
            source_breakdown: this.metrics.source_breakdown,
            avg_response_time_ms: this.metrics.avg_response_time_ms,
            cache_size: this.cache.keys().length
        };
    }

    /** Clear cache */
    clearCache() {
        this.cache.flushAll();
        logger.info('[MODERATOR] Cache cleared');
    }

    /** Batch analyze texts */
    async analyzeBatch(texts, options = {}) {
        logger.info(`[MODERATOR] Analyzing batch of ${texts.length} texts`);
        
        const results = [];
        for (const text of texts) {
            try {
                const result = await this.analyzeText(text, options);
                results.push({
                    text: text,
                    ...result
                });
            } catch (error) {
                logger.error(`[MODERATOR] Failed to analyze: ${error.message}`);
                results.push({
                    text: text,
                    toxic: false,
                    confidence: 0,
                    error: error.message
                });
            }
        }
        
        return results;
    }
}

module.exports = MLModerator;
