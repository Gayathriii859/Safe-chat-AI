# SafeChat-AI  –  ML Training Guide

## Quick Start (5 minutes)

```powershell
cd Safe-Chat-AI-main

# 1 – Validate all datasets
python backend/ml/prepare_datasets.py --data_dir backend/ml/datasets

# 2 – Train the model  (~3-5 min on CPU)
python backend/ml/train_fast.py --data_dir backend/ml/datasets --output_dir backend/ml/models/toxicity-v2

# 3 – Start the inference server
$env:TOXIC_MODEL_DIR = "backend/ml/models/toxicity-v2"
uvicorn backend.ml.inference_server:app --host 0.0.0.0 --port 8001
```

---

## Datasets

All three CSV files must be in `backend/ml/datasets/`:

| File | Rows | Schema | Notes |
|---|---|---|---|
| `3DatasetsCombined.csv` | 51,064 | `text`, `class` (0=clean, 1=toxic) | General internet toxicity |
| `labeled_data.csv` | 26,405 | `tweet`, `class` (0=hate, 1=offensive, 2=neither) | Davidson et al. Twitter hate speech |
| `aggression_parsed_dataset.csv` | 115,864 | `Text`, `oh_label` (0=clean, 1=aggressive) | Wikipedia talk aggression |

After merging + deduplication: **92,095 rows** (46% toxic, 54% clean).

You can also add your own app's collected moderation data by exporting the dataset from the backend and passing it to `--project_export`.

---

## Training Scripts

### `train_fast.py`  (Recommended for CPU)
- **Method**: TF-IDF (word 1-3 grams, 150k features) + Logistic Regression
- **Time**: ~3-5 minutes on CPU
- **Results**: ROC-AUC **0.944**, F1-macro **0.870**
- **Output**: `model.joblib`, `model_card.json`, `eval.json`

```powershell
python backend/ml/train_fast.py `
  --data_dir backend/ml/datasets `
  --output_dir backend/ml/models/toxicity-v2 `
  --threshold 0.45 `
  --aggression_cap 30000
```

Project-specific fine-tuning:

```powershell
# 1. Export your app's collected moderation data (admin token required)
curl -H "Authorization: Bearer <admin-token>" http://localhost:4000/api/export-dataset -o backend/ml/datasets/project_export.json

# 2. Retrain with the bundled corpora plus your own messages and annotations
python backend/ml/train_fast.py `
  --data_dir backend/ml/datasets `
  --project_export backend/ml/datasets/project_export.json `
  --output_dir backend/ml/models/toxicity-v2 `
  --threshold 0.45
```

Key flags:

| Flag | Default | Description |
|---|---|---|
| `--project_export` | — | JSON produced by `/api/export-dataset`; adds project messages + annotations |
| `--threshold` | 0.45 | Minimum toxic probability to flag |
| `--aggression_cap` | 30000 | Max clean rows from aggression dataset |
| `--skip_combined` | — | Skip 3DatasetsCombined.csv |
| `--skip_davidson` | — | Skip labeled_data.csv |
| `--skip_aggression` | — | Skip aggression_parsed_dataset.csv |

### `train_on_combined_dataset.py`  (GPU recommended)
- **Method**: DistilBERT fine-tuning (HuggingFace Transformers)
- **Time**: ~15 hours CPU / ~45 min GPU
- **Results**: ROC-AUC ~0.97+ (with GPU)

```powershell
python backend/ml/train_on_combined_dataset.py `
  --data_dir backend/ml/datasets `
  --output_dir backend/ml/models/toxicity-v2 `
  --model distilbert-base-uncased `
  --epochs 3 --batch_size 32 --max_len 128
```

---

## Inference Server

The server auto-detects model type (sklearn or transformer):

```powershell
$env:TOXIC_MODEL_DIR = "backend/ml/models/toxicity-v2"
uvicorn backend.ml.inference_server:app --host 0.0.0.0 --port 8001
```

### POST /predict
```json
{ "text": "your message here", "threshold": 0 }
```
Response:
```json
{
  "ok": true,
  "result": {
    "is_abusive": true,
    "abuse_score": 0.987,
    "abuse_type": "Harassment",
    "severity": "high",
    "label_probs": { "clean": 0.013, "toxic": 0.987 },
    "category_hits": { "profanity": 1 },
    "threshold_used": 0.45,
    "model_type": "sklearn-tfidf-logreg"
  }
}
```

### GET /health
Returns model info and threshold.

---

## Model Output Files

| File | Description |
|---|---|
| `model.joblib` | Trained sklearn pipeline (~7 MB) |
| `model_card.json` | Metrics, threshold, dataset info |
| `eval.json` | Detailed per-source evaluation results |

---

## Requirements

```
pip install pandas scikit-learn joblib fastapi uvicorn
# For transformer training (optional, GPU):
pip install transformers datasets torch accelerate
```

---

## Detection Categories

8 abuse categories detected via regex (always active regardless of model):

| Category | Label |
|---|---|
| threat | Violent Threat |
| racial_slur | Racial Slur |
| hate_speech | Hate Speech |
| sexual_harassment | Sexual Harassment |
| misogyny | Misogyny / Sexism |
| homophobia | Homophobic Slur |
| ableism | Ableist Language |
| profanity | Profanity |
