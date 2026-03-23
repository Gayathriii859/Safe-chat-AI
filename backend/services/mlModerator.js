"""
Improved ML-based moderation service using production inference server.

This service:
1. Calls the FastAPI inference server (no subprocess overhead)
2. Has fallbacks to local sklearn models or HuggingFace API
3. Caches model predictions
4. Provides detailed logging and metrics

Usage:
    const moderator = new MLModerator({
        inferenceUrl: 'http://localhost:8001',
        cacheSize: 1000
    });
    
    const result = await moderator.analyzeText("text to analyze");
    // Returns: { toxic: bool, confidence: float, source: 'inference_server'|'sklearn'|'huggingface'|'fallback' }
"""

const axios = require('axios');
const path = require('path');
const fs = require('fs');
const NodeCache = require('node-cache');

const logger = require('./logging');

/**
 * ML-based content moderation with multiple fallback strategies
 */
class MLModerator {
    constructor(options = {}) {
        this.inferenceUrl = options.inferenceUrl || 'http://localhost:8001';
        this.huggingFaceToken = options.huggingFaceToken || process.env.HF_API_TOKEN;
        this.timeout = options.timeout || 10000;  // 10s timeout (vs 5s before)
        this.retries = options.retries || 2;
        this.cacheSize = options.cacheSize || 1000;
        this.cacheTTL = options.cacheTTL || 3600;  // 1 hour
        
        // Prediction cache
        this.cache = new NodeCache({
            stdTTL: this.cacheTTL,
            checkperiod: 600,
        });
        
        // Metrics
        this.metrics = {
            total_requests: 0,
            successful: 0,
            failed: 0,
            source_breakdown: {
                inference_server: 0,
                sklearn_cli: 0,
                huggingface: 0,
                fallback: 0
            },
            avg_response_time_ms: 0,
            response_times: []
        };
        
        logger.info('[MODERATOR] Initialized with:');
        logger.info(`  - Inference server: ${this.inferenceUrl}`);
        logger.info(`  - Cache: ${this.cacheSize} items, ${this.cacheTTL}s TTL`);
        logger.info(`  - Timeout: ${this.timeout}ms`);
        logger.info(`  - Retries: ${this.retries}`);
        
        this.warmupInferenceServer();
    }

    /** Check if inference server is healthy on startup */
    async warmupInferenceServer() {
        try {
            const response = await axios.get(`${this.inferenceUrl}/health`, {
                timeout: 5000
            });
            
            if (response.data.model_ready) {
                logger.info('[MODERATOR] Inference server is ready!');
                this.serverHealthy = true;
            } else {
                logger.warn('[MODERATOR] Inference server model not ready');
                this.serverHealthy = false;
            }
        } catch (error) {
            logger.warn(`[MODERATOR] Could not reach inference server: ${error.message}`);
            this.serverHealthy = false;
        }
    }

    /**
     * Analyze text for toxicity with fallback strategy
     * @param {string} text - Text to analyze
     * @param {object} options - Options (threshold, etc)
     * @returns {Promise<{toxic: bool, confidence: float, source: string, model: string}>}
     */
    async analyzeText(text, options = {}) {
        const startTime = Date.now();
        this.metrics.total_requests++;
        
        // Normalize text
        text = (text || '').trim();
        if (!text || text.length === 0) {
            return {
                toxic: false,
                confidence: 0,
                source: 'fallback',
                model: 'empty_text',
                cached: false
            };
        }
        
        // Check cache
        const cached = this.cache.get(text);
        if (cached) {
            this.metrics.successful++;
            const elapsed = Date.now() - startTime;
            this._recordMetrics(elapsed);
            return { ...cached, cached: true };
        }
        
        let result = null;
        let error = null;
        
        // Try: Inference Server (FastAPI)
        if (this.serverHealthy) {
            try {
                result = await this._predictInferenceServer(text, options);
                if (result) {
                    this.metrics.source_breakdown.inference_server++;
                    this.metrics.successful++;
                    result.source = 'inference_server';
                }
            } catch (e) {
                error = e;
                logger.warn(`[MODERATOR] Inference server failed: ${e.message}`);
            }
        }
        
        // Fallback: Sklearn CLI (subprocess)
        if (!result) {
            try {
                result = await this._predictSklearnCLI(text, options);
                if (result) {
                    this.metrics.source_breakdown.sklearn_cli++;
                    this.metrics.successful++;
                    result.source = 'sklearn_cli';
                }
            } catch (e) {
                error = e;
                logger.warn(`[MODERATOR] Sklearn CLI failed: ${e.message}`);
            }
        }
        
        // Fallback: HuggingFace API
        if (!result && this.huggingFaceToken) {
            try {
                result = await this._predictHuggingFace(text, options);
                if (result) {
                    this.metrics.source_breakdown.huggingface++;
                    this.metrics.successful++;
                    result.source = 'huggingface';
                }
            } catch (e) {
                error = e;
                logger.warn(`[MODERATOR] HuggingFace API failed: ${e.message}`);
            }
        }
        
        // Fallback: Rule-based keyword matching
        if (!result) {
            result = this._predictRules(text);
            this.metrics.source_breakdown.fallback++;
            result.source = 'fallback';
            logger.warn(`[MODERATOR] Using rule-based fallback for text: ${text.substring(0, 50)}...`);
        }
        
        if (!result) {
            this.metrics.failed++;
            throw new Error('All prediction methods failed');
        }
        
        // Cache result
        this.cache.set(text, result);
        this.metrics.successful++;
        
        const elapsed = Date.now() - startTime;
        this._recordMetrics(elapsed);
        
        return { ...result, cached: false };
    }

