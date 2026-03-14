# Cyberbullying Detection Integration Guide

## Overview

The Safe-Chat-AI backend now includes an **integrated cyberbullying + toxicity detection model** combining the best of both systems:

- **Cyberbullying Detection Module** (from `/cyberbullying-detection`)
- **Toxicity Detection System** (backend/ml)
- **Combined Training Pipeline** with 138,529 deduplicated samples

## Model Hierarchy

The system uses a **priority-based model loading strategy**:

### 1. **toxicity_advanced** (Recommended - Primary Model)
- **Status**: ✅ ACTIVE
- **Training Data**: 138,529 samples from 3 datasets
- **Datasets Combined**:
  - Cyberbullying Detection Dataset: 60 samples
  - Aggression Dataset: 115,763 samples
  - Labeled Data: 24,783 samples
- **Accuracy**: 89.19%
- **F1-Score**: 76.73%
- **ROC-AUC**: 90.60%
- **Type**: RandomForestClassifier with TF-IDF
- **Classes**: non-bullying (0), bullying (1)

### 2. **toxicity_comprehensive** (Fallback)
- **Training Data**: 157,116 samples
- **Accuracy**: 85.81%
- **Type**: VotingClassifier ensemble
- **Classes**: hate_speech, neutral, offensive_language

### 3. **toxicity_v4** (Legacy Fallback)
- **Training Data**: 24,960 samples
- **Accuracy**: 89.26%
- **Type**: RandomForest + GradientBoosting + NaiveBayes

## Integration Architecture

```
backend/ml/
├── preprocess_advanced.py      # Advanced NLP pipeline (new)
│   ├── clean_text()           # Text cleaning + lemmatization
│   ├── extract_toxic_words()  # Toxic indicator extraction
│   ├── normalize_label()      # Multi-format label support
│   ├── load_and_prepare_dataset()
│   └── prepare_multiple_datasets()  # Combines multiple files
│
├── train_advanced_integrated.py (new)
│   ├── AdvancedModelTrainer
│   ├── build_advanced_pipeline()
│   ├── train()
│   └── save_model()
│
├── predict.py (UPDATED)
│   └── Prioritizes toxicity_advanced
│
├── datasets/
│   ├── cyberbullying_detection_dataset.csv (new)
│   ├── aggression_parsed_dataset.csv
│   └── labeled_data.csv
│
└── models/toxicity_advanced/toxicity_advanced/  (new)
    ├── model.joblib          (~7.7 MB)
    ├── vectorizer.joblib     (~112 KB)
    └── metadata.json
```

## Key Features of Advanced System

### 1. **Advanced Preprocessing**
```python
from preprocess_advanced import clean_text

text = "You are USELESS and STUPID!!!"
cleaned = clean_text(text)  # Lemmatized, stopword-removed, normalized
# Result: "useless stupid"
```

**Processing Steps**:
- HTML tag removal
- URL/mention replacement
- Character repetition reduction (e.g., "heyyyy" → "heyy")
- Stopword removal
- Lemmatization
- Special character filtering

### 2. **Multi-Format Dataset Loading**
```python
from preprocess_advanced import load_and_prepare_dataset

# Supports: CSV, Excel, JSON, JSONL
df = load_and_prepare_dataset("data.xlsx")

# Flexible column detection:
# - text columns: text, message, content, comment, tweet
# - label columns: label, class, annotation, target, oh_label

# Automatic label normalization:
# - Boolean: True/False → 1/0
# - String: "bullying", "toxic", "abuse" → 1
# - String: "safe", "clean", "normal" → 0
```

### 3. **Multi-Dataset Combination**
```python
from preprocess_advanced import prepare_multiple_datasets

datasets = [
    "cyberbullying_detection_dataset.csv",
    "aggression_parsed_dataset.csv",
    "labeled_data.csv"
]

combined_df = prepare_multiple_datasets(datasets)
# Result: 138,529 deduplicated samples
```

### 4. **Advanced Training Pipeline**
```python
from train_advanced_integrated import AdvancedModelTrainer

trainer = AdvancedModelTrainer()
pipeline, metrics = trainer.train(texts, labels)
model_dir = trainer.save_model(pipeline, metrics)

# Metrics include:
# - Accuracy, Precision, Recall, F1-Score
# - ROC-AUC Score
# - Cross-validation F1 (3-fold)
# - Confusion matrix
# - Classification report per class
```

## Backend Integration

### Prediction Endpoint
```bash
# POST /api/analyze/text
# Body: { text: "Your text here" }

# Returns: { 
#   prediction: 0 or 1,
#   confidence: float,
#   toxicity_level: "low|medium|high"
# }
```

