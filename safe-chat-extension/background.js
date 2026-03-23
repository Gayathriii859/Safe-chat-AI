/**
 * Safe Chat AI - Background Service Worker (MV3)
 * Handles extension state, API communication, and inter-tab messaging
 */

const DEFAULT_CONFIG = {
  apiEndpoint: "http://localhost:4000",
  isEnabled: true,
  blurIntensity: "5px",
  showWarnings: true,
  analysisMode: "moderate", // strict, moderate, lenient
  cacheResults: true,
  cacheDuration: 3600000, // 1 hour
};

// Analysis cache to avoid redundant API calls
let analysisCache = new Map();

// Service Worker initialization
chrome.runtime.onInstalled.addListener(() => {
  // Set default configuration
  chrome.storage.sync.get(null, (items) => {
    if (Object.keys(items).length === 0) {
      chrome.storage.sync.set(DEFAULT_CONFIG);
    }
  });
});

/**
 * Listen for messages from content scripts and popup
 */
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "ANALYZE_TEXT") {
    analyzeText(request.text, request.url).then((result) => {
      sendResponse({ success: true, data: result });
    }).catch((error) => {
      sendResponse({ success: false, error: error.message });
    });
    return true; // Keep channel open for async response
  }

  if (request.type === "ANALYZE_IMAGE") {
    analyzeImage(request.imageUrl, request.url).then((result) => {
      sendResponse({ success: true, data: result });
    }).catch((error) => {
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }

  if (request.type === "GET_CONFIG") {
    chrome.storage.sync.get(null, (config) => {
      sendResponse(config || DEFAULT_CONFIG);
    });
    return true;
  }

  if (request.type === "SET_CONFIG") {
    chrome.storage.sync.set(request.config, () => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (request.type === "CLEAR_CACHE") {
    analysisCache.clear();
    sendResponse({ success: true, message: "Cache cleared" });
    return true;
  }

  if (request.type === "GET_STATS") {
    chrome.storage.sync.get("stats", (data) => {
      sendResponse(data.stats || { analyzed: 0, flagged: 0 });
    });
    return true;
  }

  if (request.type === "UPDATE_STATS") {
    chrome.storage.sync.get("stats", (data) => {
      const stats = data.stats || { analyzed: 0, flagged: 0 };
      stats.analyzed++;
      if (request.flagged) stats.flagged++;
      chrome.storage.sync.set({ stats });
      sendResponse({ success: true });
    });
    return true;
  }
});

/**
 * Analyze text using Safe Chat AI backend API
 */
async function analyzeText(text, tabUrl) {
  // Check cache first
  const cacheKey = `text-${text}`;
  if (analysisCache.has(cacheKey)) {
    const cached = analysisCache.get(cacheKey);
    if (Date.now() - cached.timestamp < DEFAULT_CONFIG.cacheDuration) {
      return cached.result;
    }
  }

  try {
    const config = await new Promise((resolve) => {
      chrome.storage.sync.get(null, resolve);
    });

    const endpoint = config.apiEndpoint || DEFAULT_CONFIG.apiEndpoint;
    const mode = config.analysisMode || DEFAULT_CONFIG.analysisMode;

    const response = await fetch(`${endpoint}/api/analyze/content`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: text.substring(0, 10000),
        mode: mode,
        context: "chat",
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`API Error: ${response.status} - ${error}`);
    }

    const result = await response.json();

    // Cache the result
    if (config.cacheResults) {
      analysisCache.set(cacheKey, {
        result,
        timestamp: Date.now(),
      });
    }

    return {
      toxic: result.detection?.flagged || false,
      score: result.analysis?.toxicity_score || 0,
      category: result.analysis?.primary_category || "unknown",
      riskLevel: result.detection?.risk_level || "low",
      fullResult: result,
    };
  } catch (error) {
    console.error("Toxicity analysis failed:", error);
    throw error;
  }
}

/**
 * Analyze image using Safe Chat AI backend API
 */
async function analyzeImage(imageUrl, tabUrl) {
  // Check cache first
  const cacheKey = `image-${imageUrl}`;
  if (analysisCache.has(cacheKey)) {
    const cached = analysisCache.get(cacheKey);
    if (Date.now() - cached.timestamp < DEFAULT_CONFIG.cacheDuration) {
      return cached.result;
    }
  }

  try {
    const config = await new Promise((resolve) => {
      chrome.storage.sync.get(null, resolve);
    });

    const endpoint = config.apiEndpoint || DEFAULT_CONFIG.apiEndpoint;

    // For now, return a placeholder response
    // In production, this would call an image analysis endpoint
    // POST /api/analyze/image with the image URL or base64 data
    const result = {
      toxic: false,
      score: 0,
      category: "unknown",
      riskLevel: "low",
      message: "Image analysis coming in v1.1",
    };

    if (config.cacheResults) {
      analysisCache.set(cacheKey, {
        result,
        timestamp: Date.now(),
      });
    }

    return result;
  } catch (error) {
    console.error("Image analysis failed:", error);
    throw error;
  }
}

/**
 * Utility: Debounce function for performance
 */
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Export for use in content scripts
if (typeof module !== "undefined" && module.exports) {
  module.exports = { analyzeText, analyzeImage, debounce };
}
