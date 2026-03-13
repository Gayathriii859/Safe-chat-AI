const mongoose = require('mongoose');

const textAnalysisSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    user_id: { type: String, required: true, index: true },
    text: { type: String, required: true },
    text_length: { type: Number },
    summary: {
      total_words: Number,
      total_sentences: Number,
      toxic_word_count: Number,
      avg_word_length: Number,
    },
    predictions: {
      cyberbullying_detected: Boolean,
      toxicity_score: Number,
      toxicity_level: String, // 'safe', 'mild', 'toxic', 'severe'
      language_type: String, // 'toxic', 'hate', 'harassment', 'offensive', 'neutral'
      sentiment: String, // 'positive', 'neutral', 'negative'
      detected_toxic_words: [String],
      toxic_word_positions: [
        {
          word: String,
          position: Number,
        },
      ],
    },
    confidence_scores: {
      cyberbullying: Number,
      toxicity: Number,
      language_type: Number,
      sentiment: Number,
      ensemble_confidence: Number,
    },
    model_details: {
      random_forest_score: Number,
      bert_score: Number,
      ensemble_method: String,
      weights: {
        random_forest: Number,
        bert: Number,
      },
    },
    processing_time_ms: Number,
    timestamp: { type: Date, default: Date.now, index: true },
  },
  {
    timestamps: true,
    collection: 'text_analyses',
  }
);

// Create indexes for efficient queries
textAnalysisSchema.index({ user_id: 1, timestamp: -1 });
textAnalysisSchema.index({ toxicity_score: 1 });
textAnalysisSchema.index({ 'predictions.language_type': 1 });

module.exports = mongoose.model('TextAnalysis', textAnalysisSchema);
