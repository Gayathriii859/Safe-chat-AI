# Architecture & Data Flow

## 🏗️ System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Chrome Browser Environment                    │
├──────────────────┬──────────────────────────┬───────────────────┤
│                  │                          │                   │
│  Web Platforms   │  Extension (MV3)         │  Backend          │
│  ┌────────────┐  │  ┌─────────────────────┐ │  ┌─────────────┐  │
│  │ WhatsApp   │  │  │ Popup UI            │ │  │             │  │
│  │ Web        │◄─┼─►│ ┌─────────────────┐ │ │  │ Safe Chat   │  │
│  │            │  │  │ │ Settings        │ │ │  │ AI Backend  │  │
│  │ ┌────────┐ │  │  │ │ Statistics      │ │ │  │             │  │
│  │ │Messages│ │  │  │ │ Config          │ │ │  │ ┌─────────┐ │  │
│  │ └────────┘ │  │  │ └─────────────────┘ │ │  │ │ML Model │ │  │
│  │            │  │  │                     │ │  │ │Database │ │  │
│  └────────────┘  │  │ Content Scripts     │ │  │ │API      │ │  │
│                  │  │ ┌─────────────────┐ │ │  │ └─────────┘ │  │
│  ┌────────────┐  │  │ │content-whatsapp │◄┼─┼─►│             │  │
│  │ Instagram  │  │  │ │content-instagram│ │ │  │ Endpoints:  │  │
│  │            │  │  │ │content-telegram │ │ │  │ /api/analyze│  │
│  │ ┌────────┐ │  │  │ └─────────────────┘ │ │  │ /health     │  │
│  │ │Comments│ │  │  │                     │ │  │             │  │
│  │ │DMs     │ │  │  │ Background Worker   │ │  │ Port: 5000  │  │
│  │ └────────┘ │  │  │ ┌─────────────────┐ │ │  │             │  │
│  │            │  │  │ │API Communication│◄┼─┼──┤             │  │
│  └────────────┘  │  │ │Caching (1-hour) │ │ │  └─────────────┘  │
│                  │  │ │Stats Management │ │ │                   │
│  ┌────────────┐  │  │ │Config Storage   │ │ │                   │
│  │ Telegram   │  │  │ └─────────────────┘ │ │                   │
│  │ Web        │  │  │                     │ │                   │
│  │            │  │  │ Storage (Local)    │ │                   │
│  │ ┌────────┐ │  │  │ ┌─────────────────┐ │ │                   │
│  │ │Messages│ │  │  │ │Settings Config  │ │ │                   │
│  │ └────────┘ │  │  │ │Statistics Data  │ │ │                   │
│  │            │  │  │ │Cache Keys       │ │ │                   │
│  └────────────┘  │  │ └─────────────────┘ │ │                   │
│                  │  └─────────────────────┘ │                   │
└──────────────────┴──────────────────────────┴───────────────────┘
```

## 📊 Data Flow Diagram

### Message Analysis Flow

```
1. User sends message on platform
   │
   ▼
2. Content Script detects new element
   (DOM MutationObserver)
   │
   ▼
3. Extract message text
   │
   ▼
4. Generate unique message ID
   (prevent reprocessing)
   │
   ▼
5. Send to Background Worker
   (chrome.runtime.sendMessage)
   │
   ▼
6. Check analysis cache
   ├─ Cache HIT (1-hour TTL)
   │  └─► Return cached result
   │
   └─ Cache MISS
      │
      ▼
      7. Fetch API endpoint
         POST /api/analyze/content
         {
           text: "...",
           mode: "moderate",
           context: "chat"
         }
      │
      ▼
      8. Backend ML analysis
         ├─ Text preprocessing
         ├─ Model inference
         └─ Category classification
      │
      ▼
      9. Format response
         {
           toxicity_score: 0.75,
           primary_category: "abuse",
           risk_level: "high"
         }
      │
      ▼
      10. Cache result (1 hour)
      │
      ▼
      11. Return to Content Script
   │
   ▼
12. Decision: Is toxic?
    ├─ YES → Apply styling
    │  ├─ Add blur filter
    │  ├─ Color left border
    │  ├─ Add warning badge
    │  └─ Attach reveal handler
    │
    └─ NO → Continue normally
   │
   ▼
13. Update statistics
    ├─ Increment analyzed_count
    └─ Increment flagged_count (if toxic)
   │
   ▼
