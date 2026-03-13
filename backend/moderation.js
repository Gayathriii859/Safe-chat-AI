const CATEGORY_PATTERNS = {
  threat: ['kill yourself', 'kys', 'kill you', 'gonna kill', 'i will kill', 'lynch', 'murder', 'hang yourself', 'shoot you', 'die bitch', 'i hope you die', 'deserve to die'],
  racial_slur: ['wetback', 'spic', 'chink', 'gook', 'towelhead', 'sand nigger', 'negro', 'cracker', 'white trash'],
  hate_speech: ['muzzie', 'muzzies', 'islamist', 'kaffir', 'jihadist', 'terrorist', 'nazi', 'subhuman', 'savages', 'vermin', 'filth', 'scum', 'deport all'],
  sexual_harassment: ['rape', 'rapist', 'sexual assault', 'grope', 'pedo', 'predator', 'send nudes'],
  misogyny: ['whore', 'slut', 'skank', 'thot', 'slag'],
  homophobia: ['faggot', 'fag', 'dyke', 'tranny'],
  ableism: ['retard', 'retarded', 'spaz', 'spastic'],
  profanity: ['fuck you', 'piece of shit', 'asshole', 'bastard', 'bitch', 'cunt', 'shit head', 'motherfucker'],
  mild: ['hate', 'stupid', 'idiot', 'moron', 'dumb', 'loser', 'pathetic', 'worthless', 'trash', 'garbage', 'shut up', 'annoying'],
};

const CATEGORY_WEIGHTS = {
  threat: 1.0,
  racial_slur: 0.85,
  hate_speech: 0.8,
  sexual_harassment: 0.85,
  misogyny: 0.75,
  homophobia: 0.75,
  ableism: 0.65,
  profanity: 0.6,
  mild: 0.25,
};

const ABUSE_LABEL_MAP = {
  threat: 'Violent Threat',
  racial_slur: 'Racial Slur',
  hate_speech: 'Hate Speech',
  sexual_harassment: 'Sexual Harassment',
  misogyny: 'Misogyny / Sexism',
  homophobia: 'Homophobic Slur',
  ableism: 'Ableist Language',
  profanity: 'Profanity',
  mild: 'Hostile Language',
};

const EMOTION_KEYWORDS = {
  anger: ['angry', 'rage', 'furious', 'mad', 'hate'],
  joy: ['happy', 'joy', 'glad', 'pleased'],
  sadness: ['sad', 'unhappy', 'depressed', 'sorrow'],
  fear: ['afraid', 'scared', 'fear', 'terrified', 'unsafe'],
  disgust: ['disgust', 'disgusted', 'gross', 'revolting'],
};

function clampScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(1, num));
}

function scoreToSeverity(score) {
  if (score > 0.75) return 'high';
  if (score > 0.55) return 'medium';
  if (score > 0.3) return 'low';
  return 'safe';
}

function normalizeEmotions(emotions, text, abuseScore) {
  if (Array.isArray(emotions) && emotions.length > 0) {
    return emotions
      .map((entry) => ({
        label: String(entry.label || entry[0] || '').toLowerCase(),
        score: clampScore(entry.score ?? entry[1] ?? 0),
      }))
      .filter((entry) => entry.label);
  }

  const textLc = String(text || '').toLowerCase();
  const generated = [];
  for (const [label, words] of Object.entries(EMOTION_KEYWORDS)) {
    if (words.some((word) => textLc.includes(word))) {
      generated.push({ label, score: label === 'anger' ? Math.max(0.65, abuseScore) : 0.55 });
    }
  }
  return generated;
}

function deriveAbuseType(categoryHits, abuseScore) {
  const ordered = ['threat', 'racial_slur', 'hate_speech', 'sexual_harassment', 'misogyny', 'homophobia', 'ableism', 'profanity', 'mild'];
  for (const category of ordered) {
    if (categoryHits[category]) return ABUSE_LABEL_MAP[category];
  }
  if (abuseScore > 0.87) return 'Severe Harassment';
  if (abuseScore > 0.7) return 'Harassment';
  if (abuseScore > 0.55) return 'Hostile Language';
  return abuseScore > 0.3 ? 'Potentially Toxic' : null;
}

/**
 * Analyze text using the trained ML toxicity classifier
 * Returns analysis in the standardized format
 */
