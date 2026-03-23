# Safe Chat AI - Chrome Extension

Real-time content moderation extension for WhatsApp Web, Instagram, and Telegram Web.

## 📋 Quick Start

### Installation (Development Mode)

1. **Extract the extension files:**
   - Navigate to `safe-chat-extension/` directory in your workspace

2. **Open Chrome Extensions Panel:**
   - Go to `chrome://extensions/`
   - Enable **Developer Mode** (toggle in top right)

3. **Load the Extension:**
   - Click **Load unpacked**
   - Navigate to `safe-chat-extension/` folder
   - Select the folder

4. **Verify Installation:**
   - You should see "Safe Chat AI" in your extensions list
   - Click the extension icon to open the popup

### Configuration

1. **Set API Endpoint:**
   - Open the extension popup
   - Go to **Settings** section
   - Set **API Endpoint** to your backend server:
     - **Local Development:** `http://localhost:5000`
     - **Cloud Deployment:** `https://your-api.example.com`

2. **Configure Detection Sensitivity:**
   - Choose from: **Lenient**, **Moderate**, **Strict**
   - Default: **Moderate** (recommended)

3. **Adjust Blur Intensity:**
   - Slider from 2px to 15px
   - Default: 5px

4. **Enable/Disable Features:**
   - ✅ Show Warning Badges
   - ✅ Cache Analysis Results

## 🎯 Features

### Supported Platforms
- 💬 **WhatsApp Web** - Real-time message analysis
- 📷 **Instagram** - Comment and DM filtering  
- ✈️ **Telegram Web** - Message moderation

### Analysis Features
- 🔍 Real-time toxic content detection
- ⚠️ Warning badges on flagged content
- 🎨 Customizable blur filtering
- 📊 Session statistics tracking
- 💾 Smart caching for performance
- ⚙️ Adjustable sensitivity modes

### Visual Indicators
- **Blur Effect:** Hides potentially harmful content
- **Color-Coded Borders:**
  - 🔴 Red: High risk
  - 🟠 Orange: Medium risk
  - 🔵 Blue: Low risk
- **Warning Badges:** Quick category identification
- **Click-to-Reveal:** Toggle to view flagged content

## 🔧 Configuration Options

| Setting | Options | Default |
|---------|---------|---------|
| **Status** | Active / Inactive | Active |
| **API Endpoint** | Any valid URL | `http://localhost:5000` |
| **Sensitivity** | Lenient / Moderate / Strict | Moderate |
| **Blur Intensity** | 2px - 15px | 5px |
| **Warning Badges** | On / Off | On |
| **Cache Results** | On / Off | On |

## 📊 Statistics

The extension tracks:
- **Messages Analyzed** - Total number of messages processed
- **Flagged Content** - Count of toxic/harmful messages
- **Flag Rate** - Percentage of flagged content

### Clear Statistics
- Click "Clear Statistics" to reset counters
- **Note:** This action cannot be undone

## 💾 Cache Management

- Analysis results are cached for **1 hour**
- Reduces API calls and improves performance
- Cache is automatically cleaned after timeout
- Manual clear available in **Cache Management** section

## 🚀 Performance Tips

1. **Use Moderate Sensitivity:**
   - Reduces false positives
   - Better user experience

2. **Enable Result Caching:**
   - Significant performance improvement
   - Minimal API load

3. **Adjust Blur Intensity:**
   - Lower values = faster rendering
   - Higher values = more privacy

4. **Monitor Statistics:**
   - Review flag rate regularly
   - Adjust sensitivity based on results

## 🛠 Troubleshooting

### Extension Not Loading Messages

**Problem:** Toxic content not being detected

**Solutions:**
1. ✅ Verify API Endpoint is correct
2. ✅ Check backend is running
3. ✅ Ensure extension is enabled (green toggle)
4. ✅ Try refreshing the web page
5. ✅ Check browser console for errors (F12)

### API Connection Error

**Problem:** "API Error: 502" or connection refused

**Solutions:**
1. Verify backend server is running
2. Check API endpoint URL in settings
3. Ensure CORS headers are properly configured
4. Test API manually: `curl http://your-api/api/analyze/content`

### Messages Not Being Analyzed

**Problem:** Extension is active but no filtering happening

**Solutions:**
1. Wait 1-2 seconds for messages to load
2. Try scrolling up/down to trigger detection
3. Refresh the page (Ctrl+R)
4. Check if DOM selectors have changed for that platform
5. Clear cache and retry

### High CPU Usage

**Problem:** Browser slow when extension is enabled

