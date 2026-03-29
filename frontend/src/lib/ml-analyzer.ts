import { pipeline } from '@huggingface/transformers';

type HFResult = Array<{ label: string; score: number }>;

let toxicityClassifier: ((text: string) => Promise<unknown>) | null = null;
let emotionClassifier: ((text: string) => Promise<unknown>) | null = null;
let sentimentClassifier: ((text: string) => Promise<unknown>) | null = null;

// Initialize advanced ML models with automatic device detection
const initModels = async () => {
  if (!toxicityClassifier) {
    console.log('Loading toxicity detection model...');
    try {
      toxicityClassifier = (await pipeline(
        'text-classification',
        'Xenova/toxic-bert',
        { 
          dtype: 'q8',
          device: 'webgpu'
        }
      )) as unknown as ((text: string) => Promise<unknown>);
      console.log('✓ Toxicity model loaded successfully');
    } catch (error) {
      console.warn('WebGPU failed, falling back to WASM:', error);
      toxicityClassifier = (await pipeline(
        'text-classification',
        'Xenova/toxic-bert',
        { dtype: 'q8' }
      )) as unknown as ((text: string) => Promise<unknown>);
    }
  }
  
  if (!emotionClassifier) {
    console.log('Loading emotion detection model...');
    try {
      // Using a proper emotion classification model
      emotionClassifier = (await pipeline(
        'text-classification',
        'Xenova/distilbert-base-uncased-emotion',
        { 
          dtype: 'q8',
          device: 'webgpu'
        }
      )) as unknown as ((text: string) => Promise<unknown>);
      console.log('✓ Emotion model loaded successfully');
    } catch (error) {
      console.warn('WebGPU failed for emotion model, falling back to WASM:', error);
      try {
        // Retry with WASM fallback
        emotionClassifier = (await pipeline(
          'text-classification',
          'Xenova/distilbert-base-uncased-emotion',
          { dtype: 'q8' }
        )) as unknown as ((text: string) => Promise<unknown>);
        console.log('✓ Emotion model loaded with WASM fallback');
      } catch (fallbackError) {
        console.error('Failed to load emotion model even with WASM fallback:', fallbackError);
        emotionClassifier = null;
      }
    }
  }

  if (!sentimentClassifier) {
    console.log('Loading sentiment analysis model...');
    try {
      sentimentClassifier = (await pipeline(
        'sentiment-analysis',
        'Xenova/distilbert-base-uncased-finetuned-sst-2-english',
        { 
          dtype: 'q8',
          device: 'webgpu'
        }
      )) as unknown as ((text: string) => Promise<unknown>);
      console.log('✓ Sentiment model loaded successfully');
    } catch (error) {
      console.warn('WebGPU failed for sentiment model, falling back to WASM:', error);
      try {
        // Retry with WASM fallback
        sentimentClassifier = (await pipeline(
          'sentiment-analysis',
          'Xenova/distilbert-base-uncased-finetuned-sst-2-english',
          { dtype: 'q8' }
        )) as unknown as ((text: string) => Promise<unknown>);
        console.log('✓ Sentiment model loaded with WASM fallback');
      } catch (fallbackError) {
        console.error('Failed to load sentiment model even with WASM fallback:', fallbackError);
        sentimentClassifier = null;
      }
    }
  }
};

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

