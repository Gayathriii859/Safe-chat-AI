/**
 * Content Analysis Routes for Files & Text
 * Supports: File uploads, bulk text analysis, content page analysis
 * Features: Toggle mode (strict/moderate/lenient), multiple file formats
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { analyzeMessageAndNotify } = require('../services/toxicMessageHandler');
const { performToxicityAnalysis } = require('../services/toxicMessageHandler');

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['text/plain', 'text/csv', 'application/json', 'application/pdf'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Allowed: txt, csv, json, pdf'));
    }
  },
});

/**
 * POST /api/analyze/content
 * Analyze any text content with toggleable sensitivity
 * 
 * Body: {
 *   text: string,
 *   mode: 'strict' | 'moderate' | 'lenient' (default: 'moderate'),
 *   context?: string (e.g., 'chat', 'comment', 'post', 'feedback')
 * }
 */
router.post('/analyze/content', async (req, res) => {
  try {
    const { text, mode = 'moderate', context = 'content' } = req.body;

    // Validation
    if (!text || typeof text !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Text content is required',
      });
    }

    if (text.length === 0 || text.length > 10000) {
      return res.status(400).json({
        success: false,
        error: 'Text must be between 1 and 10000 characters',
      });
    }

    // Validate mode
    const validModes = ['strict', 'moderate', 'lenient'];
    if (!validModes.includes(mode)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid mode. Must be: strict, moderate, or lenient',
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
        error: 'Analysis failed',
      });
    }

    // Determine if flagged based on mode
    const isFlagged = analysis.toxicity_score >= threshold;

    // Use censored text from ML result if available, otherwise just use original
    const display_text = isFlagged ? (analysis.censored_text || text) : text;

    // Build response
    const response = {
      success: true,
      text: display_text.substring(0, 1000) + (display_text.length > 1000 ? '...' : ''),
      analysis: {
        toxicity_score: analysis.toxicity_score,
        normalized_score: Math.round(analysis.toxicity_score * 100),
        primary_category: analysis.primary_category,
        all_categories: analysis.categories,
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
    console.error('Error analyzing content:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * POST /api/analyze/file
 * Analyze content from uploaded file
 * Supports: txt, csv, json
 * 
 * Form data:
 * - file: multipart file
 * - mode: 'strict' | 'moderate' | 'lenient'
 * - extract_fields?: comma-separated field names (for CSV/JSON)
 */
router.post('/analyze/file', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'File is required',
      });
    }

    const { mode = 'moderate', extract_fields } = req.body;
    const fileContent = req.file.buffer.toString('utf-8');
    const fileName = req.file.originalname;
    const fileExt = path.extname(fileName).toLowerCase();

    // Parse file based on type
    let textsToAnalyze = [];

    try {
      if (fileExt === '.txt') {
        textsToAnalyze = [fileContent];
      } else if (fileExt === '.csv') {
        textsToAnalyze = parseCSV(fileContent, extract_fields);
      } else if (fileExt === '.json') {
        textsToAnalyze = parseJSON(fileContent, extract_fields);
      } else {
        return res.status(400).json({
          success: false,
          error: 'Unsupported file format',
        });
      }
    } catch (parseError) {
      return res.status(400).json({
        success: false,
        error: `Failed to parse file: ${parseError.message}`,
      });
    }

    // Get threshold based on mode
    const thresholds = {
      strict: 0.45,
      moderate: 0.55,
      lenient: 0.70,
    };
    const threshold = thresholds[mode];

    // Analyze all texts
    const analysisResults = [];
    let flaggedCount = 0;
    const categoryCount = {};

    for (const text of textsToAnalyze) {
      if (!text || text.trim().length === 0) continue;

      try {
        const analysis = await performToxicityAnalysis(text);
        const isFlagged = analysis.toxicity_score >= threshold;

        // Use censored text from ML result if available
        const current_text = (isFlagged && analysis.censored_text) ? analysis.censored_text : text;

        analysisResults.push({
          text: current_text.substring(0, 150) + (current_text.length > 150 ? '...' : ''),
          toxicity_score: analysis.toxicity_score,
          category: analysis.primary_category,
          flagged: isFlagged,
        });

        if (isFlagged) {
          flaggedCount++;
          categoryCount[analysis.primary_category] = (categoryCount[analysis.primary_category] || 0) + 1;
        }
      } catch (analyzeError) {
        console.error('Error analyzing text:', analyzeError);
      }
    }

    // Summary statistics
    const totalAnalyzed = analysisResults.length;
    const flagRate = totalAnalyzed > 0 ? ((flaggedCount / totalAnalyzed) * 100).toFixed(2) : 0;

    const response = {
      success: true,
      file_info: {
        name: fileName,
        size_kb: (req.file.size / 1024).toFixed(2),
        type: fileExt,
      },
      analysis_summary: {
        total_items_analyzed: totalAnalyzed,
        flagged_count: flaggedCount,
        clean_count: totalAnalyzed - flaggedCount,
        flag_rate_percent: flagRate,
        mode: mode,
        threshold: threshold,
      },
      flagged_by_category: categoryCount,
      details: analysisResults.slice(0, 50), // Return first 50 for performance
      total_details_available: analysisResults.length,
      timestamp: new Date().toISOString(),
    };

    // Add risk assessment
    if (flagRate > 30) {
      response.risk_assessment = 'HIGH: Multiple toxic entries detected';
    } else if (flagRate > 10) {
      response.risk_assessment = 'MEDIUM: Some toxic entries detected';
    } else if (flagRate > 0) {
      response.risk_assessment = 'LOW: Minor toxic entries detected';
    } else {
      response.risk_assessment = 'SAFE: No toxic content detected';
    }

    res.json(response);
  } catch (error) {
    console.error('Error analyzing file:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * POST /api/analyze/batch
 * Analyze multiple text items in one request
 * 
 * Body: {
 *   items: [{ text: string, id?: string },...],
 *   mode: 'strict' | 'moderate' | 'lenient',
 * }
 */
router.post('/analyze/batch', async (req, res) => {
  try {
    const { items = [], mode = 'moderate' } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Items array is required and must not be empty',
      });
    }

    if (items.length > 1000) {
      return res.status(400).json({
        success: false,
        error: 'Maximum 1000 items per request',
      });
    }

    const threshold = { strict: 0.65, moderate: 0.70, lenient: 0.80 }[mode];
    const results = [];

    for (const item of items) {
      if (!item.text) continue;

      try {
        const analysis = await performToxicityAnalysis(item.text);
        const isFlagged = analysis.toxicity_score >= threshold;

        results.push({
          id: item.id || undefined,
          text: item.text.substring(0, 100),
          toxicity_score: analysis.toxicity_score,
          category: analysis.primary_category,
          flagged: isFlagged,
        });
      } catch (error) {
        console.error('Error in batch analysis:', error);
        results.push({
          id: item.id || undefined,
          error: 'Analysis failed',
        });
      }
    }

    const flaggedCount = results.filter(r => r.flagged).length;

    res.json({
      success: true,
      mode: mode,
      total_items: results.length,
      flagged_count: flaggedCount,
      clean_count: results.length - flaggedCount,
      results: results,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error in batch analysis:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * Enhanced Statistics with Mode Breakdown
 * GET /api/analyze/stats
 */
router.get('/analyze/stats', async (req, res) => {
  try {
    const ToxicFlaggedMessage = require('../models/toxic_flagged_message');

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
            _id: '$primary_category',
            count: { $sum: 1 },
            avg_score: { $avg: '$toxicity_score' },
            max_score: { $max: '$toxicity_score' },
          },
        },
        { $sort: { count: -1 } },
      ]),
      daily_breakdown: await ToxicFlaggedMessage.aggregate([
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$created_at' },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 30 },
      ]),
      modes_recommendation: {
        strict: 'Use for critical content (educational, official)',
        moderate: 'Use for general user-generated content (default)',
        lenient: 'Use for casual communication (reduce false positives)',
      },
    };

    res.json({
      success: true,
      stats: stats,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

// ==================== HELPER FUNCTIONS ====================

function parseCSV(csvContent, extractFields) {
  const lines = csvContent.split('\n').filter(line => line.trim());
  if (lines.length === 0) return [];

  const headers = lines[0].split(',').map(h => h.trim());
  const textsToAnalyze = [];

  // If extract_fields specified, use only those columns
  let fieldsToUse = extractFields ? extractFields.split(',').map(f => f.trim()) : headers;

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map(v => v.trim());
    const rowTexts = [];

    fieldsToUse.forEach(field => {
      const idx = headers.indexOf(field);
      if (idx !== -1 && values[idx]) {
        rowTexts.push(values[idx]);
      }
    });

    if (rowTexts.length > 0) {
      textsToAnalyze.push(rowTexts.join(' '));
    }
  }

  return textsToAnalyze;
}

function parseJSON(jsonContent, extractFields) {
  const data = JSON.parse(jsonContent);
  const textsToAnalyze = [];

  if (Array.isArray(data)) {
    data.forEach(item => {
      if (typeof item === 'string') {
        textsToAnalyze.push(item);
      } else if (typeof item === 'object') {
        if (extractFields) {
          extractFields.split(',').forEach(field => {
            if (item[field.trim()]) {
              textsToAnalyze.push(String(item[field.trim()]));
            }
          });
        } else {
          Object.values(item).forEach(val => {
            if (typeof val === 'string') {
              textsToAnalyze.push(val);
            }
          });
        }
      }
    });
  } else if (typeof data === 'object') {
    Object.values(data).forEach(val => {
      if (typeof val === 'string') {
        textsToAnalyze.push(val);
      }
    });
  }

  return textsToAnalyze;
}

function getRiskLevel(score) {
  if (score >= 0.85) return 'CRITICAL';
  if (score >= 0.70) return 'HIGH';
  if (score >= 0.50) return 'MEDIUM';
  if (score >= 0.30) return 'LOW';
  return 'SAFE';
}

function getRecommendations(category, mode) {
  const recommendations = {
    hate_speech: [
      'Remove immediately',
      'Consider user suspension',
      'Review for potential legal issues',
    ],
    cyberbullying: [
      'Issue warning',
      'Offer user support resources',
      'Document incident',
    ],
    harassment: [
      'Contact involved users',
      'Consider temporary mute',
      'Escalate if repeated',
    ],
    threat: [
      'Remove immediately',
      'Report to authorities if credible',
      'Suspend user account',
    ],
  };

  const baseRecommendations = recommendations[category] || [
    'Review content',
    'Apply moderation policy',
    'Monitor for patterns',
  ];

  if (mode === 'strict') {
    baseRecommendations.push('Enhanced review recommended');
  } else if (mode === 'lenient') {
    baseRecommendations.push('Manual review suggested');
  }

  return baseRecommendations;
}

module.exports = router;
