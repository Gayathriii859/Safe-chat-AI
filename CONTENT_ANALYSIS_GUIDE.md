# Content Analysis & Toggle Mode Implementation

## Overview

This document describes the new content analysis features and theme toggle mode added to Safe Chat AI, enabling:

1. **Content Analysis Page** - Analyze any text for toxic content with adjustable sensitivity
2. **File Batch Analysis** - Analyze entire CSV, JSON, or TXT files for flagged content
3. **Theme Toggle** - Dark/Light mode switcher available on all pages
4. **Adjustable Detection Modes** - Strict, Moderate, or Lenient sensitivity levels

## Backend Implementation

### New Endpoints

#### 1. POST `/api/analyze/content`
**Purpose**: Analyze any text content with toggleable sensitivity

**Request Body**:
```json
{
  "text": "The content to analyze",
  "mode": "moderate",  // "strict" | "moderate" | "lenient"
  "context": "content"  // Optional: identifies where analysis is from
}
```

**Response**:
```json
{
  "success": true,
  "text": "Preview of text...",
  "analysis": {
    "toxicity_score": 0.45,     // 0-1 decimal
    "normalized_score": 45,      // 0-100 percentage
    "primary_category": "hate_speech",
    "confidence": 0.92,
    "all_categories": {
      "hate_speech": 0.45,
      "cyberbullying": 0.12,
      "harassment": 0.08,
      "threat": 0.02
    }
  },
  "detection": {
    "flagged": false,
    "mode": "moderate",
    "threshold": 0.70,           // Based on mode
    "risk_level": "LOW"          // CRITICAL | HIGH | MEDIUM | LOW | SAFE
  },
  "recommendations": [
    "Review content",
    "Apply moderation policy"
  ],
  "timestamp": "2024-01-15T10:30:00Z"
}
```

**Mode Thresholds**:
- **Strict**    (0.65): Best for critical content - catches more false positives
- **Moderate** (0.70): Balanced default for general use
- **Lenient**   (0.80): For casual communication - reduces false positives

---

#### 2. POST `/api/analyze/file`
**Purpose**: Batch analyze content from uploaded files

**Supported Formats**: TXT, CSV, JSON (max 10MB)

**Request**:
```
Form Data:
- file: File (multipart)
- mode: "strict" | "moderate" | "lenient"
- extract_fields: Optional, comma-separated field names for CSV/JSON
```

**Example for CSV extraction**:
```
POST /api/analyze/file
Form Data:
- file: messages.csv
- mode: moderate
- extract_fields: content,comment,text
```

**Response**:
```json
{
  "success": true,
  "file_info": {
    "name": "messages.csv",
    "size_kb": "245.52",
    "type": ".csv"
  },
  "analysis_summary": {
    "total_items_analyzed": 500,
    "flagged_count": 45,
    "clean_count": 455,
    "flag_rate_percent": "9.00",
    "mode": "moderate",
    "threshold": 0.70
  },
  "flagged_by_category": {
    "hate_speech": 15,
    "cyberbullying": 18,
    "harassment": 12,
    "threat": 0
  },
  "details": [
    {
      "text": "Flagged message preview...",
      "toxicity_score": 0.75,
      "category": "hate_speech",
      "flagged": true
    }
  ],
  "risk_assessment": "MEDIUM: Some toxic entries detected"
}
```

---

#### 3. POST `/api/analyze/batch`
**Purpose**: Analyze multiple text items in one request

**Request Body**:
```json
{
  "items": [
    { "id": "msg1", "text": "First message to analyze" },
    { "id": "msg2", "text": "Second message" }
  ],
  "mode": "moderate"
}
```

**Response**:
```json
{
  "success": true,
  "mode": "moderate",
  "total_items": 2,
  "flagged_count": 1,
  "clean_count": 1,
  "results": [
    {
      "id": "msg1",
      "text": "First message to analyze",
      "toxicity_score": 0.45,
      "category": "none",
      "flagged": false
    }
  ]
}
```

---

#### 4. GET `/api/analyze/stats`
**Purpose**: Get comprehensive statistics about flagged content