async function analyzeTextWithML(text) {
  try {
    const { execSync } = require('child_process');
    const path = require('path');

    // Construct the path to the ML predict CLI script
    const mlScriptPath = path.join(__dirname, 'ml', 'predict_cli.py');
    
    let output;
    try {
      const cmd = `python "${mlScriptPath}" "${text.replace(/"/g, '\\"')}"`;
      console.log('[ML] Executing Python prediction...');
      output = execSync(cmd, {
        timeout: 5000,
        encoding: 'utf-8',
        maxBuffer: 1024 * 1024, // 1MB buffer
        cwd: __dirname,
        stdio: ['pipe', 'pipe', 'pipe']
      }).trim();
      console.log('[ML] Prediction output received');
    } catch (err) {
      // Model might not be available, fall back to next analyzer
      console.warn('[ML] Python execution error:', err.message.split('\n')[0]);
      return null;
    }

    const prediction = JSON.parse(output);

    if (prediction.error) {
      console.warn('[ML] Prediction error:', prediction.error);
      return null;
    }
    
    console.log('[ML] Prediction successful:', prediction.class, `(${prediction.confidence}%)`);

    // Map ML class to abuse score
    let abuseScore = 0;
    const categoryHits = {};
    const confidence = prediction.confidence / 100; // Convert to 0-1 range

    switch (prediction.class) {
      case 'hate_speech':
        abuseScore = 0.75 + (confidence * 0.25); // 0.75-1.0 range
        categoryHits.hate_speech = 2;
        break;
      case 'offensive_language':
        abuseScore = 0.45 + (confidence * 0.3); // 0.45-0.75 range
        categoryHits.offensive_language = 1;
        break;
      case 'neutral':
      default:
        abuseScore = Math.max(0, (confidence - 0.5) * 0.6); // Low base score, adjusted by confidence
        break;
    }

    return {
      is_abusive: abuseScore > 0.3,
      abuse_score: Math.min(1, Math.max(0, abuseScore)),
      abuse_type: abuseScore > 0.45 ? deriveAbuseType(categoryHits, abuseScore) : null,
      severity: scoreToSeverity(abuseScore),
      emotions: [],
      category_hits: categoryHits,
      analysis_source: `ml-classifier:toxicity_v4 (confidence: ${prediction.confidence}%)`,
      raw_prediction: prediction,
    };
  } catch (err) {
    // Silent fail - fall back to other analyzers
    console.warn('[ML] Analyzer exception:', err.message.split('\n')[0]);
    return null;
  }
}

function fallbackAnalyzeText(text) {
  const textLc = String(text || '').toLowerCase();
  const nWordHit = /\bn[i1][g9][g9][a@e3][rs]?\b/i.test(String(text || ''));
  let rawScore = 0;
  const categoryHits = {};

  for (const [category, terms] of Object.entries(CATEGORY_PATTERNS)) {
    let hits = terms.filter((term) => textLc.includes(term)).length;
    if (category === 'racial_slur' && nWordHit) hits += 2;
    if (hits > 0) {
      categoryHits[category] = hits;
      rawScore += hits * CATEGORY_WEIGHTS[category];
    }
  }

  if (nWordHit && !categoryHits.racial_slur) {
    categoryHits.racial_slur = 2;
    rawScore += 2 * CATEGORY_WEIGHTS.racial_slur;
  }

  const abuseScore = Math.min(1, 1 - Math.exp(-rawScore * 1.3));
  const isAbusive = abuseScore > 0.3 || Object.keys(categoryHits).length > 0;
  const abuseType = isAbusive ? deriveAbuseType(categoryHits, abuseScore) : null;
  const emotions = normalizeEmotions([], text, abuseScore);

  return {
    is_abusive: isAbusive,
    abuse_score: abuseScore,
    abuse_type: abuseType,
    severity: scoreToSeverity(abuseScore),
    emotions,
    category_hits: categoryHits,
    analysis_source: 'rule-based',
  };
}

