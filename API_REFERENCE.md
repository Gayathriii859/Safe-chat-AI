# Email Notification System - API Reference

## Base URL

```
http://localhost:4000/api                    # Development
https://api.safechatai.com/api              # Production
```

## Authentication

All API endpoints require Bearer token authentication in the Authorization header:

```bash
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" http://localhost:4000/api/flagged-messages
```

## Response Format

All responses follow the standard JSON format:

```json
{
  "success": true,
  "data": { ... },
  "error": null,      // Only present on error
  "message": "..."    // Optional message
}
```

## Error Codes

- `400` - Bad Request (validation error)
- `401` - Unauthorized (missing/invalid token)
- `403` - Forbidden (insufficient permissions)
- `404` - Not Found
- `429` - Too Many Requests (rate limited)
- `500` - Internal Server Error
- `503` - Service Unavailable

---

## POST /api/messages/analyze

Analyze a message for toxic content and send notifications if flagged.

### Request

```http
POST /api/messages/analyze HTTP/1.1
Content-Type: application/json
Authorization: Bearer YOUR_JWT_TOKEN

{
  "text": "The message text to analyze (required, max 5000 chars)",
  "conversation_id": "optional-conversation-id",
  "user_metadata": {
    "platform": "web",           // Optional
    "language": "en",            // Optional
    "country": "US"              // Optional
  }
}
```

### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| text | string | Yes | Message text to analyze (max 5000 characters) |
| conversation_id | string | No | Associated conversation ID for context |
| user_metadata | object | No | Optional metadata about the user/message |

### Response - Message is Clean

```json
{
  "success": true,
  "flagged": false,
  "message": "Message analyzed successfully",
  "analysis": {
    "toxicity_score": 0.15,
    "primary_category": "none",
    "confidence": 0.98,
    "categories": {
      "toxic": 0.05,
      "severe_toxic": 0.01,
      "insult": 0.08,
      "threat": 0.02,
      "obscene": 0.03,
      "hate_speech": 0.01,
      "cyberbullying": 0.05,
      "harassment": 0.04,
      "abuse": 0.02,
      "identity_hate": 0.01
    }
  },
  "notifications": {
    "user_notification_sent": false,
    "admin_notifications_sent": 0
  }
}
```

### Response - Message is Flagged (Toxic)

```json
{
  "success": true,
  "flagged": true,
  "flagged_message_id": "60c8e8e8e8e8e8e8e8e8e8",
  "message": "Message flagged for toxicity",
  "analysis": {
    "toxicity_score": 0.87,
    "primary_category": "hate_speech",
    "confidence": 0.92,
    "categories": {
      "toxic": 0.3,
      "severe_toxic": 0.85,
      "insult": 0.7,
      "threat": 0.1,
      "obscene": 0.2,
      "hate_speech": 0.87,
      "cyberbullying": 0.65,
      "harassment": 0.55,
      "abuse": 0.4,
      "identity_hate": 0.3
    }
  },
  "notifications": {
    "user_notification_sent": true,
    "user_notification_at": "2026-03-14T10:30:47.456Z",
    "admin_notifications_sent": 2,
    "admin_notification_at": "2026-03-14T10:30:48.123Z",
    "notification_emails": [
      "admin@example.com",
      "moderator@example.com"
    ]
  }
}
```

### Response - Error

```json
{
  "success": false,
  "error": "VALIDATION_ERROR",
  "message": "Text field is required and must be a string"
}
```

### Common Errors

| Code | Error | Solution |
|------|-------|----------|
| 400 | Text field is required | Include `text` parameter |
| 400 | Text exceeds max length | Reduce message to < 5000 chars |
| 400 | Invalid conversation_id format | Use valid UUID format |
| 401 | Missing or invalid token | Provide valid Bearer token |
| 429 | Rate limit exceeded | Wait before making more requests |
| 500 | Internal server error | Check backend logs |

### Examples

#### cURL

