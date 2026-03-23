/**
 * ML Model Validation & Initialization
 * 
 * This module:
 * 1. Validates model files at backend startup
 * 2. Tests inference server connectivity
 * 3. Warms up the model (first prediction is cached)
 * 4. Provides health status for admin dashboard
 * 
 * Usage:
 *   const modelValidator = require('./ml-validator');
 *   await modelValidator.validate();
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');

const logger = require('./middleware/logging');

class MLModelValidator {
    constructor(options = {}) {
        this.modelDir = options.modelDir || './backend/ml/models/toxicity_production';
        this.inferenceUrl = options.inferenceUrl || 'http://localhost:8001';
        this.timeout = options.timeout || 5000;
        
        this.status = {
            validated: false,
            model_files_exist: false,
            inference_server_healthy: false,
            model_ready: false,
            errors: []
        };
    }

    /**
     * Run full validation pipeline
     */
    async validate() {
        logger.info('[ML] Starting model validation...');
        
        // Step 1: Check model files
        this.validateModelFiles();
        
        // Step 2: Check inference server
        await this.validateInferenceServer();
        
        // Step 3: Warm up model
        if (this.status.model_files_exist) {
            await this.warmupModel();
        }
        
        this.status.validated = true;
        this.logStatus();
        
        return this.status;
    }

    /**
     * Validate model files exist and are readable
     */
    validateModelFiles() {
        logger.info(`[ML] Checking model files in ${this.modelDir}...`);
        
        const requiredFiles = [
            'model.joblib',
            'model_vectorizer.joblib',
            'model_scaler.joblib',
            'model_config.json'
        ];
        
        const missingFiles = [];
        
        for (const file of requiredFiles) {
            const filePath = path.join(this.modelDir, file);
            if (!fs.existsSync(filePath)) {
                missingFiles.push(file);
                this.status.errors.push(`Missing model file: ${file}`);
            } else {
                const stats = fs.statSync(filePath);
                logger.info(`[ML]   ✓ ${file} (${this.formatBytes(stats.size)})`);
            }
        }
        
        if (missingFiles.length === 0) {
            this.status.model_files_exist = true;
            logger.info('[ML] All model files present');
        } else {
            logger.error(`[ML] Missing files: ${missingFiles.join(', ')}`);
            logger.error('[ML] Train model with: python backend/ml/train_production.py');
        }
    }

    /**
     * Test inference server connectivity
     */
    async validateInferenceServer() {
        logger.info(`[ML] Testing inference server at ${this.inferenceUrl}...`);
        
        try {
            const response = await axios.get(`${this.inferenceUrl}/health`, {
                timeout: this.timeout,
                validateStatus: (status) => true  // Don't throw on any status
            });
            
            if (response.status === 200) {
                const data = response.data;
                
                if (data.model_ready) {
                    this.status.inference_server_healthy = true;
                    logger.info('[ML]   ✓ Inference server healthy');
                    logger.info(`[ML]   Model type: ${data.model_info?.type || 'unknown'}`);
                    logger.info(`[ML]   Threshold: ${data.model_info?.threshold || 'unknown'}`);
                    
                    // Copy model info
                    this.status.model_info = data.model_info;
                    this.status.model_ready = true;
                } else {
                    logger.warn('[ML]   Server running but model not ready');
                    this.status.errors.push('Inference server model not loaded');
                }
            } else {
                logger.warn(`[ML]   Server returned status ${response.status}`);
                this.status.errors.push(`Inference server error: ${response.status}`);
            }
        } catch (error) {
            logger.warn(`[ML]   Could not reach inference server: ${error.message}`);
            logger.warn('[ML]   The backend will fall back to subprocess calls (slower)');
            this.status.errors.push(`Inference server unavailable: ${error.message}`);
            
            // Model files exist but server not available - still okay
            if (this.status.model_files_exist) {
                this.status.model_ready = true;  // Can still use subprocess
                logger.info('[ML]   Will use subprocess fallback');
            }
        }
    }

    /**
     * Warm up model with test prediction
     */
    async warmupModel() {
        logger.info('[ML] Warming up model...');
        
        const testTexts = [
            'Hello, how are you?',
            'You are stupid',
            'I will kill you'
        ];
        
        try {
            // Try inference server first
            if (this.status.inference_server_healthy) {
                for (const text of testTexts) {
                    try {
                        await axios.post(
                            `${this.inferenceUrl}/predict`,
                            { text: text },
                            { timeout: this.timeout }
                        );
                    } catch (e) {
                        // Ignore individual warmup failures
                    }
                }
                logger.info('[ML]   ✓ Model warmed up via inference server');
            } else {
                // Try subprocess fallback
                const { execSync } = require('child_process');
                for (const text of testTexts) {
                    try {
                        const cmd = `python backend/ml/predict_cli.py "${text.replace(/"/g, '\\"')}"`;
                        execSync(cmd, { timeout: 8000, stdio: 'pipe' });
                    } catch (e) {
                        // Ignore individual warmup failures
                    }
                }
                logger.info('[ML]   ✓ Model warmed up via subprocess');
            }
        } catch (error) {
            logger.warn(`[ML]   Warmup skipped: ${error.message}`);
        }
    }

    /**
     * Log validation status
     */
    logStatus() {
        logger.info('[ML] ========================================');
        logger.info('[ML] Model Validation Summary');
        logger.info('[ML] ========================================');
        logger.info(`[ML] Model Files:        ${this.status.model_files_exist ? 'OK' : 'MISSING'}`);
        logger.info(`[ML] Inference Server:   ${this.status.inference_server_healthy ? 'HEALTHY' : 'UNAVAILABLE'}`);
        logger.info(`[ML] Ready for Use:      ${this.status.model_ready ? 'YES' : 'NO'}`);
        
        if (this.status.errors.length > 0) {
            logger.warn('[ML] Warnings:');
            for (const error of this.status.errors) {
                logger.warn(`[ML]   - ${error}`);
            }
        }
        
        logger.info('[ML] ========================================');
        
        if (!this.status.model_ready) {
            logger.error('[ML] WARNING: Model not ready for use!');
            logger.error('[ML] Setup instructions:');
            logger.error('[ML]   1. Run: python backend/ml/train_production.py');
            logger.error('[ML]   2. Start inference server: uvicorn backend.ml.inference_server_prod:app --port 8001');
            logger.error('[ML]   See: backend/ml/SETUP_GUIDE.md for details');
        }
    }

    /**
     * Get current validation status
     */
    getStatus() {
        return { ...this.status };
    }

    /**
     * Format bytes to human readable
     */
    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
    }
}

module.exports = MLModelValidator;
