/**
 * =====================================================================
 * HEALTH CHECK & MONITORING ENDPOINTS
 * =====================================================================
 * 
 * Provides endpoints for monitoring and health checks suitable for
 * container orchestration platforms (Kubernetes, Docker Swarm, etc.)
 */

const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const logger = require('../utils/logger');

/**
 * Simple health check endpoint for load balancers
 * Responds quickly without database checks
 */
router.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

/**
 * Detailed health check endpoint
 * Checks database connectivity and other services
 */
router.get('/health/detailed', async (req, res) => {
  try {
    const startTime = Date.now();
    const health = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      checks: {}
    };

    // Check MongoDB connectivity
    if (mongoose.connection.readyState === 1) {
      health.checks.mongodb = {
        status: 'connected',
        host: mongoose.connection.host,
        name: mongoose.connection.name
      };
    } else {
      health.checks.mongodb = {
        status: 'disconnected',
        readyState: mongoose.connection.readyState
      };
      health.status = 'degraded';
    }

    // Check memory usage
    const memUsage = process.memoryUsage();
    health.checks.memory = {
      heapUsedMB: Math.round(memUsage.heapUsed / 1024 / 1024),
      heapTotalMB: Math.round(memUsage.heapTotal / 1024 / 1024),
      externalMB: Math.round(memUsage.external / 1024 / 1024),
      rss: Math.round(memUsage.rss / 1024 / 1024)
    };

    // Check CPU usage
    const cpuUsage = process.cpuUsage();
    health.checks.cpu = {
      userMs: cpuUsage.user / 1000,
      systemMs: cpuUsage.system / 1000
    };

    health.responseTimeMs = Date.now() - startTime;

    const statusCode = health.status === 'ok' ? 200 : 503;
    res.status(statusCode).json(health);
  } catch (error) {
    logger.error('Health check error', { error: error.message });
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

/**
 * Ready check endpoint
 * Returns 200 only when service is fully ready to accept traffic
 */
router.get('/ready', async (req, res) => {
  try {
    // Check MongoDB is connected
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        status: 'not_ready',
        reason: 'Database not connected'
      });
    }

    // Check memory is reasonable
    const memUsage = process.memoryUsage();
    const heapPercent = (memUsage.heapUsed / memUsage.heapTotal) * 100;
    if (heapPercent > 90) {
      logger.warn('High memory usage', { heapPercent });
      return res.status(503).json({
        status: 'not_ready',
        reason: 'High memory usage'
      });
    }

    res.status(200).json({
      status: 'ready',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Ready check error', { error: error.message });
    res.status(503).json({
      status: 'not_ready',
      error: error.message
    });
  }
});

/**
 * Liveness check endpoint
 * Simple indicator that process is still alive
 */
router.get('/live', (req, res) => {
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    pid: process.pid
  });
});

/**
 * Metrics endpoint for monitoring
 */
router.get('/metrics', (req, res) => {
  try {
    const memUsage = process.memoryUsage();
    const uptime = process.uptime();

    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    let output = '# HELP process_uptime_seconds Process uptime in seconds\n';
    output += '# TYPE process_uptime_seconds gauge\n';
    output += `process_uptime_seconds ${uptime}\n`;

    output += '# HELP process_heap_bytes Process heap memory in bytes\n';
    output += '# TYPE process_heap_bytes gauge\n';
    output += `process_heap_bytes{type="used"} ${memUsage.heapUsed}\n`;
    output += `process_heap_bytes{type="total"} ${memUsage.heapTotal}\n`;

    output += '# HELP process_rss_bytes Resident set size in bytes\n';
    output += '# TYPE process_rss_bytes gauge\n';
    output += `process_rss_bytes ${memUsage.rss}\n`;

    res.send(output);
  } catch (error) {
    logger.error('Metrics error', { error: error.message });
    res.status(500).send('Error generating metrics\n');
  }
});

module.exports = router;