    /** Predict using FastAPI inference server (primary) */
    async _predictInferenceServer(text, options = {}) {
        const threshold = options.threshold || null;
        
        try {
            const response = await axios.post(
                `${this.inferenceUrl}/predict`,
                {
                    text: text,
                    threshold: threshold
                },
                {
                    timeout: this.timeout,
                    validateStatus: (status) => status >= 200 && status < 500
                }
            );
            
            if (response.status === 200 && response.data) {
                return {
                    toxic: response.data.toxic,
                    confidence: response.data.confidence,
                    model: 'tfidf_logistic_regression'
                };
            }
            
            return null;
        } catch (error) {
            throw new Error(`Inference server: ${error.message}`);
        }
    }

    /** Predict using sklearn model via CLI (fallback) */
    async _predictSklearnCLI(text, options = {}) {
        const { execSync } = require('child_process');
        
        try {
            // Escape text properly
            const escapedText = text.replace(/"/g, '\\"').replace(/\n/g, ' ');
            
            const command = `python backend/ml/predict_cli.py "${escapedText}"`;
            const output = execSync(command, {
                timeout: 8000,  // 8s timeout
                encoding: 'utf-8',
                stdio: ['pipe', 'pipe', 'pipe']
            });
            
            const result = JSON.parse(output.trim());
            
            return {
                toxic: result.toxic,
                confidence: result.confidence,
                model: result.model || 'sklearn_tfidf'
            };
        } catch (error) {
            throw new Error(`Sklearn CLI: ${error.message}`);
        }
    }

    /** Predict using HuggingFace API (fallback) */
    async _predictHuggingFace(text, options = {}) {
        if (!this.huggingFaceToken) {
            throw new Error('HuggingFace token not configured');
        }
        
        try {
            const response = await axios.post(
                'https://api-inference.huggingface.co/models/unitary/toxic-bert',
                { inputs: text },
                {
                    headers: {
                        'Authorization': `Bearer ${this.huggingFaceToken}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: this.timeout,
                    validateStatus: (status) => status >= 200 && status < 500
                }
            );
            
            if (response.status === 200 && response.data && Array.isArray(response.data)) {
                // HF returns array of label objects
                // Format: [{ label: 'TOXIC', score: 0.99 }, { label: 'NOT_TOXIC', score: 0.01 }]
                const toxic = response.data[0].label === 'TOXIC';
                const confidence = toxic ? response.data[0].score : response.data[1].score;
                
                return {
                    toxic: toxic,
                    confidence: confidence,
                    model: 'huggingface_toxic_bert'
                };
            }
            
            return null;
        } catch (error) {
            throw new Error(`HuggingFace: ${error.message}`);
        }
    }

    /** Rule-based fallback for when ML fails */
    _predictRules(text) {
        const toxicPatterns = [
            /\b(kill|murder|die|death|destroy)\b/i,
            /\b(hate|racist|racism|sexism|sexist|slut|whore)\b/i,
            /\b(moron|idiot|stupid|dumb|retard)\b/i,
            /\b(ass|asshole|bastard|bitch|fck|fuck|shit|damn)\b/i,
            /\S+@ \S+/,  // Email/URL
        ];
        
        const hasPattern = toxicPatterns.some(pattern => pattern.test(text));
        
        return {
            toxic: hasPattern,
            confidence: hasPattern ? 0.6 : 0.2,
            model: 'regex_fallback'
        };
    }

    /** Record metrics */
    _recordMetrics(timeMs) {
        this.metrics.response_times.push(timeMs);
        
        // Keep only last 1000 times
        if (this.metrics.response_times.length > 1000) {
            this.metrics.response_times.shift();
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
