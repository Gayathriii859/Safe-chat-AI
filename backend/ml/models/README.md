# ML Models Directory

This directory contains trained machine learning models for toxicity detection. Due to their large file sizes (~6-7MB), binary model files (`.joblib`) are not stored in git but are generated during deployment or training.

## Available Models

### toxicity_comprehensive
- **Description**: Comprehensive toxicity/hate speech classifier trained on 157,116 samples from 5 datasets
- **Accuracy**: 85.81%
- **F1-Score**: 87.20%  
- **Classes**: hate_speech, neutral, offensive_language
- **Ensemble**: VotingClassifier (RandomForest + AdaBoost + LogisticRegression)

### toxicity_v4
- **Description**: Fallback model - trained on 24,960 samples
- **Accuracy**: 89.26%
- **Ensemble**: RandomForest + GradientBoosting + NaiveBayes

## File Structure

Each model directory contains:
- `metadata.json` - Model metrics, training configuration, and class information
- `model.joblib` - Trained sklearn model (generated automatically)
- `vectorizer.joblib` - TF-IDF vectorizer for text preprocessing (generated automatically)

## Generating Models

### Option 1: Train During Deployment (Recommended)

The comprehensive model will be automatically trained if not found by running:

```bash
cd backend/ml
python train_fast_comprehensive.py
```

This creates the necessary `.joblib` files in the `toxicity_comprehensive/` directory.

### Option 2: Pre-training

Train models locally before deployment:

```bash
# From backend directory
python ml/train_fast_comprehensive.py

# Copy model files to the models directory
# This will be done automatically during deployment
```

## Why Binary Files Are Not in Git

- **Size**: Model files are 6-7MB, which bloats the repository
- **Deployment**: Large files can cause deployment failures or timeouts
- **Redundancy**: Models can be regenerated from training scripts

## Deployment Behavior

When the backend starts:

1. Checks if `toxicity_comprehensive/model.joblib` exists
2. If not found, trains the comprehensive model automatically (first startup)
3. Falls back to `toxicity_v4` if comprehensive model fails to load
4. Health check endpoint `/api/health` confirms server is ready

## Local Development

To test locally with models:

```bash
# From backend directory
npm install
python ml/train_fast_comprehensive.py
node index.js
```

The `/api/ml/metrics` endpoint will serve metrics from whichever model is loaded.
