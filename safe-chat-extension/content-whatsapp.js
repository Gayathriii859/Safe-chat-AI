/**
 * Safe Chat AI - WhatsApp Web Content Script
 * Detects and flags toxic messages in WhatsApp Web conversations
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
 * WhatsApp Message Selectors
 * These target the specific DOM elements used in WhatsApp Web
 */
const WHATSAPP_SELECTORS = {
  message: "div[data-testid='msg-container'] span.selectable-text",
  messageContainer: "div[data-testid='msg-container']",
  senderName: "span.aN0jH",
};

/**
 * Mutation Observer to detect new messages
 */
let processedMessages = new Set();
const observer = new MutationObserver((mutations) => {
  if (!isEnabled) return;

  mutations.forEach((mutation) => {
    if (mutation.addedNodes.length) {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) { // Element node
          // Check if this is a message element or contains message elements
          const messages = node.querySelectorAll?.(WHATSAPP_SELECTORS.message) || [];
          if (node.matches?.(WHATSAPP_SELECTORS.message)) {
            messages = [node];
          }

          messages.forEach((msgElement) => {
            processMessage(msgElement);
          });
        }
      });
    }
  });
});

/**
 * Process a single message element
 */
async function processMessage(msgElement) {
  // Skip if already processed
  const elementId = generateElementId(msgElement);
  if (processedMessages.has(elementId)) return;
  processedMessages.add(elementId);

  const text = msgElement.innerText?.trim();
  if (!text || text.length === 0) return;

  try {
    // Send message for analysis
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
 * Apply visual styling to flagged messages
 */
function applyToxicStyling(msgElement, score, category, riskLevel) {
  // Blur the message
  msgElement.style.filter = `blur(${blurIntensity})`;
  msgElement.style.transition = "all 0.3s ease";
  msgElement.style.userSelect = "none";

  // Add background color based on risk level
  const colors = {
    high: "rgba(255, 59, 48, 0.1)",    // Red
    medium: "rgba(255, 152, 0, 0.1)",  // Orange
    low: "rgba(33, 150, 243, 0.1)",    // Blue
  };

  const parentElement = msgElement.closest(WHATSAPP_SELECTORS.messageContainer);
  if (parentElement) {
    parentElement.style.backgroundColor = colors[riskLevel] || colors.low;
    parentElement.style.borderLeft = `4px solid ${
      riskLevel === "high" ? "#ff3b30" : riskLevel === "medium" ? "#ff9800" : "#2196f3"
    }`;
    parentElement.style.paddingLeft = "8px";
  }

  // Add click-to-reveal functionality
  addRevealHandler(msgElement);
}

/**
 * Add click-to-reveal handler for blurred messages
 */
function addRevealHandler(msgElement) {
  msgElement.style.cursor = "pointer";
  
  msgElement.addEventListener("click", (e) => {
    e.stopPropagation();
    
    const isBlurred = msgElement.style.filter.includes("blur");
    if (isBlurred) {
      msgElement.style.filter = "none";
      msgElement.style.opacity = "0.7";
      msgElement.title = "Click to hide";
    } else {
      msgElement.style.filter = `blur(${blurIntensity})`;
      msgElement.style.opacity = "1";
      msgElement.title = "Click to reveal";
    }
  }, { once: false });

  msgElement.title = "Flagged: Click to reveal";
}

/**
 * Show warning badge next to flagged message
 */
function showWarningBadge(msgElement, category, score) {
  const badge = document.createElement("span");
  badge.className = "safe-chat-warning-badge";
  badge.textContent = "⚠️";
  badge.title = `Flagged: ${category} (${(score * 100).toFixed(0)}%)`;
  badge.style.cssText = `
    display: inline-block;
    margin-left: 8px;
    font-size: 14px;
    cursor: help;
    animation: pulse 2s infinite;
  `;

  msgElement.parentElement?.appendChild(badge);
}

/**
 * Start observing the DOM for new messages
 */
function startObserver() {
  const targetNode = document.body;
  
  observer.observe(targetNode, {
    childList: true,
    subtree: true,
    attributes: false,
  });

  console.log("Safe Chat AI: WhatsApp monitoring active");
}

/**
 * Generate unique ID for element to avoid reprocessing
 */
function generateElementId(element) {
  const text = element.textContent?.substring(0, 20);
  const timestamp = element.closest(WHATSAPP_SELECTORS.messageContainer)?.getAttribute("data-testid");
  return `${text}-${timestamp}`;
}

/**
 * Initialize content script
 */
function init() {
  // Wait for WhatsApp Web to load
  waitForElement(document.body, () => {
    startObserver();
    console.log("Safe Chat AI: Initialized on WhatsApp Web");
  });
}

/**
 * Helper: Wait for element to appear in DOM
 */
function waitForElement(parent, callback, timeout = 30000) {
  if (parent.querySelector(WHATSAPP_SELECTORS.messageContainer)) {
    callback();
    return;
  }

  const timer = setTimeout(() => {
    console.warn("Safe Chat AI: Timeout waiting for WhatsApp messages");
  }, timeout);

  const observer = new MutationObserver(() => {
    if (parent.querySelector(WHATSAPP_SELECTORS.messageContainer)) {
      clearTimeout(timer);
      observer.disconnect();
      callback();
    }
  });

  observer.observe(parent, { childList: true, subtree: true });
}

// Start initialization
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

// CSS Animation for warning badges
const style = document.createElement("style");
style.textContent = `
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.7; }
  }
`;
document.head.appendChild(style);