```bash
# Analyze a toxic message
curl -X POST http://localhost:4000/api/messages/analyze \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIs..." \
  -d '{
    "text": "I hate this stupid system",
    "conversation_id": "conv-123"
  }'

# Analyze a clean message
curl -X POST http://localhost:4000/api/messages/analyze \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIs..." \
  -d '{
    "text": "This is a very nice message!"
  }'
```

#### JavaScript/Node.js

```javascript
const token = 'your-jwt-token';

async function analyzeMessage(text) {
  const response = await fetch('http://localhost:4000/api/messages/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      text,
      conversation_id: 'optional-id'
    })
  });

  const result = await response.json();
  
  if (result.flagged) {
    console.log(`⚠️ Message flagged: ${result.analysis.primary_category}`);
    console.log(`   Score: ${(result.analysis.toxicity_score * 100).toFixed(1)}%`);
    console.log(`   Emails sent: ${result.notifications.admin_notifications_sent}`);
  }
  
  return result;
}
```

#### Python/Requests

```python
import requests

token = 'your-jwt-token'
headers = {
    'Content-Type': 'application/json',
    'Authorization': f'Bearer {token}'
}

def analyze_message(text, conversation_id=None):
    data = {
        'text': text,
        'conversation_id': conversation_id
    }
    
    response = requests.post(
        'http://localhost:4000/api/messages/analyze',
        headers=headers,
        json=data
    )
    
    return response.json()

# Usage
result = analyze_message("I hate this system")
if result['flagged']:
    print(f"⚠️ Flagged: {result['analysis']['primary_category']}")
```

---

## GET /api/flagged-messages

List all flagged toxic messages with filtering and pagination.

### Request

```http
GET /api/flagged-messages?page=1&limit=20&status=pending&sort=-toxicity_score HTTP/1.1
Authorization: Bearer YOUR_JWT_TOKEN
```

### Query Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| page | integer | 1 | Page number (1-indexed) |
| limit | integer | 20 | Results per page (5-100) |
| status | string | - | Filter by status: `pending`, `reviewed`, `resolved`, `dismissed` |
| user_id | string | - | Filter by user ID |
| sort | string | -created_at | Sort field: `created_at`, `toxicity_score`, `username` |
| category | string | - | Filter by primary_category |
| min_score | number | - | Minimum toxicity score (0.0-1.0) |
| max_score | number | - | Maximum toxicity score (0.0-1.0) |
| date_from | ISO string | - | Messages from this date (e.g., 2026-03-14) |
| date_to | ISO string | - | Messages until this date |

### Response

```json
{
  "success": true,
  "data": [
    {
      "id": "60c8e8e8e8e8e8e8e8e8e8",
      "message_id": "msg-123456",
      "user_id": "user-789",
      "username": "john_doe",
      "email": "john@example.com",
      "message_content": "I hate this stupid system",
      "toxicity_score": 0.87,
      "primary_category": "hate_speech",
      "confidence": 0.92,
      "user_notification_sent": true,
      "admin_notification_sent": true,
      "moderation_status": "pending",
      "created_at": "2026-03-14T10:30:47.456Z",
      "updated_at": "2026-03-14T10:30:47.456Z"
    },
    {
      "id": "60c8e8e8e8e8e8e8e8e8e9",
      "message_id": "msg-123457",
      "user_id": "user-790",
      "username": "jane_doe",
      "email": "jane@example.com",
      "message_content": "You are such an idiot",
      "toxicity_score": 0.72,
      "primary_category": "insult",
      "confidence": 0.88,
      "user_notification_sent": true,
      "admin_notification_sent": true,
      "moderation_status": "pending",
      "created_at": "2026-03-14T11:15:22.789Z",
      "updated_at": "2026-03-14T11:15:22.789Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 245,
    "pages": 13,
    "has_next": true,
    "has_previous": false
  }
}
```

### Examples

#### Get all pending messages

```bash
curl "http://localhost:4000/api/flagged-messages?status=pending" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

#### Get high-toxicity messages sorted by score

```bash
curl "http://localhost:4000/api/flagged-messages?sort=-toxicity_score&min_score=0.85" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

#### Get messages from specific user

