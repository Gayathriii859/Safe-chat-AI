# Email Notification System for Toxic Content Detection

## Overview

The Safe Chat AI system includes a comprehensive automatic email notification system that detects toxic and cyberbullying content in real-time and sends automated alerts to both users and administrators.

## Features

✅ **Automatic Toxic Content Detection** - Uses trained ML models to identify toxic messages
✅ **Dual Email Notifications** - Sends alerts to both the user and administrators
✅ **Rate Limiting** - Prevents email flooding with configurable limits
✅ **Multiple Email Providers** - Supports Gmail SMTP, custom SMTP, and SendGrid
✅ **10 Toxicity Categories** - Detects toxic, severe_toxic, insult, threat, obscene, hate_speech, cyberbullying, harassment, abuse, identity_hate
✅ **Flagged Message Database** - Stores all flagged messages with detailed metadata
✅ **Admin Dashboard Integration** - Provides moderation panel for reviewing flags
✅ **Comprehensive Logging** - Logs all analysis and flagging activities
✅ **Fallback Analysis** - Uses pattern matching if ML model unavailable

## System Architecture

### 1. Email Service (`backend/services/emailService.js`)

The EmailService class handles all email sending functionality with support for multiple providers:

```javascript
// Initialize email service
const emailService = new EmailService();

// Send user notification
await emailService.sendUserNotification({
  userEmail: 'user@example.com',
  userName: 'John Doe',
  message: 'toxic message text',
  toxicity_score: 85,
  toxicity_category: 'hate_speech',
  confidence: 0.92,
  flaggedAt: new Date().toISOString()
});

// Send admin notification
await emailService.sendAdminNotification({
  adminEmail: 'admin@example.com',
  userName: 'John Doe',
  userId: 'user-id-123',
  userEmail: 'user@example.com',
  message: 'toxic message text',
  toxicity_score: 85,
  toxicity_category: 'hate_speech',
  confidence: 0.92,
  messageId: 'msg-123',
  flaggedAt: new Date().toISOString()
});
```

**Features:**
- Rate limiting: Default 5 emails per user per hour
- HTML and plain text email templates
- Visual toxicity score visualization with progress bars
- Error handling and retry logic
- Support for multiple admin email addresses

### 2. Toxic Message Handler (`backend/services/toxicMessageHandler.js`)

Orchestrates the entire toxic content detection and notification workflow:

```javascript
const { analyzeMessageAndNotify } = require('../services/toxicMessageHandler');

// Analyze message and trigger notifications if toxic
const result = await analyzeMessageAndNotify(
  messageText,      // The message to analyze
  userId,          // User ID of the sender
  conversationId   // Optional conversation ID
);

// Result includes:
// {
//   success: true,
//   flagged: true,                    // Whether message is toxic
//   flagged_message_id: 'msg-uuid',
//   analysis: {
//     toxicity_score: 0.85,          // 0-1 scale
//     primary_category: 'hate_speech',
//     confidence: 0.92,
//     categories: {                   // All 10 categories
//       toxic: 0.3,
//       severe_toxic: 0.85,
//       ... 
//     }
//   },
//   notifications: {
//     user_notification_sent: true,
//     admin_notifications_sent: 2
//   }
// }
```

**Key Functions:**
- `analyzeMessageAndNotify()` - Main analysis and notification trigger
- `performToxicityAnalysis()` - ML model toxicity scoring
- `callPythonAnalysisAPI()` - Integration with Python ML API
- `getFallbackAnalysis()` - Pattern matching when model unavailable
- `logAnalysis()` - Comprehensive logging system

### 3. Toxic Flagged Message Model (`backend/models/toxic_flagged_message.js`)

MongoDB schema for storing flagged toxic messages:

```javascript
{
  id: String,                    // Unique ID
  message_id: String,            // Original message ID
  conversation_id: String,       // Conversation context
  user_id: String,               // User who sent the message
  username: String,              // Username for quick reference
  email: String,                 // User email
  message_content: String,       // The actual message text
  toxicity_score: Number,        // 0-1 scale
  toxic_categories: {            // All 10 categories with scores
    toxic: 0.3,
    severe_toxic: 0.85,
    insult: 0.2,
    // ... 10 total
  },
  primary_category: String,      // Most toxic category
  confidence: Number,            // Model confidence 0-1
  model_version: String,         // Which model was used
  user_notification_sent: Boolean,
  user_notification_at: Date,
  admin_notification_sent: Boolean,
  admin_notification_at: Date,
  admin_emails_notified: [String],
  notification_attempts: Number,
  moderation_status: String,     // pending|reviewed|resolved|dismissed
  moderator_action: String,      // Action taken by moderator
  moderator_id: String,          // Which admin took action
  created_at: Date,
  updated_at: Date
}
```

### 4. Toxicity Alerts API Routes (`backend/routes/toxicityAlerts.js`)

RESTful API endpoints for message analysis and flagged message management:

#### Analyze Message
```
POST /api/messages/analyze
Content-Type: application/json

{
  "text": "The message to analyze",
  "conversation_id": "optional-conversation-id"
}

Response:
{
  "success": true,
  "flagged": true,
  "flagged_message_id": "msg-uuid",
  "analysis": {
    "toxicity_score": 0.85,
    "primary_category": "hate_speech",
    "confidence": 0.92,
    "categories": { ... }
  },
  "notifications": {
    "user_notification_sent": true,
    "admin_notifications_sent": 2
  }
}
```

#### Get Flagged Messages
```
GET /api/flagged-messages?page=1&limit=20&status=pending&sort=toxicity_score

Response:
{
  "success": true,
  "data": [...],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 250,
    "pages": 13
  }
}
```

#### Get Message Details
```
GET /api/flagged-messages/:id

Response:
{
  "success": true,
  "data": { flagged message document }
}
```

#### Update Moderation Status
```
PATCH /api/flagged-messages/:id
Content-Type: application/json

{
  "moderation_status": "resolved",
  "moderator_action": "warned_user",
  "moderator_notes": "User has been sent a platform warning"
}
```

#### Get Statistics
```
GET /api/toxicity-alerts/stats

Response:
{
  "success": true,
  "stats": {
    "total_flagged": 150,
    "pending_review": 23,
    "resolved": 100,
    "by_category": [
      {
        "_id": "hate_speech",
        "count": 45,
        "avg_score": 0.87
      },
      ...
    ],
    "top_offenders": [
      {
        "_id": "user-id",
        "username": "john_doe",
        "email": "john@example.com",
        "count": 5,
        "avg_score": 0.82
      },
      ...
    ],
    "recent_trend_7days": [
      {
        "_id": "2026-03-14",
        "count": 12
      },
      ...
    ]
  }
}
```

#### Get User Toxicity History
```
GET /api/user-toxicity-history/:userId?page=1&limit=20

Response:
{
  "success": true,
  "data": {
    "history": [...],
    "pagination": { ... },
    "summary": {
      "total_flags": 5,
      "avg_score": 0.82,
      "max_score": 0.95,
      "categories": ["hate_speech", "insult", "harassment"]
    }
  }
}
```

## Configuration

### EmailService Initialization

The email service automatically initializes when the backend starts. Configuration is done via environment variables:

```bash
# Email Provider (gmail, smtp, sendgrid)
EMAIL_PROVIDER=smtp

# SMTP Server Configuration
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASSWORD=your-app-password

# From Address
EMAIL_FROM=noreply@safechatai.com

# Admin Emails (comma-separated)
ADMIN_EMAILS=admin@example.com,moderator@example.com

# Toxicity Threshold (0.0 - 1.0)
TOXICITY_THRESHOLD=0.70

# Rate Limiting
EMAIL_RATE_LIMIT_MAX=5
EMAIL_RATE_LIMIT_WINDOW=3600000  # 1 hour in milliseconds

# Logging
LOG_TO_FILE=true
LOG_DIR=./logs
LOG_LEVEL=info

# SendGrid API Key (if using SendGrid)
SENDGRID_API_KEY=your-sendgrid-api-key
```

### Email Provider Setup Guide

#### 1. Gmail SMTP Setup