async function tryLocalInference(text, mlServerUrl) {
  const response = await fetch(`${mlServerUrl}/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) return null;
  const payload = await response.json();
  if (!payload?.ok || !payload?.result) return null;
  return {
    ...payload.result,
    analysis_source: `ml-server:${payload.result.model_type || 'unknown'}`,
  };
}

async function tryHfInference(text, hfToken, hfModel) {
  const response = await fetch(`https://api-inference.huggingface.co/models/${hfModel}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${hfToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ inputs: text }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;

  const payload = await response.json();
  let abuseScore = 0;
  if (Array.isArray(payload)) {
    const toxicItem = payload.find((item) => /toxic|abusive|hate|offensive/i.test(item?.label || ''));
    abuseScore = clampScore(toxicItem?.score || 0);
  } else if (payload?.label) {
    const isPositive = /toxic|abusive|hate|offensive/i.test(payload.label);
    abuseScore = clampScore(payload.score ?? (isPositive ? 0.8 : 0.1));
  }

  return {
    is_abusive: abuseScore > 0.45,
    abuse_score: abuseScore,
    abuse_type: abuseScore > 0.45 ? deriveAbuseType({}, abuseScore) : null,
    severity: scoreToSeverity(abuseScore),
    emotions: [],
    category_hits: {},
    analysis_source: `hf:${hfModel}`,
  };
}

function normalizeAnalysis(raw, text) {
  const fallback = fallbackAnalyzeText(text);
  const categoryHits = raw?.category_hits && typeof raw.category_hits === 'object' ? raw.category_hits : fallback.category_hits;
  const abuseScore = clampScore(raw?.abuse_score ?? raw?.abuseScore ?? fallback.abuse_score);
  const severity = raw?.severity || scoreToSeverity(abuseScore);
  const isAbusive = typeof raw?.is_abusive === 'boolean'
    ? raw.is_abusive
    : typeof raw?.isAbusive === 'boolean'
    ? raw.isAbusive
    : abuseScore > 0.3 || Object.keys(categoryHits).length > 0;
  const emotions = normalizeEmotions(raw?.emotions || raw?.emotion, text, abuseScore);
  const abuseType = raw?.abuse_type ?? raw?.abuseType ?? (isAbusive ? deriveAbuseType(categoryHits, abuseScore) : null);

  return {
    is_abusive: isAbusive,
    abuse_score: Number(abuseScore.toFixed(4)),
    abuse_type: abuseType,
    severity,
    emotions,
    category_hits: categoryHits,
    analysis_source: raw?.analysis_source || fallback.analysis_source,
    ...(raw?.raw_prediction && { raw_prediction: raw.raw_prediction }),
  };
}

async function analyzeText(text, options = {}) {
  const safeText = String(text || '').trim();
  if (!safeText) return normalizeAnalysis({}, safeText);

  const mlServerUrl = options.mlServerUrl || process.env.ML_SERVER_URL || 'http://localhost:8001';
  const hfToken = options.hfToken || process.env.HF_API_TOKEN;
  const hfModel = options.hfModel || process.env.HF_MODEL || 'unitary/toxic-bert';

  // Try trained ML model first (fastest, most accurate)
  try {
    const mlResult = await analyzeTextWithML(safeText);
    if (mlResult) return normalizeAnalysis(mlResult, safeText);
  } catch (_) {
    // Fall through to the next analyzer.
  }

  try {
    const local = await tryLocalInference(safeText, mlServerUrl);
    if (local) return normalizeAnalysis(local, safeText);
  } catch (_) {
    // Fall through to the next analyzer.
  }

  if (hfToken) {
    try {
      const remote = await tryHfInference(safeText, hfToken, hfModel);
      if (remote) return normalizeAnalysis(remote, safeText);
    } catch (_) {
      // Fall through to the rule-based analyzer.
    }
  }

  return normalizeAnalysis(fallbackAnalyzeText(safeText), safeText);
}

function analysisFromClientPayload(payload = {}) {
  return normalizeAnalysis({
    is_abusive: payload.is_abusive,
    abuse_score: payload.abuse_score,
    abuse_type: payload.abuse_type,
    severity: payload.severity,
    emotions: payload.emotions,
    category_hits: payload.category_hits,
    analysis_source: 'client-fallback',
  }, payload.content || '');
}

function deriveModerationDecision(analysis) {
  const categoryHits = analysis.category_hits || {};
  const severeHit = Boolean(categoryHits.threat || categoryHits.sexual_harassment);
  const severeCyberbullying = severeHit || analysis.severity === 'high' || analysis.abuse_score >= 0.85;
  const harassment = severeCyberbullying
    || categoryHits.hate_speech
    || categoryHits.misogyny
    || categoryHits.homophobia
    || categoryHits.ableism
    || categoryHits.racial_slur
    || analysis.abuse_score >= 0.6;

  let classification = 'normal_message';
  if (analysis.is_abusive) {
    classification = severeCyberbullying
      ? 'severe_cyberbullying'
      : harassment
      ? 'harassment'
      : 'offensive_language';
  }

  const isQuarantined = classification === 'severe_cyberbullying';
  const recommendedAction = isQuarantined
    ? 'block_message'
    : classification === 'harassment'
    ? 'priority_review'
    : classification === 'offensive_language'
    ? 'flag_for_review'
    : 'allow';

  return {
    classification,
    should_alert: classification !== 'normal_message',
    moderation_status: isQuarantined ? 'blocked' : classification === 'normal_message' ? 'allowed' : 'flagged',
    review_status: isQuarantined ? 'quarantined' : classification === 'normal_message' ? 'cleared' : 'pending_review',
    recommended_action: recommendedAction,
    is_quarantined: isQuarantined,
    quarantine_reason: isQuarantined ? 'Detected as severe cyberbullying or threat.' : null,
    notify_guardian: classification === 'severe_cyberbullying' || classification === 'harassment',
  };
}

module.exports = {
  ABUSE_LABEL_MAP,
  analyzeText,
  analysisFromClientPayload,
  deriveModerationDecision,
  normalizeAnalysis,
};