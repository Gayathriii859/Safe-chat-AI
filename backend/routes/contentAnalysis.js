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

    // Validation
    if (!text || typeof text !== "string") {
      return res.status(400).json({
        success: false,
        error: "Text content is required",
      });
    }

    if (text.length === 0 || text.length > 10000) {
      return res.status(400).json({
        success: false,
        error: "Text must be between 1 and 10000 characters",
      });
    }

    // Validate mode
    const validModes = ["strict", "moderate", "lenient"];
    if (!validModes.includes(mode)) {
      return res.status(400).json({
        success: false,
        error: "Invalid mode. Must be: strict, moderate, or lenient",
      });
    }

    // Get threshold based on mode
    const thresholds = {
      strict: 0.45,    // Matches production model default
      moderate: 0.55,  // Balanced
      lenient: 0.70,   // Only clear violations
    };
    const threshold = thresholds[mode];

    // Analyze text
    const analysis = await performToxicityAnalysis(text);

    if (!analysis || analysis.success === false) {
      return res.status(500).json({
        success: false,
        error: "Analysis failed",
      });
    }

    // Determine if flagged based on mode
    const isFlagged = analysis.toxicity_score >= threshold;

    // Use censored text from ML result if available, otherwise just use original
    const display_text = isFlagged ? (analysis.censored_text || text) : text;

    // Build response
    const response = {
      success: true,
      text: display_text.substring(0, 1000) + (display_text.length > 1000 ? "..." : ""),
      analysis: {
        primary_category: analysis.primary_category,
      },
      detection: {
        flagged: isFlagged,
        mode: mode,
        threshold: threshold,
        risk_level: getRiskLevel(analysis.toxicity_score),
      },
      context: context,
      timestamp: new Date().toISOString(),
    };

    // Add recommendations
    if (isFlagged) {
      response.recommendations = getRecommendations(analysis.primary_category, mode);
    }

    res.json(response);
  } catch (error) {
    console.error("Error analyzing content:", error);
    res.status(500).json({
      success: false,
      error: "Internal server error",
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