```bash
curl "http://localhost:4000/api/flagged-messages?user_id=user-789&limit=50" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

#### Get messages from last 7 days

```bash
TODAY=$(date +%Y-%m-%d)
WEEK_AGO=$(date -d "7 days ago" +%Y-%m-%d)

curl "http://localhost:4000/api/flagged-messages?date_from=$WEEK_AGO&date_to=$TODAY" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## GET /api/flagged-messages/:id

Get details for a specific flagged message.

### Request

```http
GET /api/flagged-messages/60c8e8e8e8e8e8e8e8e8e8 HTTP/1.1
Authorization: Bearer YOUR_JWT_TOKEN
```

### Response

```json
{
  "success": true,
  "data": {
    "id": "60c8e8e8e8e8e8e8e8e8e8",
    "message_id": "msg-123456",
    "conversation_id": "conv-456",
    "user_id": "user-789",
    "username": "john_doe",
    "email": "john@example.com",
    "message_content": "I hate this stupid system",
    "toxicity_score": 0.87,
    "toxic_categories": {
      "toxic": 0.3,
      "severe_toxic": 0.85,
      "insult": 0.7,
      "threat": 0.1,
      "obscene": 0.2,
      "hate_speech": 0.87,
      "cyberbullying": 0.65,
      "harassment": 0.55,
      "abuse": 0.4,
      "identity_hate": 0.3
    },
    "primary_category": "hate_speech",
    "confidence": 0.92,
    "model_version": "toxicity-v2",
    "model_name": "logistic_regression_10_datasets",
    "user_notification_sent": true,
    "user_notification_at": "2026-03-14T10:30:47.456Z",
    "admin_notification_sent": true,
    "admin_notification_at": "2026-03-14T10:30:48.123Z",
    "admin_emails_notified": ["admin@example.com", "moderator@example.com"],
    "notification_attempts": 1,
    "last_notification_attempt": "2026-03-14T10:30:48.123Z",
    "notification_error": null,
    "moderation_status": "pending",
    "moderator_action": null,
    "moderator_id": null,
    "moderator_notes": null,
    "resolved_at": null,
    "is_appeal": false,
    "appeal_reason": null,
    "created_at": "2026-03-14T10:30:47.456Z",
    "updated_at": "2026-03-14T10:30:47.456Z"
  }
}
```

### Example

```bash
curl "http://localhost:4000/api/flagged-messages/60c8e8e8e8e8e8e8e8e8e8" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## PATCH /api/flagged-messages/:id

Update moderation status and moderator actions for a flagged message.

### Request

```http
PATCH /api/flagged-messages/60c8e8e8e8e8e8e8e8e8e8 HTTP/1.1
Content-Type: application/json
Authorization: Bearer YOUR_JWT_TOKEN

{
  "moderation_status": "resolved",
  "moderator_action": "warned_user",
  "moderator_notes": "User has been sent a platform warning"
}
```

### Parameters

| Parameter | Type | Values | Description |
|-----------|------|--------|-------------|
| moderation_status | string | `pending`, `reviewed`, `resolved`, `dismissed` | Current status |
| moderator_action | string | `no_action`, `warned_user`, `muted_user`, `banned_user`, `deleted_message` | Action taken |
| moderator_notes | string | - | Notes about the moderation decision |

### Response

```json
{
  "success": true,
  "data": {
    "id": "60c8e8e8e8e8e8e8e8e8e8",
    "moderation_status": "resolved",
    "moderator_action": "warned_user",
    "moderator_id": "mod-123",
    "moderator_notes": "User has been sent a platform warning",
    "resolved_at": "2026-03-14T15:45:30.123Z",
    "updated_at": "2026-03-14T15:45:30.123Z"
  }
}
```

### Examples

#### Mark as reviewed (no action)

```bash
curl -X PATCH "http://localhost:4000/api/flagged-messages/60c8e8e8e8e8e8e8e8e8e8" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "moderation_status": "reviewed",
    "moderator_action": "no_action",
    "moderator_notes": "False positive - context was sarcasm"
  }'