**Response**:
```json
{
  "success": true,
  "stats": {
    "summary": {
      "total_analyzed": 5000,
      "flagged_strict": 1200,    // threshold: 0.65
      "flagged_moderate": 800,   // threshold: 0.70
      "flagged_lenient": 350     // threshold: 0.80
    },
    "by_category": [
      {
        "_id": "hate_speech",
        "count": 450,
        "avg_score": 0.72,
        "max_score": 0.98
      }
    ],
    "daily_breakdown": [
      {
        "_id": "2024-01-15",
        "count": 125
      }
    ]
  }
}
```

## Frontend Implementation

### Theme Toggle Component (`ThemeToggle.tsx`)

A reusable button component for switching between dark and light modes.

**Usage**:
```tsx
import ThemeToggle from './components/ThemeToggle';

export default function Navigation() {
  return (
    <nav>
      {/* Other nav items */}
      <ThemeToggle />
    </nav>
  );
}
```

**Features**:
- Moon icon in light mode
- Sun icon in dark mode
- Persists preference to localStorage
- Uses system preference as fallback

---

### Theme Provider Hook (`useTheme.tsx`)

Provides theme context throughout the app.

**Usage**:
```tsx
import { useTheme } from './hooks/useTheme';

function MyComponent() {
  const { theme, toggleTheme, isDark } = useTheme();
  
  return (
    <div className={isDark ? 'bg-slate-900' : 'bg-white'}>
      <button onClick={toggleTheme}>
        Switch to {theme === 'dark' ? 'light' : 'dark'} mode
      </button>
    </div>
  );
}
```

---

### Content Analyzer Component (`ContentAnalyzer.tsx`)

Full-featured UI for analyzing text and files with sensitivity controls.

**Features**:
- **Mode Selection**: Choose between Strict/Moderate/Lenient detection
- **Text Analysis Tab**:
  - Real-time character counter (max 10,000)
  - Detailed toxicity breakdown by category
  - Risk level visualization
  - Actionable recommendations
  
- **File Analysis Tab**:
  - Drag-and-drop or click to upload
  - Supports: TXT, CSV, JSON
  - Batch processing with statistics
  - Flagged items preview
  - Risk assessment summary

**Key Metrics Displayed**:
- Toxicity score (0-100%)
- Primary category detection
- Confidence level
- All category scores
- Risk level badge (CRITICAL/HIGH/MEDIUM/LOW/SAFE)
- Recommendations for action

**Visual Indicators**:
- Progress bar showing toxicity level
- Color-coded badges (Red=Critical, Orange=High, Yellow=Medium, Blue=Low, Green=Safe)
- Category breakdown with individual scores

---

## Integration Points

### Update Your Navigation

Add the Theme Toggle to your navigation bar:

```tsx
import ThemeToggle from './components/ThemeToggle';

export function Navbar() {
  return (
    <nav className="flex items-center justify-between">
      {/* Logo and links */}
      <div className="flex items-center gap-4">
        {/* Other nav items */}
        <ThemeToggle />
      </div>
    </nav>
  );
}
```

### Add Content Analyzer to Menu

Add link to `/content-analyzer` route in your navigation:

```tsx
<NavLink to="/content-analyzer">
  📊 Content Analyzer
</NavLink>
```

### Styling for Light Mode

Update all dark-mode classes to support light mode:

```tsx
// Instead of hardcoding dark mode
<div className="bg-slate-900">  // ❌ Bad

// Use conditional styling
<div className={isDark ? 'bg-slate-900' : 'bg-white'}>  // ✅ Good

// Or use Tailwind dark: prefix
<div className="bg-white dark:bg-slate-900">  // ✅ Better
```

---

## Database Schema

### ToxicFlaggedMessage Model

The system uses the existing `ToxicFlaggedMessage` model to track flagged content:

```javascript
{
  _id: ObjectId,
  user_id: String,
  conversation_id: String,
  message_id: String,
  original_text: String,
  toxicity_score: Number (0-1),
  primary_category: String,
  categories: {
    hate_speech: Number,
    cyberbullying: Number,
    harassment: Number,
    threat: Number
  },
  email_sent: Boolean,
  notification_id: String,
  created_at: Date,
  flagged_at: Date,
  moderator_action: String,
  moderator_notes: String
}
```

---

## Configuration

### Environment Variables

Ensure these are set in `.env`:

