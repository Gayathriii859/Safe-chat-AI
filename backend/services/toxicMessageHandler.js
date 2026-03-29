/**
 * Toxic Message Detection and Email Notification Handler
 * Integrated API endpoint for analyzing messages and sending alerts
 */

const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const { parseFloat: parseFloatSafe } = require('../utils/envConfig');
const EmailService = require('../services/emailService');
const ToxicFlaggedMessage = require('../models/toxic_flagged_message');
const User = require('../models/user');
const Profile = require('../models/profile');
const Message = require('../models/message');

const emailService = new EmailService();

// Configuration
const TOXICITY_THRESHOLD = parseFloatSafe(process.env.TOXICITY_THRESHOLD, 0.70);
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '').split(',').filter(e => e.trim());
const LOG_DIR = process.env.LOG_DIR || './logs';

/**
 * Main message analysis handler
 * Detects toxic content and triggers email notifications
 */
async function analyzeMessageAndNotify(message, userId, conversationId = null) {
  try {
    // Get user data
    const user = await User.findOne({ id: userId });
    const profile = await Profile.findOne({ user_id: userId });

    if (!user || !profile) {
      logger.warn('User not found for analysis', { userId });
      return {
        success: false,
        error: 'User not found',
      };
    }

    // Analyze message for toxicity using ML model
    const analysisResult = await performToxicityAnalysis(message);

    if (!analysisResult.success) {
      logger.error('Toxicity analysis failed', { error: analysisResult.error });
      return {
        success: false,
        error: 'Analysis failed',
      };
    }

    const { toxicity_score, categories, primary_category, confidence, model_version } = analysisResult;

    // Log message analysis
    logAnalysis({
      message,
      userId,
      profile_name: profile.display_name || profile.username,
      toxicity_score,
      primary_category,
      confidence,
      timestamp: new Date().toISOString(),
    });

    // Check if message is toxic
    if (toxicity_score < TOXICITY_THRESHOLD) {
      return {
        success: true,
        flagged: false,
        message: 'Message analyzed - No toxic content detected',
        analysis: {
          toxicity_score,
          primary_category,
          confidence,
        },
      };
    }

    // Message is toxic - create flagged record
    const flaggedMessageId = uuidv4();
    const messageId = uuidv4();

    const flaggedMessage = new ToxicFlaggedMessage({
      id: flaggedMessageId,
      message_id: messageId,
      conversation_id: conversationId || null,
      user_id: userId,
      username: profile.display_name || profile.username,
      email: user.email,
      message_content: message,
      toxicity_score,
      toxic_categories: categories,
      primary_category,
      confidence,
      model_version,
      model_name: 'toxicity_comprehensive_10',
      created_at: new Date(),
      updated_at: new Date(),
    });

    await flaggedMessage.save();

    // Check rate limiting
    const canSendEmail = emailService.checkRateLimit(userId);

    // Send email to user
    const userEmailSent = canSendEmail
      ? await sendUserNotificationEmail(
          user.email,
          profile.display_name || profile.username,
          message,
          toxicity_score,
          primary_category,
          confidence,
          flaggedMessageId
        )
      : false;

    if (userEmailSent) {
      flaggedMessage.user_notification_sent = true;
      flaggedMessage.user_notification_at = new Date();
    }

    // Send email to admins
    const adminEmailsSent = ADMIN_EMAILS.length > 0
      ? await sendAdminNotificationEmails(
          ADMIN_EMAILS,
          profile.display_name || profile.username,
          userId,
          user.email,
          message,
          toxicity_score,
          primary_category,
          confidence,
          messageId,
          flaggedMessageId
        )
      : [];

    if (adminEmailsSent.length > 0) {
      flaggedMessage.admin_notification_sent = adminEmailsSent.some(r => r);
      flaggedMessage.admin_notification_at = new Date();
      flaggedMessage.admin_emails_notified = ADMIN_EMAILS;
    }

    // Update notification status
    flaggedMessage.notification_attempts += 1;
    flaggedMessage.last_notification_attempt = new Date();
    await flaggedMessage.save();

    // Log flagged message
    logFlaggedMessage(flaggedMessage);

    return {
      success: true,
      flagged: true,
      message: 'Message flagged as toxic',
      flagged_message_id: flaggedMessageId,
      analysis: {
        toxicity_score,
        primary_category,
        confidence,
        categories,
      },
      notifications: {
        user_notification_sent: userEmailSent,
        admin_notifications_sent: adminEmailsSent.length,
      },
    };
  } catch (error) {
    logger.error('Error in analyzeMessageAndNotify', { error: error.message });
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Send email notification to user
 */
async function sendUserNotificationEmail(
  userEmail,
  userName,
  message,
  toxicityScore,
  toxicCategory,
  confidence,
  flaggedMessageId
) {
  try {
    const result = await emailService.sendUserNotification({
      userEmail,
      userName,
      message,
      toxicity_score: toxicityScore * 100, // Convert to percentage
      toxicity_category: toxicCategory,
      confidence,
      flaggedAt: new Date().toISOString(),
    });

    return result;
  } catch (error) {
    logger.error('Error sending user notification', { error: error.message });
    return false;
  }
}

/**
 * Send email notifications to multiple admins
 */
async function sendAdminNotificationEmails(
  adminEmails,
  userName,
  userId,
  userEmail,
  message,
  toxicityScore,
  toxicCategory,
  confidence,
  messageId,
  flaggedMessageId
) {
  try {
    const results = await emailService.sendToMultipleAdmins(
      {
        userName,
        userId,
        userEmail,
        message,
        toxicity_score: toxicityScore * 100, // Convert to percentage
        toxicity_category: toxicCategory,
        confidence,
        messageId,
        flaggedAt: new Date().toISOString(),
      },
      adminEmails
    );

    return results;
  } catch (error) {
    logger.error('Error sending admin notifications', { error: error.message });
    return [];
  }
}

/**
 * Perform toxicity analysis using ML model
 * This integrates with the existing Python ML service
 */
async function performToxicityAnalysis(messageText) {
  try {
    // Option 1: Use Python ML analysis API (recommended)
    const pythonAnalysisResult = await callPythonAnalysisAPI(messageText);

    if (pythonAnalysisResult.success) {
      return {
        success: true,
        toxicity_score: pythonAnalysisResult.toxicity_score / 100, // Normalize to 0-1
        categories: pythonAnalysisResult.categories || {},
        primary_category: pythonAnalysisResult.category || 'toxic',
        model_version: pythonAnalysisResult.model_version || 'toxicity_comprehensive_10',
        censored_text: pythonAnalysisResult.censored_text,
      };
    }

    // Fallback: Use fallback analysis if Python API fails
    logger.warn('Python analysis API failed, using fallback analysis');
    return getFallbackAnalysis(messageText);
  } catch (error) {
    logger.error('Error in performToxicityAnalysis', { error: error.message });
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Call Python ML analysis API
 */
async function callPythonAnalysisAPI(text) {
  try {
    const pythonUrl = process.env.PYTHON_API_URL || 'http://localhost:8001';
    const response = await fetch(`${pythonUrl}/predict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text,
      }),
    });

    if (!response.ok) {
      throw new Error(`API returned status ${response.status}`);
    }

    const data = await response.json();
    const result = data.result;

    if (!result) {
      throw new Error('No result in API response');
    }

    return {
      success: true,
      toxicity_score: (result.abuse_score || 0) * 100,
      categories: result.category_hits || {},
      category: result.abuse_type || 'toxic',
      model_version: result.model_type || 'production_v3',
      censored_text: result.censored_text || text,
    };
  } catch (error) {
    logger.debug('Error calling Python API', { error: error.message });
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Fallback analysis using keyword matching
 */
function getFallbackAnalysis(text) {
  const toxicKeywords = {
    hate_speech: ['hate', 'racist', 'discrimination', 'bigot'],
    threat: ['kill', 'death', 'harm', 'attack'],
    harassment: ['idiot', 'stupid', 'loser', 'dumb'],
    insult: ['bad', 'ugly', 'horrible', 'awful'],
    obscene: ['damn', 'hell'],
  };

  let scores = {};
  let highestScore = 0;
  let highestCategory = 'toxic';

  for (const [category, keywords] of Object.entries(toxicKeywords)) {
    const score = keywords.filter(kw => text.toLowerCase().includes(kw)).length / keywords.length;
    scores[category] = score;
    if (score > highestScore) {
      highestScore = score;
      highestCategory = category;
    }
  }

  return {
    success: true,
    toxicity_score: Math.min(highestScore * 100, 100),
    categories: scores,
    primary_category: highestCategory,
    confidence: highestScore,
    model_version: 'fallback_pattern_matching',
  };
}

/**
 * Log message analysis
 */
function logAnalysis(data) {
  const timestamp = new Date().toISOString();
  const logEntry = JSON.stringify({
    timestamp,
    action: 'message_analyzed',
    ...data,
  });

  logger.debug('[ANALYSIS]', { data });

  // Optionally write to file
  if (process.env.LOG_TO_FILE === 'true') {
    const fs = require('fs');
    const path = require('path');
    const logFile = path.join(LOG_DIR, 'message_analysis.log');

    try {
      fs.appendFileSync(logFile, logEntry + '\n');
    } catch (error) {
      logger.debug('Error writing analysis log to file', { error: error.message });
    }
  }
}

/**
 * Log flagged message
 */
function logFlaggedMessage(flaggedMessage) {
  const timestamp = new Date().toISOString();
  const logEntry = JSON.stringify({
    timestamp,
    action: 'message_flagged',
    flagged_message_id: flaggedMessage.id,
    user_id: flaggedMessage.user_id,
    toxicity_score: flaggedMessage.toxicity_score,
    primary_category: flaggedMessage.primary_category,
    user_notification_sent: flaggedMessage.user_notification_sent,
    admin_notification_sent: flaggedMessage.admin_notification_sent,
  });

  logger.debug('[FLAGGED]', { data: flaggedMessage });

  // Optionally write to file
  if (process.env.LOG_TO_FILE === 'true') {
    const fs = require('fs');
    const path = require('path');
    const logFile = path.join(LOG_DIR, 'flagged_messages.log');

    try {
      fs.appendFileSync(logFile, logEntry + '\n');
    } catch (error) {
      logger.debug('Error writing flagged message log to file', { error: error.message });
    }
  }
}

module.exports = {
  analyzeMessageAndNotify,
  performToxicityAnalysis,
  EmailService,
  ToxicFlaggedMessage,
};
