/**
 * Content Analysis Routes for Text
 * Supports: bulk text analysis, content page analysis
 * Features: Toggle mode (strict/moderate/lenient)
 */

const express = require("express");
const router = express.Router();
const rateLimit = require("express-rate-limit");
const { performToxicityAnalysis } = require("../services/toxicMessageHandler");

// ===== SECURITY FIX: Rate limiting for analysis endpoint =====
// HIGH: Prevent DoS attacks on ML model
const analysisLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 20, // 20 requests per minute
  keyGenerator: (req) => {
    // Use authenticated user ID if available, fall back to IP
    return req.user?.id || req.ip;
  },
  message: 'Too many analysis requests, please try again in a few minutes',
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * POST /api/analyze/content
 * Analyze any text content with toggleable sensitivity
 * 
 * Body: {
 *   text: string,
 *   mode: "strict" | "moderate" | "lenient" (default: "moderate"),
 *   context?: string (e.g., "chat", "comment", "post", "feedback")
 * }
 */
router.post("/analyze/content", analysisLimiter, async (req, res) => {
  try {
    const { text, mode = "moderate", context = "content" } = req.body;

    // ===== COMPREHENSIVE VALIDATION =====
    if (!text || typeof text !== "string") {
      return res.status(400).json({
        success: false,
        error: "Text content is required",
        code: "INVALID_TEXT"
      });
    }

    const trimmedText = text.trim();
    if (trimmedText.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Text cannot be empty",
        code: "EMPTY_TEXT"
      });
    }

    if (trimmedText.length > 10000) {
      return res.status(400).json({
        success: false,
        error: "Text must not exceed 10000 characters",
        code: "TEXT_TOO_LONG"
      });
    }

    // Validate mode
    const validModes = ["strict", "moderate", "lenient"];
    if (!validModes.includes(mode)) {
      return res.status(400).json({
        success: false,
        error: "Invalid mode. Must be: strict, moderate, or lenient",
        code: "INVALID_MODE"
      });
    }

    // ===== GET THRESHOLD BASED ON MODE =====
    const thresholds = {
      strict: 0.45,    // Very sensitive
      moderate: 0.55,  // Balanced (default)
      lenient: 0.70,   // Less sensitive
    };
    const threshold = thresholds[mode];

    // ===== ANALYZE TEXT FOR TOXICITY =====
    let analysis;
    try {
      analysis = await performToxicityAnalysis(trimmedText);
    } catch (analysisErr) {
      console.error("[ANALYSIS] Toxicity analysis failed:", analysisErr);
      return res.status(500).json({
        success: false,
        error: "Text analysis service unavailable",
        code: "ANALYSIS_FAILED",
        message: analysisErr.message
      });
    }

    if (!analysis || analysis.success === false) {
      return res.status(500).json({
        success: false,
        error: "Analysis failed - unable to process content",
        code: "ANALYSIS_ERROR"
      });
    }

    // ===== DETERMINE IF FLAGGED BASED ON MODE =====
    const isFlagged = analysis.toxicity_score >= threshold;
    const riskLevel = getRiskLevel(analysis.toxicity_score);

    // Use censored text from ML if flagged, otherwise original
    const display_text = isFlagged && analysis.censored_text 
      ? analysis.censored_text 
      : trimmedText;

    // ===== BUILD COMPREHENSIVE RESPONSE =====
    const response = {
      success: true,
      text: display_text.substring(0, 1000) + (display_text.length > 1000 ? "...[truncated]" : ""),
      analysis: {
        toxicity_score: parseFloat(analysis.toxicity_score.toFixed(4)),
        primary_category: analysis.primary_category || "unknown",
        categories: analysis.categories || {},
        emotions: analysis.emotions || [],
        severity: analysis.severity || "low"
      },
      detection: {
        flagged: isFlagged,
        mode: mode,
        threshold: threshold,
        risk_level: riskLevel,
        confidence: parseFloat(((1 - Math.abs(analysis.toxicity_score - threshold)) * 100).toFixed(2)) + "%"
      },
      context: context,
      timestamp: new Date().toISOString(),
    };

    // ===== ADD RECOMMENDATIONS IF FLAGGED =====
    if (isFlagged) {
      response.recommendations = getRecommendations(analysis.primary_category, mode);
      response.actions = getActions(riskLevel);
    }

    res.json(response);
  } catch (error) {
    console.error("[CONTENT_ANALYSIS] Unexpected error:", error);
    res.status(500).json({
      success: false,
      error: "Internal server error",
      code: "INTERNAL_ERROR",
      message: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

/**
 * Enhanced Statistics with Mode Breakdown
 * GET /api/analyze/stats
 */
router.get("/analyze/stats", async (req, res) => {
  try {
    const ToxicFlaggedMessage = require("../models/toxic_flagged_message");

    const stats = {
      summary: {
        total_analyzed: await ToxicFlaggedMessage.countDocuments(),
        flagged_strict: await ToxicFlaggedMessage.countDocuments({ toxicity_score: { $gte: 0.65 } }),
        flagged_moderate: await ToxicFlaggedMessage.countDocuments({ toxicity_score: { $gte: 0.70 } }),
        flagged_lenient: await ToxicFlaggedMessage.countDocuments({ toxicity_score: { $gte: 0.80 } }),
      },
      by_category: await ToxicFlaggedMessage.aggregate([
        {
          $group: {
            _id: "$primary_category",
            count: { $sum: 1 },
            avg_score: { $avg: "$toxicity_score" },
            max_score: { $max: "$toxicity_score" },
          },
        },
        { $sort: { count: -1 } },
      ]),
      daily_breakdown: await ToxicFlaggedMessage.aggregate([
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m-%d", date: "$created_at" },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 30 },
      ]),
      modes_recommendation: {
        strict: "Use for critical content (educational, official)",
        moderate: "Use for general user-generated content (default)",
        lenient: "Use for casual communication (reduce false positives)",
      },
    };

    res.json({
      success: true,
      stats: stats,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error fetching stats:", error);
    res.status(500).json({
      success: false,
      error: "Internal server error",
    });
  }
});

// ==================== HELPER FUNCTIONS ====================

function getRiskLevel(score) {
  if (score >= 0.85) return "CRITICAL";
  if (score >= 0.70) return "HIGH";
  if (score >= 0.50) return "MEDIUM";
  if (score >= 0.30) return "LOW";
  return "SAFE";
}

/**
 * Get recommended actions based on risk level
 */
function getActions(riskLevel) {
  const actions = {
    CRITICAL: {
      immediate: "Remove content",
      user: "Suspend account",
      escalate: "Report to authorities if threatening",
      notify: "Notify moderators immediately"
    },
    HIGH: {
      immediate: "Quarantine content for review",
      user: "Issue warning",
      escalate: "Escalate to moderators",
      notify: "Document incident"
    },
    MEDIUM: {
      immediate: "Flag for human review",
      user: "Monitor user activity",
      escalate: "Review if pattern detected",
      notify: "Alert on dashboard"
    },
    LOW: {
      immediate: "Monitor",
      user: "No action required",
      escalate: "Track trends",
      notify: "Log for analytics"
    },
    SAFE: {
      immediate: "Allow",
      user: "No action required",
      escalate: "None",
      notify: "None"
    }
  };

  return actions[riskLevel] || actions.MEDIUM;
}

function getRecommendations(category, mode) {
  const recommendations = {
    hate_speech: [
      "Remove immediately",
      "Consider user suspension",
      "Review for potential legal issues",
    ],
    cyberbullying: [
      "Issue warning",
      "Offer user support resources",
      "Document incident",
    ],
    harassment: [
      "Contact involved users",
      "Consider temporary mute",
      "Escalate if repeated",
    ],
    threat: [
      "Remove immediately",
      "Report to authorities if credible",
      "Suspend user account",
    ],
  };

  const baseRecommendations = recommendations[category] || [
    "Review content",
    "Apply moderation policy",
    "Monitor for patterns",
  ];

  if (mode === "strict") {
    baseRecommendations.push("Enhanced review recommended");
  } else if (mode === "lenient") {
    baseRecommendations.push("Manual review suggested");
  }

  return baseRecommendations;
}

module.exports = router;