**Solutions:**
1. Reduce blur intensity (2-3px)
2. Disable warning badges temporarily
3. Use "Lenient" sensitivity to reduce API calls
4. Check for malicious extensions

## 🔐 Privacy & Security

### Data Handling
- ✅ All analysis performed on YOUR backend
- ✅ No data sent to third parties
- ✅ Local configuration storage only
- ✅ Results cached locally

### Permissions Used
- `scripting` - Inject detection code
- `activeTab` - Access current tab
- `storage` - Save settings
- `webNavigation` - Monitor page loads

### What We Don't Do
- ❌ Never track user browsing
- ❌ Never sell data
- ❌ Never modify user content permanently
- ❌ Never access passwords or sensitive data

## 📱 Browser Compatibility

| Browser | Version | Status |
|---------|---------|--------|
| Chrome | 88+ | ✅ Full Support |
| Edge | 88+ | ✅ Full Support |
| Brave | 1.0+ | ✅ Full Support |
| Opera | 74+ | ✅ Full Support |
| Firefox | Not yet | 🔄 Coming Soon |

## 🎨 Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+S` | Toggle Protection On/Off |

## 📖 API Integration

### Backend Requirements

Your backend must expose this endpoint:

```
POST /api/analyze/content
```

**Request:**
```json
{
  "text": "message to analyze",
  "mode": "moderate",
  "context": "chat"
}
```

**Response:**
```json
{
  "success": true,
  "analysis": {
    "toxicity_score": 0.75,
    "primary_category": "abuse",
    "categories": {
      "abuse": 0.75,
      "harassment": 0.45
    }
  },
  "detection": {
    "flagged": true,
    "risk_level": "high",
    "threshold": 0.55
  }
}
```

## 🚀 Deployment

### Cloud Deployment Checklist

- [ ] Backend API deployed and accessible
- [ ] CORS configured for extension origin
- [ ] HTTPS enabled in production
- [ ] API endpoint URL updated in settings
- [ ] Test with all three platforms

### Publishing to Chrome Web Store

1. **Prepare Files:**
   - Ensure manifest.json is valid
   - All images/icons included
   - Privacy policy written

2. **Create Developer Account:**
   - Go to Chrome Web Store Dev Console
   - Pay $5 registration fee

3. **Upload:**
   - Zip the extension folder
   - Upload to developer console
   - Fill in details and description

4. **Review:**
   - Google may take 1-3 days to review
   - Allow time for compliance check

## 📚 File Structure

```
safe-chat-extension/
├── manifest.json              # Extension configuration
├── background.js              # Service worker (API calls)
├── content-whatsapp.js       # WhatsApp Web detection
├── content-instagram.js      # Instagram detection
├── content-telegram.js       # Telegram Web detection
├── popup.html                # Popup UI
├── popup.js                  # Popup logic
├── styles.css                # All styling
└── icons/
    ├── icon-16.png           # 16x16 icon
    ├── icon-48.png           # 48x48 icon
    └── icon-128.png          # 128x128 icon
```

## 🐛 Known Limitations

1. **Requires Backend:** Cannot work without Safe Chat AI backend
2. **WhatsApp Selectors:** DOM may change with WhatsApp updates
3. **Performance:** High message volume may cause lag
4. **No Offline Mode:** Requires internet connection
5. **Single Browser:** Only works in the installed browser

## 🔮 Roadmap

### Version 1.1 (Next)
- [ ] Image analysis support
- [ ] Audio transcription + analysis
- [ ] Custom word filters
- [ ] User feedback integration

### Version 2.0 (Future)
- [ ] Firefox support
- [ ] Safari support
- [ ] Mobile apps (iOS/Android)
- [ ] Advanced reporting
- [ ] Team collaboration features

## 🤝 Support

### Resources
- 📖 [Documentation](https://github.com/Safe-Chat-AI/docs)
- 🐛 [Report Issues](https://github.com/Safe-Chat-AI/issues)
- 💬 [Discussions](https://github.com/Safe-Chat-AI/discussions)
- 📧 [Contact Support](mailto:support@safechat.ai)

### Common Questions

**Q: Does it work offline?**
A: No, an internet connection is required for API communication.

**Q: Can I adjust the sensitivity per platform?**
A: Currently global. Per-platform settings in v1.1.

**Q: Is my data private?**
A: Yes - all analysis happens on YOUR backend server.

**Q: How often are DOM selectors updated?**
A: Updated with each WhatsApp/Instagram/Telegram release.

## 📄 License

MIT License - Safe Chat AI Project

## 🙏 Acknowledgments

Built with ❤️ for a safer internet

---

**Last Updated:** March 2026
**Version:** 1.0.0