export const analyzeMessage = async (text: string) => {
  // Prefer server-side analysis if available (centralized model or HF proxy)
  try {
    const res = await fetch(`${BACKEND_URL}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (res.ok) {
      const json = await res.json();
      // server returns { data: { is_abusive, abuse_score, abuse_type, emotions, severity } }
      if (json?.data) {
        const d = json.data;
        // normalize shapes to existing frontend format
        return {
          isAbusive: !!d.is_abusive || !!d.isAbusive,
          abuseScore: d.abuse_score ?? d.abuseScore ?? 0,
          abuseType: d.abuse_type ?? d.abuseType ?? null,
          emotions: (d.emotions || d.emotion || []).map((e: any) => ({ label: e.label ?? e[0], score: e.score ?? e[1] ?? 0 })),
          severity: d.severity || 'safe',
        };
      }
    }
  } catch (err) {
    // ignore and fall back to client-side analysis
  }

  try {
    // Initialize models if not already loaded
    await initModels();

    // Parallel analysis for better performance
    const [rawToxicityResult, rawEmotionResult, rawSentimentResult] = await Promise.all([
      toxicityClassifier ? toxicityClassifier(text) : Promise.resolve(null),
      emotionClassifier ? emotionClassifier(text) : Promise.resolve(null),
      sentimentClassifier ? sentimentClassifier(text) : Promise.resolve(null),
    ]);

    const toxicityResult = (rawToxicityResult as HFResult) || [];
    const emotionResult = (rawEmotionResult as HFResult) || null;
    const sentimentResult = (rawSentimentResult as HFResult) || null;

    // Analyze toxicity with enhanced detection
    const toxicityScore = toxicityResult?.[0]?.score ?? 0;

    // Blend ML score with rule-based signals for a richer, more accurate result
    const ruleAnalysis = simpleTextAnalysis(text);
    const ruleScore = ruleAnalysis.abuseScore;

    // Weighted blend: ML model has priority, rule-based boosts borderline cases
    let adjustedToxicityScore = toxicityScore;

    // Boost score if sentiment is very negative
    if (sentimentResult && sentimentResult[0].label === 'NEGATIVE') {
      adjustedToxicityScore = Math.min(1, adjustedToxicityScore * 1.12);
    }

    // Rule-based boost: if rule system detects specific severe patterns, trust it
    if (ruleScore > adjustedToxicityScore && ruleAnalysis.severity === 'high') {
      adjustedToxicityScore = Math.min(1, (adjustedToxicityScore * 0.55) + (ruleScore * 0.45));
    } else if (ruleScore > 0.5 && adjustedToxicityScore < 0.4) {
      // Rule system sees clear abuse the ML missed – give it 35% weight
      adjustedToxicityScore = Math.min(1, (adjustedToxicityScore * 0.65) + (ruleScore * 0.35));
    }

    const isAbusive = adjustedToxicityScore > 0.40 || ruleAnalysis.isAbusive;

    // Prefer rule-based category label (more specific) over generic ML score thresholds
    let abuseType: string | undefined;
    if (isAbusive) {
      if (ruleAnalysis.abuseType && ruleAnalysis.abuseType !== 'Potentially Toxic') {
        abuseType = ruleAnalysis.abuseType;
      } else if (adjustedToxicityScore > 0.87) {
        abuseType = 'Severe Harassment';
      } else if (adjustedToxicityScore > 0.70) {
        abuseType = 'Harassment';
      } else if (adjustedToxicityScore > 0.55) {
        abuseType = 'Hostile Language';
      } else {
        abuseType = 'Potentially Toxic';
      }
    }

    // Use ML-based emotion detection if available, otherwise fallback
    let emotions;
    if (emotionResult && Array.isArray(emotionResult)) {
      emotions = emotionResult.map(e => ({
        label: e.label.toLowerCase(),
        score: e.score
      }));
    } else {
      emotions = generateEmotions(text, adjustedToxicityScore);
    }

    // Enhanced severity calculation combining ML + rule signals
    let severity: 'safe' | 'low' | 'medium' | 'high' = 'safe';
    const maxEmotionScore = Math.max(...emotions.map(e => e.score));
    const combinedScore = (adjustedToxicityScore * 0.75) + (maxEmotionScore * 0.25);

    if (combinedScore > 0.75 || adjustedToxicityScore > 0.85 || ruleAnalysis.severity === 'high') {
      severity = 'high';
    } else if (combinedScore > 0.55 || adjustedToxicityScore > 0.65 || ruleAnalysis.severity === 'medium') {
      severity = 'medium';
    } else if (combinedScore > 0.35 || adjustedToxicityScore > 0.40 || ruleAnalysis.severity === 'low') {
      severity = 'low';
    }

    return {
      isAbusive,
      abuseScore: Math.round(adjustedToxicityScore * 1000) / 1000,
      abuseType,
      emotions,
      severity,
    };
  } catch (error) {
    console.error('ML Analysis error:', error);

    // Fallback to rule-based analysis
    const simpleAnalysis = simpleTextAnalysis(text);
    return simpleAnalysis;
  }
};

// Enhanced rule-based emotion detection as fallback
const generateEmotions = (text: string, toxicityScore: number) => {
  const textLower = text.toLowerCase();
  const words = textLower.split(/\s+/);
  const emotions: Array<{ label: string; score: number }> = [];

  // Expanded emotion lexicons with weighted words – updated from dataset analysis
  const emotionLexicon = {
    anger: {
      high: ['hate', 'furious', 'rage', 'bastard', 'asshole', 'fuck', 'bitch',
             'kill', 'murder', 'merk', 'lynch', 'disgusting', 'pathetic', 'filth',
             'scum', 'trash', 'garbage', 'subhuman', 'outraged', 'livid', 'savage'],
      medium: ['angry', 'mad', 'annoyed', 'pissed', 'irritated', 'damn', 'stupid',
               'idiot', 'moron', 'loser', 'worthless', 'fed up', 'raging', 'crap',
               'terrible', 'awful', 'horrible', 'dumbass', 'jerk', 'creep'],
      low: ['upset', 'frustrated', 'bothered', 'displeased', 'annoying', 'sucks', 'ugh']
    },
    sadness: {
      high: ['depressed', 'hopeless', 'devastated', 'miserable', 'worthless', 'broken',
             'suicidal', 'crying', 'heartbroken', 'destroyed', 'numb', 'shattered'],
      medium: ['sad', 'unhappy', 'disappointed', 'hurt', 'lonely', 'regret', 'sorry',
               'mourning', 'grieving', 'distressed', 'miss you', 'lost'],
      low: ['down', 'blue', 'gloomy', 'sorry', 'bummed', 'meh', 'whatever']
    },
    joy: {
      high: ['amazing', 'wonderful', 'fantastic', 'incredible', 'love', 'excited',
             'thrilled', 'elated', 'overjoyed', 'ecstatic', 'awesome'],
      medium: ['happy', 'great', 'good', 'nice', 'pleased', 'glad', 'cheerful',
               'content', 'enjoy', 'fun', 'lol', 'haha', 'cool', 'sweet'],
      low: ['okay', 'fine', 'alright', 'decent', 'not bad', 'sure']
    },
    fear: {
      high: ['terrified', 'horrified', 'panic', 'dread', 'nightmare', 'terror',
             'threatened', 'stalking', 'danger', 'attack'],
      medium: ['scared', 'afraid', 'anxious', 'worried', 'nervous', 'unsafe',
               'uncomfortable', 'uneasy', 'threatened'],
      low: ['concerned', 'uncertain', 'cautious', 'unsure']
    },
    disgust: {
      high: ['disgusting', 'revolting', 'repulsive', 'vile', 'repugnant',
             'putrid', 'filthy', 'foul', 'despicable', 'degenerate'],
      medium: ['gross', 'nasty', 'sick', 'awful', 'offensive', 'horrible', 'atrocious',
               'unacceptable', 'shameful', 'appalling'],
      low: ['unpleasant', 'distasteful', 'icky', 'weird', 'bad', 'cringe']
    }
  };

  // Calculate emotion scores with weighted detection
  Object.entries(emotionLexicon).forEach(([emotion, levels]) => {
    let score = 0;
    let matchCount = 0;

    words.forEach(word => {
      if (levels.high.includes(word)) {
        score += 0.9;
        matchCount++;
      } else if (levels.medium.includes(word)) {
        score += 0.6;
        matchCount++;
      } else if (levels.low.includes(word)) {
        score += 0.3;
        matchCount++;
      }
    });

    // Normalize and boost based on toxicity for negative emotions
    if (matchCount > 0) {
      score = Math.min(1, score / Math.sqrt(words.length));
      if (['anger', 'disgust', 'fear'].includes(emotion)) {
        score = Math.max(score, toxicityScore * 0.7);
      }
    } else {
      // Base scores when no matches
      if (emotion === 'anger') score = toxicityScore * 0.5;
      else if (emotion === 'disgust') score = toxicityScore * 0.4;
      else if (emotion === 'joy') score = Math.max(0, 0.3 - toxicityScore * 0.3);
      else score = 0.1;
    }

    emotions.push({ label: emotion, score: Math.min(1, Math.max(0, score)) });
  });

  // Normalize scores to ensure they sum to approximately 1
  const totalScore = emotions.reduce((sum, e) => sum + e.score, 0);
  if (totalScore > 0) {
    emotions.forEach(e => e.score = e.score / totalScore);
  }

  return emotions.sort((a, b) => b.score - a.score);
};

// Enhanced rule-based text analysis with comprehensive pattern matching
// Patterns derived from training dataset analysis (3DatasetsCombined.csv – 51 k samples)
const simpleTextAnalysis = (text: string) => {
  const textLower = text.toLowerCase();
  const words = textLower.split(/\W+/).filter(Boolean);

  // ── Severity-graded toxicity phrases ───────────────────────────────────────
  const toxicityPatterns = {
    // Death threats / extreme violence → 1.0 weight
    severe: [
      'kill yourself', 'kys', 'end your life', 'should die', 'deserve to die',
      'kill you', 'i will kill', 'gonna kill', 'gonna murder', 'i hope you die',
      'rape you', 'lynch you', 'hang yourself', 'slit your throat',
      'shoot you', 'bomb you', 'blow you up', 'die bitch', 'die nigger',
    ],
    // Strong slurs / directed attacks → 0.75 weight each
    high: [
      'hate you', 'fuck you', 'piece of shit', 'asshole', 'bastard',
      'bitch', 'whore', 'slut', 'retard', 'retarded', 'faggot', 'fag',
      'cunt', 'dyke', 'tranny', 'subhuman', 'filth', 'scum', 'vermin',
      'deport all', 'go back to', 'you people', 'dirty muslim', 'dirty jew',
      'sand nigger', 'towelhead', 'wetback', 'spic', 'chink', 'gook',
      'cracker', 'white trash', 'trailer trash', 'nazi', 'isis lover',
      'terrorist', 'jihadi', 'savages', 'animals',
    ],
    // Moderate insults / misogyny / dehumanisation → 0.45 weight
    medium: [
      'hate', 'stupid', 'idiot', 'moron', 'dumb', 'loser',
      'pathetic', 'worthless', 'useless', 'trash', 'garbage',
      'hoe', 'thot', 'skank', 'slag', 'tart',
      'negro', 'colored', 'muzzie', 'muzzies', 'islamist',
      'extremist', 'jihadist', 'infidel', 'kaffir',
      'rape', 'rapist', 'pedo', 'perv', 'predator',
      'sexist', 'racist', 'bigot', 'homophobic',
    ],
    // Mild incivility → 0.20 weight
    low: [
      'shut up', 'annoying', 'awful', 'terrible', 'suck',
      'worst', 'disgusting', 'gross', 'nasty', 'toxic',
      'cringe', 'dumb ass', 'jackass', 'jerk',
    ],
  };

  // ── Category-level abuse buckets (for abuse type labelling) ────────────────
  const abuseCategories = {
    racial_slur: [
      'sand nigger', 'wetback', 'spic', 'chink', 'gook', 'towelhead',
      'negro', 'colored', 'negro', 'cracker', 'white trash',
    ],
    hate_speech: [
      'dirty muslim', 'dirty jew', 'muzzie', 'muzzies', 'islamist', 'kaffir',
      'jihadist', 'terrorist', 'isis lover', 'nazi', 'savages', 'subhuman',
      'animals', 'vermin', 'filth', 'scum', 'deport all', 'go back to',
      'you people', 'infidel', 'extremist',
    ],
    sexual_harassment: [
      'rape', 'rapist', 'rape you', 'sexual assault', 'grope',
      'pedo', 'perv', 'predator', 'touching', 'touching without',
    ],
    misogyny: [
      'whore', 'slut', 'hoe', 'thot', 'skank', 'slag', 'tart',
      'bitch', 'send nudes', 'go back to kitchen',
    ],
    homophobia: [
      'faggot', 'fag', 'dyke', 'tranny', 'queer', 'homo',
    ],
    threat: [
      'kill yourself', 'kys', 'kill you', 'i will kill', 'gonna kill',
      'gonna murder', 'lynch', 'hang yourself', 'shoot you', 'bomb you',
      'slit your throat', 'i hope you die', 'die bitch',
    ],
    ableism: [
      'retard', 'retarded', 'spaz', 'spastic', 'cripple', 'handicapped',
    ],
  };

  type Severity = keyof typeof toxicityPatterns;
  const weights: Record<Severity, number> = { severe: 1.0, high: 0.75, medium: 0.45, low: 0.20 };
  const matchedPatterns: Record<Severity, number> = { severe: 0, high: 0, medium: 0, low: 0 };
  const categoryHits: Record<string, number> = {};

  // ── Phrase matching ────────────────────────────────────────────────────────
  (Object.entries(toxicityPatterns) as [Severity, string[]][]).forEach(([severity, patterns]) => {
    patterns.forEach(pattern => {
      if (textLower.includes(pattern)) {
        matchedPatterns[severity]++;
      }
    });
  });

  // ── Category matching ──────────────────────────────────────────────────────
  Object.entries(abuseCategories).forEach(([category, terms]) => {
    let hits = 0;
    terms.forEach(term => { if (textLower.includes(term)) hits++; });
    if (hits > 0) categoryHits[category] = hits;
  });

  // ── Word-level n-word variants (very common in dataset) ────────────────────
  const nWordPattern = /\bn[i1][g9][g9][a@e3][rs]?\b/i;
  if (nWordPattern.test(text)) {
    categoryHits['racial_slur'] = (categoryHits['racial_slur'] || 0) + 2;
    matchedPatterns.high++;
  }

  // ── Compute raw score ──────────────────────────────────────────────────────
  let toxicityScore =
    matchedPatterns.severe * weights.severe +
    matchedPatterns.high   * weights.high   +
    matchedPatterns.medium * weights.medium +
    matchedPatterns.low    * weights.low;

  // Diminishing returns for many low matches
  toxicityScore = 1 - Math.exp(-toxicityScore * 1.4);

  // ── Signal boosters ────────────────────────────────────────────────────────
  // ALL-CAPS aggression signal
  const alphaChars = (text.match(/[a-z]/gi) || []).length;
  const capsChars  = (text.match(/[A-Z]/g) || []).length;
  if (alphaChars > 8 && capsChars / alphaChars > 0.65) {
    toxicityScore = Math.min(1, toxicityScore * 1.25 + 0.05);
  }

  // Many exclamation marks or "!!!"
  const excCount = (text.match(/!/g) || []).length;
  if (excCount >= 3) {
    toxicityScore = Math.min(1, toxicityScore + 0.05);
  }

  // Multiple severe or high hits → compound boost
  const totalHighPlus = matchedPatterns.severe + matchedPatterns.high;
  if (totalHighPlus >= 3) {
    toxicityScore = Math.min(1, toxicityScore + 0.15);
  }

  // ── Determine primary abuse type ────────────────────────────────────────────
  const isAbusive = toxicityScore > 0.35 || matchedPatterns.severe > 0 || matchedPatterns.high >= 1;

  let abuseType: string | undefined;
  if (isAbusive) {
    // Pick the category with the most hits as the primary label
    const topCategory = Object.entries(categoryHits).sort((a, b) => b[1] - a[1])[0]?.[0];

    if (matchedPatterns.severe > 0 || toxicityScore > 0.87) {
      abuseType = topCategory === 'threat' || matchedPatterns.severe > 0
        ? 'Violent Threat'
        : 'Severe Harassment';
    } else if (topCategory === 'racial_slur') {
      abuseType = 'Racial Slur';
    } else if (topCategory === 'hate_speech') {
      abuseType = 'Hate Speech';
    } else if (topCategory === 'sexual_harassment') {
      abuseType = 'Sexual Harassment';
    } else if (topCategory === 'misogyny') {
      abuseType = 'Misogyny / Sexism';
    } else if (topCategory === 'homophobia') {
      abuseType = 'Homophobic Slur';
    } else if (topCategory === 'ableism') {
      abuseType = 'Ableist Language';
    } else if (toxicityScore > 0.70) {
      abuseType = 'Harassment';
    } else if (toxicityScore > 0.55) {
      abuseType = 'Hostile Language';
    } else {
      abuseType = 'Potentially Toxic';
    }
  }

  const emotions = generateEmotions(text, toxicityScore);

  // ── Severity level ──────────────────────────────────────────────────────────
  let severity: 'safe' | 'low' | 'medium' | 'high' = 'safe';
  if (toxicityScore > 0.75 || matchedPatterns.severe > 0) {
    severity = 'high';
  } else if (toxicityScore > 0.55 || matchedPatterns.high >= 2) {
    severity = 'medium';
  } else if (toxicityScore > 0.35 || matchedPatterns.high >= 1) {
    severity = 'low';
  }

  return {
    isAbusive,
    abuseScore: Math.round(toxicityScore * 1000) / 1000,
    abuseType,
    emotions,
    severity,
    categoryHits,  // expose for debugging / admin panel
  };
};