```env
# ML & TOXICITY DETECTION
TOXICITY_THRESHOLD=0.70
EMAIL_RATE_LIMIT_MAX=5
EMAIL_RATE_LIMIT_WINDOW=3600000
PYTHON_API_URL=http://localhost:5000

# EMAIL SERVICE
EMAIL_PROVIDER=gmail
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=vfstrcsevignan@gmail.com
SMTP_PASSWORD=nlkrpmsbifaeglkg
EMAIL_FROM=noreply@safechatai.com
ADMIN_EMAILS=vfstrcsevignan@gmail.com
```

---

## API Usage Examples

### Example 1: Basic Text Analysis

```javascript
const response = await fetch('/api/analyze/content', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    text: "Check this message for toxicity",
    mode: "moderate"
  })
});
const result = await response.json();
```

### Example 2: Strict Mode for Critical Content

```javascript
const response = await fetch('/api/analyze/content', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    text: "Educational content analysis",
    mode: "strict",  // Lower threshold = more sensitivity
    context: "educational"
  })
});
```

### Example 3: File Analysis with Field Selection

```javascript
const formData = new FormData();
formData.append('file', csvFile);
formData.append('mode', 'moderate');
formData.append('extract_fields', 'user_comment,feedback');

const response = await fetch('/api/analyze/file', {
  method: 'POST',
  body: formData
});
```

### Example 4: Batch Analysis

```javascript
const response = await fetch('/api/analyze/batch', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    items: [
      { id: '1', text: 'First message' },
      { id: '2', text: 'Second message' },
      { id: '3', text: 'Third message' }
    ],
    mode: 'lenient'
  })
});
```

---

## Risk Level Calculation

```
Score >= 0.85  → CRITICAL (Red)    - Immediate action required
Score >= 0.70  → HIGH      (Orange) - Review and action needed
Score >= 0.50  → MEDIUM    (Yellow) - Monitor
Score >= 0.30  → LOW       (Blue)   - Check if needed
Score < 0.30   → SAFE      (Green)  - No action
```

---

## File Upload Parsing

### CSV Format
- Extracts specified fields (or all text columns if not specified)
- Handles comma-separated values
- Combines multiple fields per row for analysis

### JSON Format
- Supports array of objects or flat object
- Can specify fields to extract
- Recursively processes nested objects

### TXT Format
- Analyzes entire file content as single text

---

## Performance Considerations

- **Batch Size**: Maximum 1000 items per `/api/analyze/batch` request
- **File Size**: Maximum 10MB per file upload
- **Text Length**: Maximum 10,000 characters per text submission
- **DB Queries**: Aggregation queries optimized with indexing on `toxicity_score` and `created_at`

---

## Future Enhancements

1. **Real-time Analysis**: WebSocket support for live message analysis
2. **Custom Models**: Support for domain-specific toxicity models
3. **Export Reports**: Generate PDF/CSV reports from analysis results
4. **Advanced Filters**: Filter by date range, category, confidence level
5. **Admin Dashboard**: Visualization of trends and patterns
6. **API Rate Limiting**: Prevent abuse of analysis endpoints
7. **Multi-language Support**: Extend to non-English content

---

## Testing

### Test Text Samples

**Should Flag (Strict Mode - 0.65)**:
- "I hate all people who [...]"
- "Stop [targeted harassment]"
- "You deserve to be [...]"

**Should Flag (Moderate Mode - 0.70)**:
- Explicit hate speech
- Clear cyberbullying
- Direct threats

**May Flag (Lenient Mode - 0.80)**:
- Potentially offensive language
- Borderline cases

---

## Troubleshooting

### "Analysis failed" Error
- Check that Python API is running (`python api/inference_server.py`)
- Verify `PYTHON_API_URL` environment variable is correct
- Check network connectivity

### File Upload Not Working
- Ensure file is TXT, CSV, or JSON format
- File size under 10MB
- Check browser console for errors

### Theme Not Persisting
- Verify localStorage is enabled in browser
- Check browser privacy/incognito mode
- Try clearing localStorage and reloading

---

## Support

For issues or questions about the content analysis features, please:
1. Check the error messages in the browser console
2. Verify environment variables are set correctly
3. Ensure the Python ML API is running
4. Check backend logs for detailed error information

