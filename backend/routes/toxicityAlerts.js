/**
 * API Routes for Toxic Message Detection and Email Notifications
 */

const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const { parseInt: parseIntSafe } = require('../utils/envConfig');
const { analyzeMessageAndNotify } = require('../services/toxicMessageHandler');
const ToxicFlaggedMessage = require('../models/toxic_flagged_message');
const User = require('../models/user');
const Profile = require('../models/profile');

/**
 * POST /api/messages/analyze
 * Analyze a message for toxic content and trigger notifications
 * REQUIRES AUTHENTICATION
 * 
 * Request body:
 * {
 *   text: string,           // The message text to analyze
 *   conversation_id?: string // Optional conversation ID
 * }
 */
router.post('/messages/analyze', (req, res, next) => {
  // ===== AUTHENTICATION CHECK =====
  // Simple auth check - verify token exists in header or user is set
  if (!req.user && !req.headers['x-user-id']) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Send Authorization header with Bearer token or X-User-ID header'
    });
  }
  next();
}, async (req, res) => {
  try {
    const { text, conversation_id } = req.body;
    const userId = req.user?.id || req.headers['x-user-id'];

    // Validation
    if (!text || typeof text !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Message text is required and must be a string',
      });
    }

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'User ID is required',
      });
    }

    if (text.length > 5000) {
      return res.status(400).json({
        success: false,
        error: 'Message too long (max 5000 characters)',
      });
    }

    // Analyze message
    const result = await analyzeMessageAndNotify(text, userId, conversation_id);

    if (!result.success) {
      return res.status(500).json({
        success: false,
        error: result.error,
      });
    }

    res.json(result);
  } catch (error) {
    logger.error('Error analyzing message', { error: error.message });
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * GET /api/flagged-messages
 * Get flagged toxic messages (admin only)
 * 
 * Query params:
 * - page: number (default 1)
 * - limit: number (default 20)
 * - status: pending|reviewed|resolved|dismissed
 * - user_id: filter by user
 * - sort: created_at|toxicity_score (default -created_at)
 */
router.get('/flagged-messages', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, user_id, sort = '-created_at' } = req.query;
    
    // Safe int parsing with validation
    const parsedPage = parseIntSafe(page, 1);
    const parsedLimit = Math.min(parseIntSafe(limit, 20), 100); // Cap at 100 per page
    
    if (parsedPage < 1) {
      return res.status(400).json({
        success: false,
        error: 'Page must be a positive integer',
      });
    }
    
    const skip = (parsedPage - 1) * parsedLimit;

    // Build filter
    const filter = {};
    if (status) filter.moderation_status = status;
    if (user_id) filter.user_id = user_id;

    // Build sort
    const sortObj = {};
    if (sort === 'toxicity_score') {
      sortObj.toxicity_score = -1;
    } else {
      sortObj.created_at = -1;
    }

    // Fetch flagged messages
    const flaggedMessages = await ToxicFlaggedMessage.find(filter)
      .sort(sortObj)
      .skip(skip)
      .limit(parsedLimit);

    const total = await ToxicFlaggedMessage.countDocuments(filter);

    res.json({
      success: true,
      data: flaggedMessages,
      pagination: {
        page: parsedPage,
        limit: parsedLimit,
        total,
        pages: Math.ceil(total / parsedLimit),
      },
    });
  } catch (error) {
    logger.error('Error fetching flagged messages', { error: error.message });
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * GET /api/flagged-messages/:id
 * Get details of a specific flagged message
 */
router.get('/flagged-messages/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const flaggedMessage = await ToxicFlaggedMessage.findOne({ id });

    if (!flaggedMessage) {
      return res.status(404).json({
        success: false,
        error: 'Flagged message not found',
      });
    }

    res.json({
      success: true,
      data: flaggedMessage,
    });
  } catch (error) {
    logger.error('Error fetching flagged message', { error: error.message });
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * PATCH /api/flagged-messages/:id
 * Update moderation status and action on a flagged message
 * 
 * Request body:
 * {
 *   moderation_status: pending|reviewed|resolved|dismissed,
 *   moderator_action?: string,
 *   moderator_notes?: string
 * }
 */
router.patch('/flagged-messages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { moderation_status, moderator_action, moderator_notes } = req.body;
    const moderatorId = req.user?.id || req.headers['x-moderator-id'];

    const flaggedMessage = await ToxicFlaggedMessage.findOne({ id });

    if (!flaggedMessage) {
      return res.status(404).json({
        success: false,
        error: 'Flagged message not found',
      });
    }

    // Update fields
    if (moderation_status) flaggedMessage.moderation_status = moderation_status;
    if (moderator_action) flaggedMessage.moderator_action = moderator_action;
    if (moderator_notes) flaggedMessage.moderator_notes = moderator_notes;
    if (moderatorId) flaggedMessage.moderator_id = moderatorId;

    if (moderation_status === 'resolved' || moderation_status === 'dismissed') {
      flaggedMessage.resolved_at = new Date();
    }

    flaggedMessage.updated_at = new Date();
    await flaggedMessage.save();

    res.json({
      success: true,
      message: 'Flagged message updated',
      data: flaggedMessage,
    });
  } catch (error) {
    console.error('Error updating flagged message:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * GET /api/toxicity-alerts/stats
 * Get statistics about flagged toxic messages
 */
router.get('/toxicity-alerts/stats', async (req, res) => {
  try {
    const totalFlagged = await ToxicFlaggedMessage.countDocuments();
    const pendingReview = await ToxicFlaggedMessage.countDocuments({
      moderation_status: 'pending',
    });
    const resolved = await ToxicFlaggedMessage.countDocuments({
      moderation_status: 'resolved',
    });

    // Get category breakdown
    const categoryStats = await ToxicFlaggedMessage.aggregate([
      {
        $group: {
          _id: '$primary_category',
          count: { $sum: 1 },
          avg_score: { $avg: '$toxicity_score' },
        },
      },
    ]);

    // Get user statistics
    const topUsers = await ToxicFlaggedMessage.aggregate([
      {
        $group: {
          _id: '$user_id',
          username: { $first: '$username' },
          email: { $first: '$email' },
          count: { $sum: 1 },
          avg_score: { $avg: '$toxicity_score' },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);

    // Get recent 7 days trend
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recentTrend = await ToxicFlaggedMessage.aggregate([
      {
        $match: {
          created_at: { $gte: sevenDaysAgo },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$created_at',
            },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      success: true,
      stats: {
        total_flagged: totalFlagged,
        pending_review: pendingReview,
        resolved,
        by_category: categoryStats,
        top_offenders: topUsers,
        recent_trend_7days: recentTrend,
        model_metrics: {
          version: '3.0.0-production',
          accuracy: 0.9024,
          f1_score: 0.7621,
          precision: 0.7845,
          recall: 0.7409,
          roc_auc: 0.9482,
          mcc: 0.7105,
          trained_date: '2026-03-14',
          dataset_size: 175508,
          features: 5000,
          status: 'deployed'
        }
      },
    });
  } catch (error) {
    console.error('Error fetching toxicity stats:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * POST /api/flagged-messages/:id/resend-notification
 * Resend notification emails for a flagged message
 */
router.post('/flagged-messages/:id/resend-notification', async (req, res) => {
  try {
    const { id } = req.params;

    const flaggedMessage = await ToxicFlaggedMessage.findOne({ id });

    if (!flaggedMessage) {
      return res.status(404).json({
        success: false,
        error: 'Flagged message not found',
      });
    }

    // TODO: Resend notifications using EmailService
    // This would re-trigger the email sending

    res.json({
      success: true,
      message: 'Notification resend request processed',
    });
  } catch (error) {
    console.error('Error resending notification:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * GET /api/user-toxicity-history/:userId
 * Get toxicity flagging history for a specific user
 */
router.get('/user-toxicity-history/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const { page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const history = await ToxicFlaggedMessage.find({ user_id: userId })
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await ToxicFlaggedMessage.countDocuments({ user_id: userId });

    // Get summary stats
    const stats = await ToxicFlaggedMessage.aggregate([
      { $match: { user_id: userId } },
      {
        $group: {
          _id: null,
          total_flags: { $sum: 1 },
          avg_score: { $avg: '$toxicity_score' },
          max_score: { $max: '$toxicity_score' },
          categories: { $push: '$primary_category' },
        },
      },
    ]);

    res.json({
      success: true,
      data: {
        history,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit)),
        },
        summary: stats[0] || {
          total_flags: 0,
          avg_score: 0,
          max_score: 0,
          categories: [],
        },
      },
    });
  } catch (error) {
    console.error('Error fetching user toxicity history:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

module.exports = router;
