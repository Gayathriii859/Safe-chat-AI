/**
 * Email Notification Service
 * Handles sending email alerts for toxic content detection to users and admins
 */

const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');
const logger = require('../utils/logger');
const { parseInt: parseIntSafe } = require('../utils/envConfig');

class EmailService {
  constructor() {
    this.transporter = null;
    this.initialized = false;
    this.rateLimitMap = new Map();
    this.rateLimitWindow = 3600000; // 1 hour in milliseconds
    this.maxEmails = 5; // Max emails per user per hour
    this.init();
  }

  init() {
    try {
      // Support multiple email providers
      const emailProvider = process.env.EMAIL_PROVIDER || 'gmail';
      
      // Skip initialization if credentials are not provided
      if (!process.env.SMTP_HOST && !process.env.SMTP_USER && !process.env.SENDGRID_API_KEY) {
        logger.warn('Email service configuration not found - email notifications disabled');
        this.initialized = false;
        return;
      }
      
      if (emailProvider === 'gmail' || emailProvider === 'smtp') {
        this.transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: parseIntSafe(process.env.SMTP_PORT, 587),
          secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASSWORD,
          },
        });
      } else if (emailProvider === 'sendgrid') {
        const sgTransport = require('nodemailer-sendgrid-transport');
        this.transporter = nodemailer.createTransport(
          sgTransport({
            auth: {
              api_key: process.env.SENDGRID_API_KEY,
            },
          })
        );
      }

      // Verify connection
      this.transporter.verify((error, success) => {
        if (error) {
          logger.warn('Email service connection verification failed (non-critical)', { 
            error: error.message,
            hint: 'Email notifications will be unavailable until SMTP service is accessible'
          });
          this.initialized = false;
        } else {
          logger.info('Email service initialized successfully');
          this.initialized = true;
        }
      });
    } catch (error) {
      logger.warn('Email service setup error (non-critical)', { 
        error: error.message,
        hint: 'Email notifications will be unavailable'
      });
      this.initialized = false;
    }
  }

  /**
   * Check rate limiting for a user
   * @param {string} userId - User ID
   * @returns {boolean} - Whether email can be sent
   */
  checkRateLimit(userId) {
    const now = Date.now();
    
    if (!this.rateLimitMap.has(userId)) {
      this.rateLimitMap.set(userId, { count: 1, startTime: now });
      return true;
    }

    const userLimit = this.rateLimitMap.get(userId);
    const elapsed = now - userLimit.startTime;

    if (elapsed > this.rateLimitWindow) {
      // Reset if window has passed
      this.rateLimitMap.set(userId, { count: 1, startTime: now });
      return true;
    }

    if (userLimit.count >= this.maxEmails) {
      logger.warn('Email rate limit exceeded', { userId });
      return false;
    }

    userLimit.count++;
    return true;
  }

  /**
   * Send email notification to user whose message was flagged as toxic
   * @param {object} params - Email parameters
   */
  async sendUserNotification(params) {
    const {
      userEmail,
      userName,
      message,
      toxicityScore,
      toxicCategory,
      confidence,
      flaggedAt,
    } = params;

    if (!this.initialized) {
      logger.warn('Email service not initialized, notification not sent');
      return false;
    }

    try {
      const htmlContent = this.generateUserEmailHTML({
        userName,
        message,
        toxicityScore,
        toxicCategory,
        confidence,
        flaggedAt,
      });

      const mailOptions = {
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to: userEmail,
        subject: '[⚠️ Warning] Toxic Content Detected in Your Message',
        html: htmlContent,
        text: this.generateUserEmailText({
          userName,
          message,
          toxicityScore,
          toxicCategory,
          confidence,
        }),
      };

      const info = await this.transporter.sendMail(mailOptions);
      logger.info('User notification email sent', { messageId: info.messageId });
      return true;
    } catch (error) {
      logger.error('Failed to send user notification email', { error: error.message });
      return false;
    }
  }

  /**
   * Send email notification to admin/moderator about flagged toxic content
   * @param {object} params - Email parameters
   */
  async sendAdminNotification(params) {
    const {
      adminEmail,
      userName,
      userId,
      userEmail,
      message,
      toxicityScore,
      toxicCategory,
      confidence,
      messageId,
      flaggedAt,
    } = params;

    if (!this.initialized) {
      logger.warn('Email service not initialized for admin notification');
      return false;
    }

    try {
      const htmlContent = this.generateAdminEmailHTML({
        userName,
        userId,
        userEmail,
        message,
        toxicityScore,
        toxicCategory,
        confidence,
        messageId,
        flaggedAt,
      });

      const mailOptions = {
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to: adminEmail,
        subject: `[ALERT] Toxic Content Detected - ${toxicCategory}`,
        html: htmlContent,
        text: this.generateAdminEmailText({
          userName,
          userId,
          userEmail,
          message,
          toxicityScore,
          toxicCategory,
          messageId,
          flaggedAt,
        }),
      };

      const info = await this.transporter.sendMail(mailOptions);
      logger.info('Admin notification email sent', { messageId: info.messageId });
      return true;
    } catch (error) {
      logger.error('Failed to send admin notification email', { error: error.message });
      return false;
    }
  }

  /**
   * Send notification to multiple admins
   * @param {object} params - Email parameters
   * @param {array} adminEmails - List of admin emails
   */
  async sendToMultipleAdmins(params, adminEmails) {
    const results = [];
    for (const adminEmail of adminEmails) {
      const result = await this.sendAdminNotification({
        ...params,
        adminEmail,
      });
      results.push(result);
    }
    return results;
  }

  /**
   * Generate HTML email content for user notification
   */
  generateUserEmailHTML(params) {
    const { userName, message, toxicityScore, toxicCategory, confidence, flaggedAt } = params;
    
    return `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        body { font-family: Arial, sans-serif; background-color: #f5f5f5; }
        .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; padding: 20px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
        .header { border-bottom: 3px solid #e74c3c; padding-bottom: 15px; margin-bottom: 20px; }
        .title { color: #e74c3c; font-size: 24px; font-weight: bold; }
        .content { color: #333; line-height: 1.6; }
        .warning-box { background-color: #ffe6e6; border-left: 4px solid #e74c3c; padding: 15px; margin: 15px 0; }
        .message-box { background-color: #f9f9f9; border: 1px solid #ddd; padding: 15px; margin: 15px 0; word-wrap: break-word; font-style: italic; }
        .details { background-color: #f0f0f0; padding: 15px; margin: 15px 0; border-radius: 4px; }
        .detail-item { margin: 8px 0; }
        .detail-label { font-weight: bold; color: #333; }
        .detail-value { color: #666; }
        .score-bar { width: 100%; height: 24px; background-color: #ddd; border-radius: 4px; overflow: hidden; margin: 8px 0; }
        .score-fill { height: 100%; background-color: #e74c3c; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; transition: width 0.3s; }
        .footer { color: #999; font-size: 12px; border-top: 1px solid #eee; padding-top: 15px; margin-top: 20px; }
        .button { display: inline-block; background-color: #3498db; color: white; padding: 10px 20px; text-decoration: none; border-radius: 4px; margin-top: 10px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <div class="title">⚠️ Content Warning</div>
        </div>
        <div class="content">
            <p>Hello <strong>${userName}</strong>,</p>
            
            <div class="warning-box">
                <p><strong>Our system has detected that one of your recent messages contains language that may be considered toxic or cyberbullying.</strong></p>
            </div>
            
            <h3>Your Message:</h3>
            <div class="message-box">
                "${message}"
            </div>
            
            <h3>Analysis Details:</h3>
            <div class="details">
                <div class="detail-item">
                    <span class="detail-label">Detected Category:</span>
                    <span class="detail-value">${toxicCategory}</span>
                </div>
                <div class="detail-item">
                    <span class="detail-label">Toxicity Score:</span>
                    <div class="score-bar">
                        <div class="score-fill" style="width: ${toxicityScore}%;">
                            ${Math.round(toxicityScore)}%
                        </div>
                    </div>
                </div>
                <div class="detail-item">
                    <span class="detail-label">Confidence:</span>
                    <span class="detail-value">${Math.round(confidence * 100)}%</span>
                </div>
                <div class="detail-item">
                    <span class="detail-label">Flagged At:</span>
                    <span class="detail-value">${new Date(flaggedAt).toLocaleString()}</span>
                </div>
            </div>
            
            <p>We take community safety seriously. Please review our <strong>Community Guidelines</strong> to ensure your future messages maintain respectful and constructive communication.</p>
            
            <p>If you believe this message was flagged incorrectly, please contact our support team for review.</p>
            
            <p>Best regards,<br><strong>Safe Chat AI - Community Safety Team</strong></p>
        </div>
        <div class="footer">
            <p>This is an automated message. Please do not reply to this email. If you need support, visit our help center.</p>
        </div>
    </div>
</body>
</html>
    `;
  }

  /**
   * Generate text email content for user notification
   */
  generateUserEmailText(params) {
    const { userName, message, toxicityScore, toxicCategory, confidence } = params;
    
    return `
Hello ${userName},

Our system has detected that one of your recent messages contains language that may be considered toxic or cyberbullying.

Your Message:
"${message}"

Analysis Details:
- Detected Category: ${toxicCategory}
- Toxicity Score: ${Math.round(toxicityScore)}%
- Confidence: ${Math.round(confidence * 100)}%

We take community safety seriously. Please review our Community Guidelines to ensure your future messages maintain respectful and constructive communication.

If you believe this message was flagged incorrectly, please contact our support team for review.

Best regards,
Safe Chat AI - Community Safety Team

---
This is an automated message. Please do not reply to this email.
    `;
  }

  /**
   * Generate HTML email content for admin notification
   */
  generateAdminEmailHTML(params) {
    const {
      userName,
      userId,
      userEmail,
      message,
      toxicityScore,
      toxicCategory,
      confidence,
      messageId,
      flaggedAt,
    } = params;

    return `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        body { font-family: Arial, sans-serif; background-color: #f5f5f5; }
        .container { max-width: 700px; margin: 0 auto; background-color: #ffffff; padding: 20px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
        .header { border-bottom: 3px solid #c0392b; padding-bottom: 15px; margin-bottom: 20px; background-color: #ffe6e6; }
        .title { color: #c0392b; font-size: 24px; font-weight: bold; }
        .alert-badge { display: inline-block; background-color: #e74c3c; color: white; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: bold; }
        .content { color: #333; line-height: 1.6; }
        .message-box { background-color: #f9f9f9; border-left: 4px solid #e74c3c; padding: 15px; margin: 15px 0; word-wrap: break-word; }
        .details-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        .details-table th { background-color: #ecf0f1; text-align: left; padding: 10px; border-bottom: 2px solid #bdc3c7; }
        .details-table td { padding: 10px; border-bottom: 1px solid #ecf0f1; }
        .score-bar { width: 100%; height: 24px; background-color: #e74c3c; border-radius: 4px; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; }
        .severity-critical { color: #c0392b; font-weight: bold; }
        .severity-high { color: #e74c3c; font-weight: bold; }
        .severity-medium { color: #f39c12; font-weight: bold; }
        .action-button { display: inline-block; background-color: #3498db; color: white; padding: 10px 20px; text-decoration: none; border-radius: 4px; margin-top: 10px; margin-right: 10px; }
        .footer { color: #999; font-size: 12px; border-top: 1px solid #eee; padding-top: 15px; margin-top: 20px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <div class="title">🚨 ALERT: Toxic Content Detected</div>
            <span class="alert-badge">${toxicCategory.toUpperCase()}</span>
        </div>
        <div class="content">
            <p><strong>A new message has been flagged as toxic and requires your attention.</strong></p>
            
            <table class="details-table">
                <tr>
                    <th>Field</th>
                    <th>Value</th>
                </tr>
                <tr>
                    <td><strong>User Name</strong></td>
                    <td>${userName}</td>
                </tr>
                <tr>
                    <td><strong>User ID</strong></td>
                    <td><code>${userId}</code></td>
                </tr>
                <tr>
                    <td><strong>User Email</strong></td>
                    <td><a href="mailto:${userEmail}">${userEmail}</a></td>
                </tr>
                <tr>
                    <td><strong>Message ID</strong></td>
                    <td><code>${messageId}</code></td>
                </tr>
                <tr>
                    <td><strong>Flagged At</strong></td>
                    <td>${new Date(flaggedAt).toLocaleString()}</td>
                </tr>
                <tr>
                    <td><strong>Toxic Category</strong></td>
                    <td><span class="severity-high">${toxicCategory}</span></td>
                </tr>
                <tr>
                    <td><strong>Toxicity Score</strong></td>
                    <td>
                        <div class="score-bar">${Math.round(toxicityScore)}%</div>
                    </td>
                </tr>
                <tr>
                    <td><strong>Confidence</strong></td>
                    <td>${Math.round(confidence * 100)}%</td>
                </tr>
            </table>

            <h3>Flagged Message:</h3>
            <div class="message-box">
                "${message}"
            </div>

            <h3>Recommended Actions:</h3>
            <ul>
                <li>Review the message and user history</li>
                <li>Take appropriate moderation action (warn, mute, or ban)</li>
                <li>Consider user's violation history</li>
                <li>Send appropriate response to user</li>
            </ul>

            <div style="margin-top: 20px;">
                <a href="${process.env.ADMIN_PANEL_URL || 'http://localhost:5173/admin'}/moderation/${messageId}" class="action-button">Review in Admin Panel</a>
            </div>
        </div>
        <div class="footer">
            <p>This is an automated alert from the Safe Chat AI moderation system.</p>
            <p>Timestamp: ${new Date().toISOString()}</p>
        </div>
    </div>
</body>
</html>
    `;
  }

  /**
   * Generate text email content for admin notification
   */
  generateAdminEmailText(params) {
    const {
      userName,
      userId,
      userEmail,
      message,
      toxicityScore,
      toxicCategory,
      messageId,
      flaggedAt,
    } = params;

    return `
ALERT: Toxic Content Detected

A new message has been flagged as toxic and requires your attention.

DETAILS:
--------
User Name: ${userName}
User ID: ${userId}
User Email: ${userEmail}
Message ID: ${messageId}
Flagged At: ${new Date(flaggedAt).toLocaleString()}

ANALYSIS:
---------
Toxic Category: ${toxicCategory}
Toxicity Score: ${Math.round(toxicityScore)}%

FLAGGED MESSAGE:
----------------
"${message}"

RECOMMENDED ACTIONS:
--------------------
1. Review the message and user history
2. Take appropriate moderation action (warn, mute, or ban)
3. Consider user's violation history
4. Send appropriate response to user

Review online: ${process.env.ADMIN_PANEL_URL || 'http://localhost:5173/admin'}/moderation/${messageId}

---
This is an automated alert from the Safe Chat AI moderation system.
    `;
  }
}

module.exports = EmailService;
