/**
 * Safe Chat AI - Telegram Web Content Script
 * Detects and flags toxic messages in Telegram Web
 */

let isEnabled = true;
let blurIntensity = "5px";
let showWarnings = true;
let analysisMode = "moderate";

// Load configuration on startup
chrome.storage.sync.get(null, (config) => {
  isEnabled = config.isEnabled !== false;
  blurIntensity = config.blurIntensity || "5px";
  showWarnings = config.showWarnings !== false;
  analysisMode = config.analysisMode || "moderate";
});

// Listen for configuration changes
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync") {
    if ("isEnabled" in changes) isEnabled = changes.isEnabled.newValue;
    if ("blurIntensity" in changes) blurIntensity = changes.blurIntensity.newValue;
    if ("showWarnings" in changes) showWarnings = changes.showWarnings.newValue;
    if ("analysisMode" in changes) analysisMode = changes.analysisMode.newValue;
  }
});

/**
 * Telegram Selectors
 * These target message elements in Telegram Web
 */
const TELEGRAM_SELECTORS = {
  message: ".message-text",
  messageContainer: ".message-date-group",
  textContent: "div[dir='auto']",
};

/**
 * Mutation Observer for new messages
 */
let processedMessages = new Set();
const observer = new MutationObserver((mutations) => {
  if (!isEnabled) return;

  mutations.forEach((mutation) => {
    if (mutation.addedNodes.length) {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) { // Element node
          const messages = node.querySelectorAll?.(TELEGRAM_SELECTORS.message) || [];
          if (node.matches?.(TELEGRAM_SELECTORS.message)) {
            messages.push(node);
          }

          messages.forEach((msg) => {
            processMessage(msg);
          });
        }
      });
    }
  });
});

/**
 * Process message element
 */
async function processMessage(msgElement) {
  // Skip if already processed
  const elementId = generateElementId(msgElement);
  if (processedMessages.has(elementId)) return;
  processedMessages.add(elementId);

  // Get text content
  const textElement = msgElement.querySelector(TELEGRAM_SELECTORS.textContent);
  const text = textElement?.innerText?.trim() || msgElement.innerText?.trim();

  if (!text || text.length === 0) return;

  try {
    // Analyze text
    const response = await chrome.runtime.sendMessage({
      type: "ANALYZE_TEXT",
      text: text,
      url: window.location.href,
    });

    if (response.success && response.data) {
      const { toxic, score, category, riskLevel } = response.data;

      if (toxic) {
        applyToxicStyling(msgElement, score, category, riskLevel);

        // Update stats
        chrome.runtime.sendMessage({
          type: "UPDATE_STATS",
          flagged: true,
        });

        if (showWarnings) {
          showWarningBadge(msgElement, category, score);
        }
      }
    }
  } catch (error) {
    console.debug("Message analysis error:", error);
  }
}

/**
 * Apply styling to flagged messages
 */
function applyToxicStyling(msgElement, score, category, riskLevel) {
  // Blur message
  msgElement.style.filter = `blur(${blurIntensity})`;
  msgElement.style.transition = "all 0.3s ease";
  msgElement.style.cursor = "pointer";

  // Border color by risk
  const borderColors = {
    high: "#dc143c",     // Crimson
    medium: "#ff8c00",   // Dark Orange
    low: "#4169e1",      // Royal Blue
  };

  msgElement.style.borderLeft = `3px solid ${borderColors[riskLevel]}`;
  msgElement.style.paddingLeft = "8px";

  // Add reveal handler
  addRevealHandler(msgElement);
}

/**
 * Click to reveal handler
 */
function addRevealHandler(msgElement) {
  let isRevealed = false;

  msgElement.addEventListener("click", (e) => {
    e.stopPropagation();

    if (!isRevealed) {
      msgElement.style.filter = "none";
      msgElement.style.opacity = "0.6";
      msgElement.title = "Flagged - Click to hide";
      isRevealed = true;
    } else {
      msgElement.style.filter = `blur(${blurIntensity})`;
      msgElement.style.opacity = "1";
      msgElement.title = "Flagged - Click to reveal";
      isRevealed = false;
    }
  });

  msgElement.title = "Flagged - Click to reveal";
}

/**
 * Show warning badge
 */
function showWarningBadge(msgElement, category, score) {
  const badge = document.createElement("div");
  badge.className = "safe-chat-badge";
  badge.textContent = `⚠️ ${category}`;
  badge.style.cssText = `
    display: inline-block;
    padding: 2px 6px;
    background: #fff9c4;
    color: #f57f17;
    border-radius: 3px;
    font-size: 11px;
    margin-top: 4px;
    font-weight: bold;
  `;

  msgElement.parentElement?.appendChild(badge);
}

/**
 * Generate element ID
 */
function generateElementId(element) {
  const text = element.textContent?.substring(0, 20);
  const parent = element.closest(".message-date-group");
  const parentId = parent?.getAttribute("id");
  return `${text}-${parentId}`;
}

/**
 * Start observing DOM
 */
function startObserver() {
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  console.log("Safe Chat AI: Telegram monitoring active");
}

/**
 * Initialize content script
 */
function init() {
  // Wait for Telegram to load
  const checkTelegram = setInterval(() => {
    if (document.querySelector(".message-list")) {
      clearInterval(checkTelegram);
      startObserver();
      console.log("Safe Chat AI: Initialized on Telegram Web");
    }
  }, 1000);

  // Fallback initialization after 10 seconds
  setTimeout(() => {
    clearInterval(checkTelegram);
    startObserver();
  }, 10000);
}

// Start initialization
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