### Metrics Endpoint
```bash
# GET /api/ml/metrics
# Returns: {
#   version: "toxicity_advanced",
#   accuracy: 0.8919,
#   f1_score: 0.7673,
#   label_distribution: { ... },
#   datasets_used: 3,
#   model_type: "RandomForestClassifier with TF-IDF (200 trees)"
# }
```

## Deployment Setup

### Local Development

1. **Install Dependencies**
```bash
cd backend
pip install -r requirements_ml.txt
pip install scikit-learn pandas nltk
```

2. **Train Model**
```bash
cd ml
python train_advanced_integrated.py
```

This generates:
- `models/toxicity_advanced/toxicity_advanced/model.joblib`
- `models/toxicity_advanced/toxicity_advanced/vectorizer.joblib`
- `models/toxicity_advanced/toxicity_advanced/metadata.json`

3. **Start Backend**
```bash
cd backend
npm install
node index.js
```

### Production Deployment

The model files **are not stored in git** to keep the repository lean:

1. **On First Deployment**:
   - Render/deployment platform detects missing model files
   - Runs: `python backend/ml/train_advanced_integrated.py`
   - Model files generated automatically

2. **Subsequent Deployments**:
   - Models cached in deployment environment
   - No retraining unless `train_advanced_integrated.py` is executed manually

## Training Performance

### Advanced Model Training
```
Dataset Combination:
✓ Cyberbullying Detection: 60 samples
✓ Aggression: 115,763 samples
✓ Labeled Data: 24,783 samples
────────────────────────────
Total Unique: 138,529 samples

Label Distribution:
  Non-bullying: 105,187 (76%)
  Bullying: 33,342 (24%)

Model Performance:
  Accuracy:  89.19%
  Precision: 79.63%
  Recall:    74.04%
  F1-Score:  76.73%
  ROC-AUC:   90.60%
  CV F1:     77.19% ± 0.31%

Training Time: ~2 minutes on modern hardware
```

## File Size Considerations

### Why Models Are Not in Git

**Model sizes** (not stored in repo):
- `model.joblib`: 7.7 MB (RandomForest)
- `vectorizer.joblib`: 112 KB (TF-IDF)
- **Total**: ~7.8 MB per model

**Repository considerations**:
- Each model doubles repo size
- Deployment platforms have size limits
- Git becomes slow with large binaries
- Models can be regenerated from training scripts

**Solution**:
- Store training scripts (`train_advanced_integrated.py`)
- Store datasets (text files, compressed)
- Models auto-generated on deployment

## Class Labels

### Advanced Model Classes
- **0** = Non-bullying (safe, clean text)
- **1** = Bullying/Toxic (abusive, concerning content)

### Legacy Comprehensive Model Classes
- **hate_speech** = Hate speech content
- **neutral** = Neutral/normal text
- **offensive_language** = Offensive language

## Extending the System

### Adding New Datasets

```python
# 1. Add dataset to backend/ml/datasets/
cp new_dataset.csv backend/ml/datasets/new_dataset.csv

# 2. Update train_advanced_integrated.py
datasets = [
    "datasets/cyberbullying_detection_dataset.csv",
    "datasets/aggression_parsed_dataset.csv",
    "datasets/labeled_data.csv",
    "datasets/new_dataset.csv",  # ADD HERE
]

# 3. Retrain
python backend/ml/train_advanced_integrated.py
```

### Custom Preprocessing

```python
from preprocess_advanced import clean_text, normalize_label

# Use in your own pipeline
def prepare_custom_data(df):
    df['text'] = df['text'].map(clean_text)
    df['label'] = df['label'].map(normalize_label)
    return df
```

## Troubleshooting

### Model Not Loading

**Check priority order** in `predict.py`:
1. Advanced model path
2. Comprehensive model path
3. V4 model path

**Verify paths** are correct:
```bash
# Should exist:
backend/ml/models/toxicity_advanced/toxicity_advanced/model.joblib
backend/ml/models/toxicity_advanced/toxicity_advanced/vectorizer.joblib
```

### Training Errors

**If running out of memory**:
- Reduce `max_features` in TF-IDF (currently 3000)
- Reduce `n_estimators` in RandomForest (currently 200)

**Check NLTK resources**:
```bash
python -c "from preprocess_advanced import _ensure_nlp_resources; _ensure_nlp_resources(); print('Resources OK')"
```

## References

- **Cyberbullying Detection**: `/cyberbullying-detection/`
- **Advanced Preprocessing**: `backend/ml/preprocess_advanced.py`
- **Training Script**: `backend/ml/train_advanced_integrated.py`
- **Prediction Module**: `backend/ml/predict.py`
- **Backend Integration**: `backend/index.js` (lines ~670+)