```

#### Resolve with user warning

```bash
curl -X PATCH "http://localhost:4000/api/flagged-messages/60c8e8e8e8e8e8e8e8e8e8" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "moderation_status": "resolved",
    "moderator_action": "warned_user",
    "moderator_notes": "User warned via email. This is first offense."
  }'
```

#### Resolve with user mute

```bash
curl -X PATCH "http://localhost:4000/api/flagged-messages/60c8e8e8e8e8e8e8e8e8e8" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "moderation_status": "resolved",
    "moderator_action": "muted_user",
    "moderator_notes": "Multiple violations. User muted for 24 hours."
  }'
```

---

## GET /api/toxicity-alerts/stats

Get aggregated statistics about flagged messages.

### Request

```http
GET /api/toxicity-alerts/stats HTTP/1.1
Authorization: Bearer YOUR_JWT_TOKEN
```

### Response

```json
{
  "success": true,
  "stats": {
    "total_flagged": 1248,
    "pending_review": 34,
    "reviewed": 892,
    "resolved": 254,
    "dismissed": 68,
    "by_category": [
      {
        "_id": "hate_speech",
        "count": 342,
        "percentage": 27.4,
        "avg_score": 0.84
      },
      {
        "_id": "cyberbullying",
        "count": 287,
        "percentage": 23.0,
        "avg_score": 0.78
      },
      {
        "_id": "insult",
        "count": 213,
        "percentage": 17.1,
        "avg_score": 0.73
      },
      {
        "_id": "harassment",
        "count": 156,
        "percentage": 12.5,
        "avg_score": 0.81
      },
      {
        "_id": "severe_toxic",
        "count": 108,
        "percentage": 8.7,
        "avg_score": 0.88
      },
      {
        "_id": "threat",
        "count": 89,
        "percentage": 7.1,
        "avg_score": 0.86
      },
      {
        "_id": "toxic",
        "count": 45,
        "percentage": 3.6,
        "avg_score": 0.71
      },
      {
        "_id": "abuse",
        "count": 18,
        "percentage": 1.4,
        "avg_score": 0.75
      },
      {
        "_id": "obscene",
        "count": 8,
        "percentage": 0.6,
        "avg_score": 0.69
      },
      {
        "_id": "identity_hate",
        "count": 2,
        "percentage": 0.2,
        "avg_score": 0.92
      }
    ],
    "top_offenders": [
      {
        "_id": "user-123",
        "username": "john_doe",
        "email": "john@example.com",
        "count": 45,
        "percentage": 3.6,
        "avg_score": 0.82,
        "last_flagged": "2026-03-14T14:20:00.000Z"
      },
      {
        "_id": "user-456",
        "username": "jane_smith",
        "email": "jane@example.com",
        "count": 38,
        "percentage": 3.0,
        "avg_score": 0.79,
        "last_flagged": "2026-03-14T13:45:00.000Z"
      }
    ],
    "recent_trend_7days": [
      {
        "_id": "2026-03-14",
        "count": 287,
        "date": "2026-03-14"
      },
      {
        "_id": "2026-03-13",
        "count": 245,
        "date": "2026-03-13"
      },
      {
        "_id": "2026-03-12",
        "count": 198,
        "date": "2026-03-12"
      }
    ],
    "moderation_efficiency": {
      "avg_time_to_review_hours": 2.4,
      "resolution_rate_percent": 74.5,
      "appeal_rate_percent": 12.3
    }
  }
}
```

### Example

```bash
curl "http://localhost:4000/api/toxicity-alerts/stats" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## GET /api/user-toxicity-history/:userId

Get toxicity history for a specific user.

### Request

```http
GET /api/user-toxicity-history/user-789?page=1&limit=50 HTTP/1.1
Authorization: Bearer YOUR_JWT_TOKEN
```

### Query Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| page | integer | 1 | Page number |
| limit | integer | 20 | Results per page |

### Response

