# Email Notification System - Implementation & Setup Guide

## Quick Start (5 Minutes)

### Step 1: Copy Environment Configuration

```bash
cd backend
cp .env.example .env
```

### Step 2: Get Gmail App Password

1. Go to https://myaccount.google.com/apppasswords
2. Select: **Mail** → **Windows Computer**
3. Click **Generate**
4. Copy the 16-character password (remove spaces)

### Step 3: Configure .env File

```bash
# Open .env and update these values:

EMAIL_PROVIDER=gmail
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com                    # Your Gmail address
SMTP_PASSWORD=xxxx xxxx xxxx xxxx                 # 16-char app password (remove spaces)
EMAIL_FROM=noreply@example.com                    # Display email
ADMIN_EMAILS=admin@example.com,moderator@example.com  # Comma-separated

TOXICITY_THRESHOLD=0.70
EMAIL_RATE_LIMIT_MAX=5
EMAIL_RATE_LIMIT_WINDOW=3600000

LOG_TO_FILE=true
LOG_DIR=./logs
LOG_LEVEL=info
```

### Step 4: Install Dependencies (if not already done)

```bash
npm install
```

### Step 5: Start Backend

```bash
npm start
```

Watch the console output for:
```
✅ Email service initialized successfully
```

## Complete Setup Guide

### I. Email Provider Configuration

#### Option A: Gmail SMTP (Recommended for testing)

**Prerequisites:**
- Gmail account with 2-Factor Authentication enabled
- Access to Google Account settings

**Steps:**

1. **Enable 2-Factor Authentication**
   - Go to https://myaccount.google.com/security
   - Click "2-Step Verification"
   - Follow the setup wizard
   - Confirm with your phone

