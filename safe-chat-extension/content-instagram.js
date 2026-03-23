/**
 * Safe Chat AI - Instagram Content Script
 * Detects and flags toxic comments and messages on Instagram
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
 * Instagram Selectors
 * These target comment and DM elements
 */
const INSTAGRAM_SELECTORS = {
  comment: "span._ap3a", // Comment text in feed
  directMessage: "span._a6-p", // DM text in message list
  messageContainer: "div[role='article']",
  commentText: "span",
};

/**
 * Mutation Observer to detect new comments/messages
 */
let processedElements = new Set();
const observer = new MutationObserver((mutations) => {
  if (!isEnabled) return;

  mutations.forEach((mutation) => {
    if (mutation.addedNodes.length) {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) { // Element node
          // Look for comments
          const comments = node.querySelectorAll?.(INSTAGRAM_SELECTORS.comment) || [];
          const messages = node.querySelectorAll?.(INSTAGRAM_SELECTORS.directMessage) || [];

          [].concat(comments, messages).forEach((elem) => {
            processElement(elem);
          });
        }
      });
    }
  });
});

/**
 * Process a single element (comment or message)
 */
async function processElement(element) {
  // Skip if already processed
  const elementId = generateElementId(element);
  if (processedElements.has(elementId)) return;
  processedElements.add(elementId);

  const text = element.innerText?.trim();
  if (!text || text.length === 0) return;

  try {
    // Send for analysis
    const response = await chrome.runtime.sendMessage({
      type: "ANALYZE_TEXT",
      text: text,
      url: window.location.href,
    });

    if (response.success && response.data) {
      const { toxic, score, category, riskLevel } = response.data;

      if (toxic) {
        applyToxicStyling(element, score, category, riskLevel);

        // Update stats
        chrome.runtime.sendMessage({
          type: "UPDATE_STATS",
          flagged: true,
        });

        if (showWarnings) {
          showWarningIndicator(element, category, score);
        }
      }
    }
  } catch (error) {
    console.debug("Analysis error:", error);
  }
}

/**
 * Apply visual styling to flagged comments/messages
 */
function applyToxicStyling(element, score, category, riskLevel) {
  // Blur the text
  element.style.filter = `blur(${blurIntensity})`;
  element.style.transition = "all 0.3s ease";
  element.style.cursor = "pointer";

  // Color code by risk level
  const borderColors = {
    high: "#ff3b30",    // Red
    medium: "#ff9800",  // Orange
    low: "#2196f3",     // Blue
  };

  const parent = element.closest("div");
  if (parent) {
    parent.style.borderLeft = `3px solid ${borderColors[riskLevel]}`;
    parent.style.paddingLeft = "8px";
  }

  // Add reveal handler
  addRevealHandler(element);
}

/**
 * Add click-to-reveal handler
 */
function addRevealHandler(element) {
  element.addEventListener("click", (e) => {
    e.stopPropagation();
    
    const isBlurred = element.style.filter.includes("blur");
    if (isBlurred) {
      element.style.filter = "none";
      element.title = "Click to hide";
    } else {
      element.style.filter = `blur(${blurIntensity})`;
      element.title = "Flagged content - Click to reveal";
    }
  }, { once: false });

  element.title = "Flagged content - Click to reveal";
}

/**
 * Show warning indicator
 */
function showWarningIndicator(element, category, score) {
  const parent = element.closest("div");
  if (!parent) return;

  const indicator = document.createElement("span");
  indicator.className = "safe-chat-indicator";
  indicator.textContent = "⚠️";
  indicator.title = `${category} (${(score * 100).toFixed(0)}%)`;
  indicator.style.cssText = `
    display: inline;
    margin-left: 4px;
    font-size: 12px;
    cursor: help;
  `;

  element.parentElement?.appendChild(indicator);
}

/**
 * Generate unique ID for element
 */
function generateElementId(element) {
  const text = element.textContent?.substring(0, 20);
  const parent = element.closest("div");
  const parentId = parent?.getAttribute("id");
  return `${text}-${parentId}`;
}

/**
 * Start observing
 */
function startObserver() {
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  console.log("Safe Chat AI: Instagram monitoring active");
}

/**
 * Initialize
 */
function init() {
  startObserver();
  
  // Scan existing content
  setTimeout(() => {
    const comments = document.querySelectorAll(INSTAGRAM_SELECTORS.comment);
    const messages = document.querySelectorAll(INSTAGRAM_SELECTORS.directMessage);
    [].concat(comments, messages).forEach(processElement);
  }, 1000);

  console.log("Safe Chat AI: Initialized on Instagram");
}

// Start initialization
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
