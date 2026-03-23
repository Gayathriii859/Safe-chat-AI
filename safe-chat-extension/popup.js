/**
 * Safe Chat AI - Popup Script
 * Handles popup UI interactions and settings management
 */

// DOM Elements
const enableToggle = document.getElementById("enableToggle");
const statusBadge = document.getElementById("statusBadge");
const apiEndpointInput = document.getElementById("apiEndpoint");
const analysisModeSelect = document.getElementById("analysisMode");
const blurIntensitySlider = document.getElementById("blurIntensity");
const blurValueSpan = document.getElementById("blurValue");
const showWarningsCheckbox = document.getElementById("showWarnings");
const cacheResultsCheckbox = document.getElementById("cacheResults");
const analyzedCountSpan = document.getElementById("analyzedCount");
const flaggedCountSpan = document.getElementById("flaggedCount");
const flagPercentageSpan = document.getElementById("flagPercentage");
const clearStatsBtn = document.getElementById("clearStatsBtn");
const clearCacheBtn = document.getElementById("clearCacheBtn");
const privacyLink = document.getElementById("privacyLink");

/**
 * Initialize popup on load
 */
document.addEventListener("DOMContentLoaded", () => {
  loadSettings();
  updateStats();
  setupEventListeners();
});

/**
 * Load settings from Chrome storage
 */
function loadSettings() {
  chrome.storage.sync.get(null, (config) => {
    enableToggle.checked = config.isEnabled !== false;
    apiEndpointInput.value = config.apiEndpoint || "http://localhost:5000";
    analysisModeSelect.value = config.analysisMode || "moderate";
    blurIntensitySlider.value = config.blurIntensity || "5px";
    blurValueSpan.textContent = config.blurIntensity || "5px";
    showWarningsCheckbox.checked = config.showWarnings !== false;
    cacheResultsCheckbox.checked = config.cacheResults !== false;

    updateStatusBadge();
  });
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
  // Enable/Disable toggle
  enableToggle.addEventListener("change", () => {
    const isEnabled = enableToggle.checked;
    chrome.storage.sync.set({ isEnabled }, () => {
      updateStatusBadge();
      notifyContentScripts();
    });
  });

  // API Endpoint
  apiEndpointInput.addEventListener("change", (e) => {
    const endpoint = e.target.value || "http://localhost:5000";
    chrome.storage.sync.set({ apiEndpoint: endpoint });
  });

  // Analysis Mode
  analysisModeSelect.addEventListener("change", (e) => {
    chrome.storage.sync.set({ analysisMode: e.target.value });
    notifyContentScripts();
  });

  // Blur Intensity Slider
  blurIntensitySlider.addEventListener("input", (e) => {
    const value = e.target.value + "px";
    blurValueSpan.textContent = value;
    chrome.storage.sync.set({ blurIntensity: value }, () => {
      notifyContentScripts();
    });
  });

  // Show Warnings
  showWarningsCheckbox.addEventListener("change", (e) => {
    chrome.storage.sync.set({ showWarnings: e.target.checked });
    notifyContentScripts();
  });

  // Cache Results
  cacheResultsCheckbox.addEventListener("change", (e) => {
    chrome.storage.sync.set({ cacheResults: e.target.checked });
  });

  // Clear Stats Button
  clearStatsBtn.addEventListener("click", () => {
    if (confirm("Clear all statistics? This cannot be undone.")) {
      chrome.storage.sync.set({ stats: { analyzed: 0, flagged: 0 } }, () => {
        updateStats();
        showNotification("Statistics cleared");
      });
    }
  });

  // Clear Cache Button
  clearCacheBtn.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "CLEAR_CACHE" }, (response) => {
      if (response.success) {
        showNotification("Cache cleared successfully");
      }
    });
  });

  // Privacy Link
  privacyLink.addEventListener("click", (e) => {
    e.preventDefault();
    chrome.tabs.create({
      url: "https://github.com/Safe-Chat-AI/privacy-policy"
    });
  });
}

/**
 * Update status badge
 */
function updateStatusBadge() {
  const isEnabled = enableToggle.checked;
  statusBadge.textContent = isEnabled ? "🟢 Active" : "🔴 Inactive";
  statusBadge.style.color = isEnabled ? "#4caf50" : "#f44336";
}

/**
 * Update statistics display
 */
function updateStats() {
  chrome.storage.sync.get("stats", (data) => {
    const stats = data.stats || { analyzed: 0, flagged: 0 };
    const analyzed = stats.analyzed || 0;
    const flagged = stats.flagged || 0;
    const percentage = analyzed > 0 ? Math.round((flagged / analyzed) * 100) : 0;

    analyzedCountSpan.textContent = analyzed;
    flaggedCountSpan.textContent = flagged;
    flagPercentageSpan.textContent = percentage + "%";
  });
}

/**
 * Show notification to user
 */
function showNotification(message) {
  const notification = document.createElement("div");
  notification.className = "notification";
  notification.textContent = message;
  notification.style.cssText = `
    position: fixed;
    top: 10px;
    left: 10px;
    background: #4caf50;
    color: white;
    padding: 10px 15px;
    border-radius: 4px;
    font-size: 12px;
    z-index: 9999;
    animation: slideIn 0.3s ease;
  `;

  document.body.appendChild(notification);

  setTimeout(() => {
    notification.remove();
  }, 2000);
}

/**
 * Notify all content scripts of configuration change
 */
function notifyContentScripts() {
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach((tab) => {
      chrome.tabs.sendMessage(
        tab.id,
        { type: "CONFIG_CHANGED" }
      ).catch(() => {
        // Tab may not have content script loaded
      });
    });
  });
}

/**
 * Auto-update stats every 5 seconds
 */
setInterval(updateStats, 5000);

// Add CSS animation for notifications
const style = document.createElement("style");
style.textContent = `
  @keyframes slideIn {
    from {
      transform: translateX(-100%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
`;
document.head.appendChild(style);

// Keyboard shortcut support
document.addEventListener("keydown", (e) => {
  // Ctrl+Shift+S to toggle protection
  if (e.ctrlKey && e.shiftKey && e.code === "KeyS") {
    enableToggle.checked = !enableToggle.checked;
    enableToggle.dispatchEvent(new Event("change"));
  }
});