14. Done - User sees result
```

## 🔄 Settings Configuration Flow

```
User Opens Extension Popup
│
▼
Load Settings from Storage
(chrome.storage.sync.get)
│
├─ apiEndpoint: string
├─ isEnabled: boolean
├─ blurIntensity: string (px)
├─ analysisMode: "lenient" | "moderate" | "strict"
├─ showWarnings: boolean
└─ cacheResults: boolean
│
▼
Populate UI Fields
│
▼
User Changes Setting
│
▼
Save to Storage
(chrome.storage.sync.set)
│
▼
Notify all Content Scripts
(chrome.tabs.sendMessage)
│
▼
Content Scripts update local variables
│
▼
New messages analyzed with updated config
```

## 📦 Component Interaction

```
┌─────────────────────────────────────────────────────────────┐
│ POPUP.JS (User Interface)                                   │
│ ┌───────────────────────────────────────────────────────┐   │
│ │ loadSettings()  →  chrome.storage.sync.get()        │   │
│ │ updateStats()   →  chrome.runtime.sendMessage()     │   │
│ │ saveConfig()    →  chrome.storage.sync.set()        │   │
│ │ notifyScripts() →  chrome.tabs.sendMessage()        │   │
│ └────────────────┬────────────────────────────────────┘   │
│                  │                                         │
│                  ▼                                         │
└─────────────────────────────────────────────────────────────┘
                   │
                   │ Messages
                   │
    ┌──────────────┴──────────────┐
    │                             │
    ▼                             ▼
┌─────────────────┐    ┌──────────────────────┐
│ BACKGROUND.JS   │    │ CONTENT-*.JS         │
│                 │    │                      │
│ analyzeText()   │◄───┤ Request Analysis     │
│ analyzeImage()  │    │                      │
│ getConfig()     │───►│ Get Config Updates   │
│ Cache Logic     │◄───┤ Request Config       │
│ Stats           │    │                      │
└────────────────┬┘    │ Apply Results        │
        │              │                      │
        ▼              │ Update DOM           │
    API CALL           │ Toggle Blur          │
        │              │ Show Badges          │
        └──────────────┤                      │
                       │ Change CSS Styles    │
                       └──────────────────────┘
                              │
                              ▼
                       Visible in Web Platform
```

## 🎯 DOM Modification Flow (Per Platform)

### WhatsApp Web Example
```
Browser DOM                Extension Action             Visual Result
                                            
<span class="selectable">
  Harmful message         ──────────────►  Add CSS:      [Harmful message]
</span>                                     filter: blur()   (blurred)
                                           border-left: 4px  [⚠️]
                               
On User Click:             ──────────────►  Toggle CSS:   [Harmful message]
                                            filter: none      (visible, faded)
                               
On Click Again:            ──────────────►  Re-apply:     [Harmful message]
                                            filter: blur()   (blurred again)
```

## 💾 Storage Schema

```
Chrome Storage Sync
├─ isEnabled: boolean (default: true)
├─ apiEndpoint: string (default: "http://localhost:5000")  
├─ blurIntensity: string (default: "5px", range: 2-15px)
├─ analysisMode: string (enum: "lenient", "moderate", "strict")
├─ showWarnings: boolean (default: true)
├─ cacheResults: boolean (default: true)
├─ stats: object
│  ├─ analyzed: number (total messages processed)
│  └─ flagged: number (total toxic messages)
└─ [CACHE] (internal to background.js)
   ├─ text-[hash]: { result: {...}, timestamp: number }
   ├─ image-[hash]: { result: {...}, timestamp: number }
   └─ [expires after 1 hour]
```

## 🔐 Security Boundaries

```
┌────────────────────────────────────────────┐
│ Safe Chrome Sandbox                        │
│                                            │
│ ┌──────────────────────────────────────┐   │
│ │ Content Script (Per Tab)             │   │
│ │ ├─ Limited DOM access               │   │
│ │ ├─ Isolated from page JS            │   │
│ │ └─ Can't access other tabs          │   │
│ └────────────┬─────────────────────────┘   │
│              │ messages.sendMessage()      │
│              │ (Single direction)          │
│              ▼                             │
│ ┌──────────────────────────────────────┐   │
│ │ Service Worker (Background)          │   │
│ │ ├─ No DOM access                    │   │
│ │ ├─ Handles API calls                │   │
│ │ ├─ No inline scripts allowed        │   │
│ │ └─ Full storage access              │   │
│ └──────────────────────────────────────┘   │
│              │ Isolated network            │
│              ▼                             │
│ ┌──────────────────────────────────────┐   │
│ │ API Communication                    │   │
│ │ ├─ HTTPS recommended                │   │
│ │ ├─ CORS validation                  │   │
│ │ └─ No credentials by default        │   │
│ └──────────────────────────────────────┘   │
└────────────────────────────────────────────┘
                   │
                   │ Secure Boundary
                   │
                   ▼
        ┌──────────────────────┐
        │ Backend Server       │
        │ (Your Infrastructure)│
        │ ├─ ML Analysis      │
        │ ├─ Model Loading    │
        │ └─ Database         │
        └──────────────────────┘