1. **Enable 2-Factor Authentication** on your Gmail account
   - Go to https://myaccount.google.com/security
   - Enable 2-Step Verification

2. **Generate App Password**
   - Go to https://myaccount.google.com/apppasswords
   - Select "Mail" and "Windows Computer"
   - Copy the 16-character password

3. **Configure .env**
   ```
   EMAIL_PROVIDER=gmail
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-email@gmail.com
   SMTP_PASSWORD=your-16-char-password
   ```

4. **Allow Less Secure Apps** (Alternative if app password doesn't work)
   - Go to https://myaccount.google.com/lesssecureapps
   - Enable "Allow less secure apps"

#### 2. SendGrid Setup

1. **Create SendGrid Account**
   - Sign up at https://sendgrid.com

2. **Create API Key**
   - Go to Settings > API Keys
   - Create a new Full Access API key

3. **Configure .env**
   ```
   EMAIL_PROVIDER=sendgrid
   SENDGRID_API_KEY=SG.xxxxxxxxxxxxxxxxxxxxxx
   EMAIL_FROM=noreply@safechatai.com
   ```

#### 3. Custom SMTP Server

Configure any SMTP server (Office 365, AWS SES, etc.):

```
EMAIL_PROVIDER=smtp
SMTP_HOST=your-smtp-host.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-username
SMTP_PASSWORD=your-password
```

## Email Templates

### User Notification Email

**Email Features:**
- Prominent warning message
- The flagged message in a quoted box
- Toxicity score with visual progress bar
- Detected category
- Confidence level
- Timestamp
- Link to community guidelines
- Professional HTML formatting with red warning styling

**Subject:** `[⚠️ Warning] Toxic Content Detected in Your Message`

### Admin Notification Email

**Email Features:**
- Red alert header with category badge
- User information (name, ID, email)
- Message ID for tracking
- Toxicity score and confidence metrics
- Flagged message content
- Easy access link to admin panel
- Recommended moderation actions
- Timestamp of alert

**Subject:** `[ALERT] Toxic Content Detected - [CATEGORY]`

## Logging

All analysis and flagging activities are logged:

```javascript
// Analysis logs (message_analysis.log)
{
  "timestamp": "2026-03-14T10:30:45.123Z",
  "action": "message_analyzed",
  "profile_name": "john_doe",
  "toxicity_score": 0.85,
  "primary_category": "hate_speech",
  "confidence": 0.92
}

// Flagged message logs (flagged_messages.log)
{
  "timestamp": "2026-03-14T10:30:47.456Z",
  "action": "message_flagged",
  "flagged_message_id": "msg-uuid",
  "user_id": "user-uuid",
  "toxicity_score": 0.85,
  "primary_category": "hate_speech",
  "user_notification_sent": true,
  "admin_notification_sent": true
}
```

## Integration Examples

### 1. Direct Message Analysis in Backend

```javascript
const { analyzeMessageAndNotify } = require('../services/toxicMessageHandler');

// When user sends a message
app.post('/api/messages', authMiddleware, async (req, res) => {
  const { content } = req.body;
  const userId = req.user.id;

  // Analyze for toxicity and send notifications
  const analysis = await analyzeMessageAndNotify(content, userId);

  if (analysis.flagged) {
    // Message is flagged - you can optionally quarantine it
    return res.status(400).json({
      error: 'Message contains toxic content',
      flagged_message_id: analysis.flagged_message_id
    });
  }

  // Continue with normal message saving
  res.json({ success: true, data: message });
});
```

### 2. Batch Analysis for Multiple Messages

```javascript
const messages = [
  { text: 'message 1', userId: 'user-1' },
  { text: 'message 2', userId: 'user-2' },
  // ...
];

for (const msg of messages) {
  await analyzeMessageAndNotify(msg.text, msg.userId);
}
```

### 3. Frontend Integration

```typescript
// Frontend code to analyze message
async function analyzeMessage(text: string): Promise<AnalysisResult> {
  const response = await fetch('/api/messages/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ text })
  });

  return response.json();
}

// Usage
const result = await analyzeMessage(userMessage);
if (result.flagged) {
  showWarning(result.analysis.primary_category);
}
```

## Toxicity Score Interpretation

- **0.0 - 0.3**: Safe content - No toxicity detected
- **0.3 - 0.5**: Low toxicity - Minor concerns
- **0.5 - 0.7**: Medium toxicity - Warning recommended
- **0.7 - 0.85**: High toxicity - **User flagged and notified** (default threshold 0.70)
- **0.85 - 1.0**: Severe toxicity - Immediate action recommended

## Rate Limiting

By default, each user can receive a maximum of **5 email notifications per hour** to prevent:
- Email spam and complaintsMessage submission spam
- Mail server rate limiting issues
- Improved user experience

Configure via environment variables:
```
EMAIL_RATE_LIMIT_MAX=5          # Max emails per user
EMAIL_RATE_LIMIT_WINDOW=3600000 # Time window (1 hour = 3600000 ms)
```

## Moderation Workflow

1. **Message Sent** → Automatic toxicity analysis
2. **Toxicity Score ≥ 0.70** → Message flagged
3. **Flagged Flag Created** → Stored in ToxicFlaggedMessage collection
4. **Notifications Sent**:
   - User receives warning email with message content
   - Admins notified with moderation action options
5. **Moderator Reviews** → Updates moderation status
6. **Action Taken** → User warned, muted, or banned as appropriate

## Best Practices

### 1. Email Configuration
- Always use app-specific passwords for Gmail (never your main password)
- Use SendGrid or similar service for production reliability
- Monitor email delivery rates and bounces

### 2. Toxicity Threshold Tuning
- Start at 0.70 (70%) and adjust based on false positive rate
- Review logs daily to catch edge cases
- Provide user appeals process for false positives

### 3. Rate Limiting
- Keep default 5 emails/hour to prevent spam complaints
- Monitor user feedback about notification frequency
- Provide in-app notification preferences

### 4. Privacy & Compliance
- Store encrypted message content where possible
- Implement GDPR-compliant data retention policies
- Allow users to download/delete their flagged messages
- Log all moderator actions for audit trails

### 5. Monitoring
- Check email delivery status regularly
- Monitor admin notification response times
- Track false positive/negative rates
- Review toxicity category distribution

## Troubleshooting

### Issue: Emails not sending

**Solution:**
1. Check email service is initialized: `console.log('Email service initialized:', emailService.initialized)`
2. Verify SMTP credentials in .env file
3. Check firewall/network settings for SMTP port
4. Test with `npm run test:email` (if available)
5. Check logs for error messages

### Issue: Rate limiting blocking legitimate alerts

**Solution:**
1. Increase EMAIL_RATE_LIMIT_MAX in .env
2. Increase EMAIL_RATE_LIMIT_WINDOW for longer timeframes
3. Implement category-based rate limiting (higher for severe toxicity)

### Issue: Too many false positives

**Solution:**
1. Increase TOXICITY_THRESHOLD from 0.70 to 0.75 or 0.80
2. Review misclassified messages and retrain model
3. Adjust pattern matching weights in fallback analysis
4. Provide user feedback mechanism for model improvement

### Issue: Slow email sending

**Solution:**
1. Use SendGrid instead of SMTP for better performance
2. Implement async email queue if not already present
3. Check email server logs for bottlenecks
4. Consider batch email sending for multiple admins

## FutureEnhancements

- [ ] Email template customization via admin panel
- [ ] Multi-language email support
- [ ] SMS notifications for critical alerts
- [ ] Email scheduling (send at optimal times)
- [ ] Per-category email preferences
- [ ] Rich email attachments (PDFs, reports)
- [ ] Automated appeal/review process
- [ ] Machine learning email personalization
- [ ] Integration with external moderation services (Crisp, Talkwalker)
- [ ] Webhook support for third-party systems

## Support & Documentation

- Backend API Docs: See `/api` endpoints
- Model Documentation: See `backend/ml/README.md`
- Deployment Guide: See `DEPLOYMENT.md`
- Email Service Source: `backend/services/emailService.js`
- Example Configuration: `.env.example`

## License

This email notification system is part of Safe Chat AI and follows the same license as the parent project.