```json
{
  "success": true,
  "data": {
    "userId": "user-789",
    "username": "john_doe",
    "email": "john@example.com",
    "history": [
      {
        "id": "60c8e8e8e8e8e8e8e8e8e8",
        "message_content": "I hate this stupid system",
        "toxicity_score": 0.87,
        "primary_category": "hate_speech",
        "moderation_status": "resolved",
        "moderator_action": "warned_user",
        "created_at": "2026-03-14T10:30:47.456Z"
      },
      {
        "id": "60c8e8e8e8e8e8e8e8e8e9",
        "message_content": "You are such an idiot",
        "toxicity_score": 0.72,
        "primary_category": "insult",
        "moderation_status": "pending",
        "moderator_action": null,
        "created_at": "2026-03-13T14:22:15.789Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 50,
      "total": 5,
      "pages": 1
    },
    "summary": {
      "total_flags": 5,
      "avg_score": 0.78,
      "max_score": 0.87,
      "min_score": 0.65,
      "categories": ["hate_speech", "insult", "harassment"],
      "last_flagged": "2026-03-14T10:30:47.456Z",
      "first_flagged": "2026-03-10T08:15:22.123Z"
    }
  }
}
```

### Example

```bash
curl "http://localhost:4000/api/user-toxicity-history/user-789" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## Response Status Codes Summary

| Code | Meaning | Common Cause |
|------|---------|--------------|
| 200 | OK | Request succeeded |
| 400 | Bad Request | Invalid input/validation failed |
| 401 | Unauthorized | Missing or invalid JWT token |
| 403 | Forbidden | Insufficient permissions |
| 404 | Not Found | Resource doesn't exist |
| 429 | Too Many Requests | Rate limit exceeded |
| 500 | Server Error | Backend/database error |
| 503 | Service Unavailable | Service down for maintenance |

---

## Rate Limiting

All API endpoints are rate limited to prevent abuse:

- **Per User**: 100 requests per minute
- **Per IP**: 1000 requests per minute
- **Email Notifications**: 5 notifications per user per hour

Rate limit headers returned with each response:

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 94
X-RateLimit-Reset: 1678878012
```

When rate limited, you'll receive a 429 response:

```json
{
  "success": false,
  "error": "RATE_LIMIT_EXCEEDED",
  "message": "Too many requests. Try again after 60 seconds.",
  "retry_after": 60
}
```

---

## Webhook Events (Future Feature)

The following webhook events will be available:

- `message.flagged` - When a message is flagged
- `message.analyzed` - When analysis completes
- `notification.sent` - When email is sent
- `moderation.updated` - When moderator takes action

---

## Batch API Operations

### Analyze Multiple Messages

```bash
# Process 100 messages (sequential)
for message in messages.json; do
  curl -X POST http://localhost:4000/api/messages/analyze \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer YOUR_TOKEN" \
    -d "$message"
  sleep 1  # Respect rate limits
done
```

### Export Flagged Messages

```bash
# Get all flagged messages as JSON
curl "http://localhost:4000/api/flagged-messages?limit=1000&sort=-created_at" \
  -H "Authorization: Bearer YOUR_TOKEN" | jq '.data' > flagged_messages.json

# Convert to CSV
jq -r '.[] | [.username, .email, .message_content, .toxicity_score, .primary_category, .created_at] | @csv' flagged_messages.json > flagged_messages.csv
```

---

## Useful Command Reference

```bash
# Analyze message
curl -X POST http://localhost:4000/api/messages/analyze \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{"text":"message here"}'

# List flagged messages
curl "http://localhost:4000/api/flagged-messages" \
  -H "Authorization: Bearer TOKEN"

# Get statistics
curl "http://localhost:4000/api/toxicity-alerts/stats" \
  -H "Authorization: Bearer TOKEN"

# Update moderation status
curl -X PATCH "http://localhost:4000/api/flagged-messages/ID" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{"moderation_status":"resolved"}'

# Get user history
curl "http://localhost:4000/api/user-toxicity-history/USER_ID" \
  -H "Authorization: Bearer TOKEN"
```

---

## Related Documentation

- [Setup Guide](../SETUP_EMAIL_NOTIFICATIONS.md)
- [System Architecture](../backend/EMAIL_NOTIFICATION_SYSTEM.md)
- [ML Model Documentation](../backend/ml/README.md)
- [Deployment Guide](../DEPLOYMENT.md)