```

## 🔄 Performance Optimization Flow

```
Message Analysis Request
        │
        ▼
    Check Cache?
    (Memory Map)
        │
    ┌───┴───┐
    │       │
   YES     NO
    │       │
    ▼       ▼
 Return  Debounce
 Result  (300ms)
    │       │
    │       ▼
    │   API Timeout
    │   (5s max)
    │       │
    │       ▼
    │   Response
    │       │
    │       ▼
    │   Store Cache
    │   (1-hour TTL)
    │       │
    │       ▼
    │   Return Result
    │       │
    └───┬───┘
        │
        ▼
   Update UI
   ~ 50-200ms total (API dependent)
   ~ < 5ms if cached
```

## 🎨 Visual Styling Architecture

```
Base Message Element
        │
        ├─ If NOT Toxic
        │  └─ Normal display
        │
        └─ If TOXIC
           │
           ├─ Risk Level: HIGH (score > 0.75)
           │  ├─ Filter: blur(5px)
           │  ├─ Border: 4px solid #ff3b30 (red)
           │  ├─ Background: rgba(255, 59, 48, 0.1)
           │  └─ Badge: "⚠️ abuse"
           │
           ├─ Risk Level: MEDIUM (score 0.55-0.75)
           │  ├─ Filter: blur(5px)
           │  ├─ Border: 4px solid #ff9800 (orange)
           │  ├─ Background: rgba(255, 152, 0, 0.1)
           │  └─ Badge: "⚠️ category"
           │
           └─ Risk Level: LOW (score < 0.55)
              ├─ Filter: blur(5px)
              ├─ Border: 4px solid #2196f3 (blue)
              ├─ Background: rgba(33, 150, 243, 0.1)
              └─ Badge: "⚠️ flagged"

User Interaction:
    Click on Blurred Message
        │
        ├─ Toggle 1: filter = none, opacity = 0.7
        │           (content visible but faded)
        │
        ├─ Toggle 2: filter = blur(5px), opacity = 1
        │           (back to normal blur)
        │
        └─ Repeats...
```

---

## 🔗 API Contract

### Request
```
Method: POST
Endpoint: /api/analyze/content
Headers: Content-Type: application/json

Body: {
  "text": "User message here",
  "mode": "moderate",
  "context": "chat"
}
```

### Response (200 OK)
```json
{
  "success": true,
  "text": "Censored text here",
  "analysis": {
    "toxicity_score": 0.75,
    "primary_category": "abuse",
    "categories": {
      "abuse": 0.75,
      "harassment": 0.45,
      "hate_speech": 0.2
    },
    "censored_text": "[redacted] text"
  },
  "detection": {
    "flagged": true,
    "mode": "moderate",
    "threshold": 0.55,
    "risk_level": "high"
  }
}
```

### Error (Non-200)
```json
{
  "success": false,
  "error": "Text must be between 1 and 10000 characters"
}
```

---

## 📈 Extension Lifecycle

```
Browser Launch
        │
        ▼
Manifest Loading
├─ Parse manifest.json
├─ Validate permissions
└─ Load manifest_version 3
        │
        ▼
Service Worker Initialization
├─ Load background.js
├─ Set default config
└─ Initialize cache
        │
        ▼
Content Script Injection
├─ Inject content-whatsapp.js to WhatsApp tabs
├─ Inject content-instagram.js to Instagram tabs
└─ Inject content-telegram.js to Telegram tabs
        │
        ▼
Ready for User Interaction
├─ Waiting for messages on platforms
├─ Listening to popup events
└─ Monitoring DOM changes
        │
        ▼
On Platform Usage
├─ Detect new messages (MutationObserver)
├─ Request analysis (runtime.sendMessage)
├─ Apply styling (DOM manipulation)
└─ Update stats (storage.set)
        │
        ▼
On Settings Change
├─ User updates via popup
├─ Save to storage (sync)
├─ Notify content scripts
└─ Apply new config immediately
        │
        ▼
On Extension Disable/Remove
├─ Clear cache
├─ Reset stats (if requested)
└─ Cleanup DOM modifications
```

---

This architecture diagram provides a complete overview of how the Safe Chat AI Chrome Extension works, how data flows through the system, and how each component interacts with others.