2. **Generate App-Specific Password**
   - Go to https://myaccount.google.com/apppasswords
   - You should see a dropdown menu "Select the app and device you want to generate the app password for"
   - Choose: `Mail` → `Windows Computer` (or your platform)
   - Click `Generate`
   - Gmail will display a 16-character password: `xxxx xxxx xxxx xxxx`
   - Copy this password (it won't be shown again)

3. **Configure .env**
   ```env
   EMAIL_PROVIDER=gmail
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-email@gmail.com
   SMTP_PASSWORD=xxxxxxxxxxxx  # Paste your 16-char password here (remove spaces)
   EMAIL_FROM=noreply@safechatai.com
   ```

4. **Test Connection**
   ```bash
   cd backend
   npm start
   # Watch for: ✅ Email service initialized successfully
   ```

#### Option B: SendGrid (Recommended for production)

**Prerequisites:**
- SendGrid account (free tier available at https://sendgrid.com)
- API key with Mail Send permissions

**Steps:**

1. **Create SendGrid Account**
   - Sign up at https://sendgrid.com

2. **Create API Key**
   - Log in to SendGrid
   - Go to **Settings** → **API Keys**
   - Click **Create API Key**
   - Choose "Full Access" or select "Mail Send"
   - Copy the API key (starts with `SG.`)

3. **Configure .env**
   ```env
   EMAIL_PROVIDER=sendgrid
   SENDGRID_API_KEY=SG.your_api_key_here
   EMAIL_FROM=noreply@safechatai.com
   ADMIN_EMAILS=admin@example.com,moderator@example.com
   ```

4. **Verify Sender Identity**
   - SendGrid requires you to verify your "From" address
   - Go to **Settings** → **Sender Authentication**
   - Add and verify your domain or single sender identity
   - Use that email in SMTP_USER/EMAIL_FROM

#### Option C: Custom SMTP Server

For Office 365, AWS SES, or other SMTP servers:

```env
EMAIL_PROVIDER=smtp
SMTP_HOST=your-smtp-server.com
SMTP_PORT=587  # Usually 587 (TLS) or 465 (SSL)
SMTP_SECURE=false  # true for port 465, false for 587
SMTP_USER=your-username@example.com
SMTP_PASSWORD=your-app-password
EMAIL_FROM=noreply@example.com
```

### II. Admin Email Configuration

### Setting Up Admin Emails

The system sends alert emails to administrators when toxic content is detected. Configure multiple admin emails:

```env
# Single admin
ADMIN_EMAILS=admin@example.com

# Multiple admins (comma-separated)
ADMIN_EMAILS=admin@example.com,moderator@example.com,safety-team@example.com
```

**Recommended Setup:**
1. Create a dedicated moderation team email list
2. Add primary admin and backup moderators
3. Test that all admins receive notifications

### Toxicity Threshold Configuration

```env
# Scale: 0.0 to 1.0
# Recommended: 0.70 (70%)

TOXICITY_THRESHOLD=0.70   # Moderate - catches most toxic content
# TOXICITY_THRESHOLD=0.80  # Lenient - only clear violations
# TOXICITY_THRESHOLD=0.60  # Strict - catches subtle violations
```

**Guidance:**
- `0.60`: Very strict (more false positives, catches subtle toxicity)
- `0.70`: Recommended default (good balance)
- `0.80`: Lenient (may miss some toxic content)

### Rate Limiting Configuration

```env
# Max emails per user per hour
EMAIL_RATE_LIMIT_MAX=5

# Time window in milliseconds
EMAIL_RATE_LIMIT_WINDOW=3600000  # 1 hour

# Examples:
# 5 emails per hour: EMAIL_RATE_LIMIT_MAX=5, EMAIL_RATE_LIMIT_WINDOW=3600000
# 10 emails per day: EMAIL_RATE_LIMIT_MAX=10, EMAIL_RATE_LIMIT_WINDOW=86400000
# 1 email per 10 minutes: EMAIL_RATE_LIMIT_MAX=1, EMAIL_RATE_LIMIT_WINDOW=600000
```

### III. Testing the Email System

#### Manual API Test

```bash
# Start backend
npm start

# In another terminal, test the API:

# Test without authentication (if not required):
curl -X POST http://localhost:4000/api/messages/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "text": "I hate this stupid system",
    "conversation_id": "test-conv-123"
  }'

# Test with authentication:
curl -X POST http://localhost:4000/api/messages/analyze \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN_HERE" \
  -d '{
    "text": "I hate this stupid system",
    "conversation_id": "test-conv-123"
  }'
```

**Expected Response:**
```json
{
  "success": true,
  "flagged": true,
  "flagged_message_id": "60c8e8e8e8e8e8e8e8e8e8",
  "analysis": {
    "toxicity_score": 0.85,
    "primary_category": "hate_speech",
    "confidence": 0.92,
    "categories": {
      "toxic": 0.3,
      "severe_toxic": 0.85,
      "insult": 0.7,
      "threat": 0.1,
      "obscene": 0.2,
      "hate_speech": 0.85,
      "cyberbullying": 0.65,
      "harassment": 0.55,
      "abuse": 0.4,
      "identity_hate": 0.3
    }
  },
  "notifications": {
    "user_notification_sent": true,
    "admin_notifications_sent": 2
  }
}
```

#### Check Flagged Messages

```bash
# Get all flagged messages
curl http://localhost:4000/api/flagged-messages \
  -H "Authorization: Bearer YOUR_TOKEN"

# Get pending messages
curl "http://localhost:4000/api/flagged-messages?status=pending" \
  -H "Authorization: Bearer YOUR_TOKEN"

# Get stats
curl http://localhost:4000/api/toxicity-alerts/stats \
  -H "Authorization: Bearer YOUR_TOKEN"
```

#### Test Email Delivery

1. **Check Inbox**
   - Look for emails from: `noreply@example.com`
   - Check subject: `[⚠️ Warning] Toxic Content Detected in Your Message`

2. **Check Spam Folder**
   - If emails don't arrive in inbox, check Spam/Promotions
   - Mark as "Not Spam" to improve delivery

3. **Monitor Backend Logs**
   - Look for: `Email sent successfully to user@example.com`
   - Any errors will appear in console

#### Create Test Script

**backend/test-email.js:**

```javascript
const { analyzeMessageAndNotify } = require('./services/toxicMessageHandler');

const testMessages = [
  {
    text: 'I really hate this system',
    category: 'hate_speech'
  },
  {
    text: 'You are such an idiot',
    category: 'insult'
  },
  {
    text: 'I will hurt you',
    category: 'threat'
  },
  {
    text: 'This is a nice message',
    category: 'clean'
  }
];

async function runTests() {
  console.log('🧪 Starting email notification tests...\n');

  for (const msg of testMessages) {
    try {
      console.log(`\n📧 Testing: "${msg.text.substring(0, 50)}..."`);
      
      const result = await analyzeMessageAndNotify(
        msg.text,
        'test-user-' + Date.now(),
        'test-conversation'
      );

      console.log(`✅ Result:`, {
        flagged: result.flagged,
        score: result.analysis?.toxicity_score,
        category: result.analysis?.primary_category,
        user_notified: result.notifications?.user_notification_sent
      });

      // Wait between tests to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch (error) {
      console.error(`❌ Error:`, error.message);
    }
  }

  console.log('\n✅ All tests completed!');
}

// Run if called directly
if (require.main === module) {
  runTests().catch(console.error);
}

module.exports = { runTests };
```

**Run Tests:**
```bash
cd backend
node test-email.js
```

### IV. Monitoring & Logs

#### View Logs in Real-Time

```bash
# View all logs
tail -f logs/all-logs.log

# View only analysis logs
tail -f logs/message_analysis.log

# View only flagged message logs
tail -f logs/flagged_messages.log

# Count flagged messages today
grep "$(date +%Y-%m-%d)" logs/flagged_messages.log | wc -l
```

#### Log File Locations

```
backend/logs/
├── all-logs.log              # All events
├── message_analysis.log      # Toxicity analysis results
└── flagged_messages.log      # Flagged message creation
```

#### Sample Log Entries

**Analysis Log:**
```json
{
  "timestamp": "2026-03-14T10:30:45.123Z",
  "action": "message_analyzed",
  "profile_name": "john_doe",
  "text": "I hate the system",
  "toxicity_score": 0.85,
  "primary_category": "hate_speech",
  "confidence": 0.92,
  "analysis_time_ms": 245
}
```

**Flagged Message Log:**
```json
{
  "timestamp": "2026-03-14T10:30:47.456Z",
  "action": "message_flagged",
  "flagged_message_id": "a1b2c3d4-e5f6-47g8-h9i0-j1k2l3m4n5o6",
  "user_id": "user-123",
  "username": "john_doe",
  "email": "john@example.com",
  "message": "I hate the system",
  "toxicity_score": 0.85,
  "primary_category": "hate_speech",
  "user_notification_sent": true,
  "admin_notifications_sent": 2,
  "notification_emails": ["admin@example.com", "moderator@example.com"],
  "ratelimit_hit": false
}
```

### V. Database Verification

#### Connect to MongoDB

```bash
# Using MongoDB Shell
mongosh

# Select database
use safechatai

# View flagged messages
db.toxic_flagged_messages.find().pretty()

# Count total flagged
db.toxic_flagged_messages.countDocuments()

# Find by status
db.toxic_flagged_messages.find({ moderation_status: 'pending' }).pretty()

# Get statistics
db.toxic_flagged_messages.aggregate([
  {
    $group: {
      _id: "$primary_category",
      count: { $sum: 1 },
      avg_score: { $avg: "$toxicity_score" }
    }
  }
]).pretty()
```

#### Check Notification Status

```javascript
// Find messages where user notification failed
db.toxic_flagged_messages.find({
  user_notification_sent: false
}).pretty()

// Find all admin notifications sent
db.toxic_flagged_messages.find({
  admin_notification_sent: true
})
.project({
  username: 1,
  admin_emails_notified: 1,
  created_at: 1
})
.pretty()
```

### VI. Integration with Chat System

#### Step 1: Update Message Handler

Edit **backend/index.js** or your message route handler:

```javascript
const { analyzeMessageAndNotify } = require('./services/toxicMessageHandler');

// When user sends a message
socket.on('send_message', async (data) => {
  const { content, conversationId } = data;
  const userId = socket.user.id;

  try {
    // Analyze message for toxicity
    const analysis = await analyzeMessageAndNotify(
      content,
      userId,
      conversationId
    );

    // If flagged and high toxicity, decide what to do
    if (analysis.flagged && analysis.analysis.toxicity_score > 0.85) {
      // Option 1: Block message completely
      socket.emit('message_blocked', {
        reason: 'Toxic content detected',
        category: analysis.analysis.primary_category
      });
      return;
    }

    // Option 2: Allow message but warn user
    if (analysis.flagged) {
      socket.emit('message_warned', {
        message: 'Your message was flagged for review',
        category: analysis.analysis.primary_category
      });
    }

    // Save and broadcast message
    const message = await Message.create({
      content,
      userId,
      conversationId,
      flagged: analysis.flagged,
      flagged_message_id: analysis.flagged_message_id
    });

    socket.emit('message_sent', message);
  } catch (error) {
    socket.emit('error', 'Failed to send message');
  }
});
```

#### Step 2: Frontend Display Warnings

```typescript
// React component to show warnings
function ChatMessage({ message, isFlagged }) {
  if (isFlagged) {
    return (
      <div className="message message-flagged">
        <div className="warning-badge">
          ⚠️ This message was flagged for review
        </div>
        <p className="message-content">{message.content}</p>
        <small>You and moderators have been notified.</small>
      </div>
    );
  }

  return (
    <div className="message">
      <p className="message-content">{message.content}</p>
    </div>
  );
}
```

### VII. Deployment Checklist

- [ ] Created `.env` file with all required variables
- [ ] Configured email provider (Gmail/SendGrid/SMTP)
- [ ] Set ADMIN_EMAILS with moderator addresses
- [ ] Updated TOXICITY_THRESHOLD based on testing
- [ ] Tested email delivery (sent and received)
- [ ] Configured rate limiting values
- [ ] Enabled LOG_TO_FILE for production
- [ ] Set LOG_LEVEL to 'info' (or 'warn' for quiet)
- [ ] Verified MongoDB connection
- [ ] Tested API endpoints with curl
- [ ] Integrated toxicity analysis into message flow
- [ ] Created admin panel for reviewing flagged messages
- [ ] Set up monitoring/alerting for email failures
- [ ] Documented internal procedures for moderators
- [ ] Communicated policy changes to users

### VIII. Troubleshooting

#### Problem: Email service fails to initialize

**Solution:**
```bash
# Check .env file for typos
grep SMTP .env

# Verify SMTP credentials work:
telnet smtp.gmail.com 587

# Check logs
tail -f logs/all-logs.log

# Restart backend
npm start
```

#### Problem: Emails not arriving

**Checklist:**
- [ ] Check inbox and spam folder
- [ ] Verify EMAIL_FROM domain is authorized
- [ ] Check rate limiting isn't blocking (see logs)
- [ ] Confirm admin email addresses in .env
- [ ] Test with different recipient (check if issue is global)
- [ ] For SendGrid: verify domain is authenticated

#### Problem: Too many false positives

**Solution:**
1. Increase TOXICITY_THRESHOLD:
   ```env
   TOXICITY_THRESHOLD=0.75  # from 0.70
   ```
2. Review flagged messages for patterns
3. Update fallback keyword lists if needed
4. Collect feedback for model retraining

#### Problem: Rate limiting blocking legitimate users

**Solution:**
```env
# Increase limits temporarily for testing
EMAIL_RATE_LIMIT_MAX=20        # from 5
EMAIL_RATE_LIMIT_WINDOW=7200000 # 2 hours instead of 1
```

**Or** implement category-based limits in toxicMessageHandler.js

#### Problem: MongoDB connection issues

**Check:**
```bash
# Verify MongoDB is running
mongosh

# Check connection string in .env
grep MONGODB .env

# Test connection from Node.js
node -e "require('mongoose').connect(process.env.MONGODB_URI); console.log('Connected!')"
```

### IX. Performance Optimization

#### Enable Email Queuing (for high volume)

```javascript
// backend/services/emailQueue.js
const Queue = require('bull');
const emailService = require('./emailService');

const emailQueue = new Queue('emails', process.env.REDIS_URL);

emailQueue.process(async (job) => {
  return await emailService.sendUserNotification(job.data);
});

// In toxicMessageHandler.js:
await emailQueue.add(notificationData, {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000
  }
});
```

**Install Queue Support:**
```bash
npm install bull redis
```

#### Configure Connection Pooling

```env
# For high-traffic systems
NODE_OPTIONS=--max_old_space_size=2048
```

#### Monitor Performance

```bash
# Check email send times
grep "Email sent successfully" logs/all-logs.log | \
  awk '{print $NF}' | \
  sort -n | \
  tail -1
```

### X. Next Steps

1. **Create Admin Dashboard** - Build UI to view/manage flagged messages
2. **Implement Appeals** - Allow users to contest false positives
3. **Add Webhooks** - Send alerts to external systems
4. **Enable Customization** - Let admins adjust settings via UI
5. **Add Metrics Export** - CSV/JSON reports for compliance
6. **Setup Alerts** - Get notified when email service fails
7. **Train Custom Model** - Improve accuracy with internal data

## Support

For help with setup:
- Check backend/EMAIL_NOTIFICATION_SYSTEM.md for detailed docs
- Review logs in backend/logs/ for error messages
- Test endpoints with provided curl commands
- Create GitHub issue if problems persist
