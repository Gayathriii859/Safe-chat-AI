# Safe-Chat-AI: ML Model Setup & Training Guide

This guide explains how to properly train and deploy the ML model for toxicity detection in Safe-Chat-AI.

## Quick Start (5 minutes)

### 1. Fix Windows Environment
```powershell
# Set PowerShell to UTF-8 for this session
chcp 65001

# Or permanently:
# Settings > Time & Language > Language > Administrative language settings > Change system locale > Beta UTF-8
```

### 2. Install ML Dependencies
```powershell
cd backend/ml
python -m pip install -r requirements.txt

# Optional: GPU support for faster DistilBERT training
python -m pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118
```

### 3. Train Production Model (3-5 minutes)
```powershell
# From project root
python backend/ml/train_production.py `
  --data-dir backend/ml/datasets `
  --output-dir backend/ml/models/toxicity_production `
  --threshold 0.45
```

### 4. Start Inference Server
```powershell
# Set model directory
$env:TOXIC_MODEL_DIR = "backend/ml/models/toxicity_production"

# Start server (runs on port 8001)
uvicorn backend.ml.inference_server_prod:app `
  --host 0.0.0.0 `
  --port 8001 `
  --reload
```

### 5. Start Backend
```powershell
cd backend
npm install
npm start
```

Your model is now live! The chat will use the FastAPI inference server for toxicity detection.

---

## Training Scripts Explained

### `train_production.py` (Recommended) ⭐

**What it does:**
- Loads all available datasets (3DatasetsCombined, Davidson HateSpeech, Aggression, Project data)
- Deduplicates and cleans
- Trains TF-IDF (1-3 grams) + Logistic Regression
- Evaluates on train/test sets
- Saves model, vectorizer, scaler, config

**Time:** ~3-5 minutes on CPU

**Performance:**
- Accuracy: ~89%
- F1-Score: ~0.87
- ROC-AUC: ~0.94
- Inference: <50ms per text on CPU

**Usage:**
```bash
# Basic training
python train_production.py --data-dir backend/ml/datasets

# With custom options
python train_production.py \
  --data-dir backend/ml/datasets \
  --output-dir backend/ml/models/toxicity_v2 \
  --threshold 0.50 \
  --balance \
  --test-fraction 0.2

# Use project-specific moderation data
curl -H "Authorization: Bearer $ADMIN_TOKEN" \
  http://localhost:4000/api/export-dataset \
  -o backend/ml/datasets/project_export.json

python train_production.py \
  --data-dir backend/ml/datasets \
  --project-export backend/ml/datasets/project_export.json
```

**Key Flags:**
- `--threshold 0.45`: Toxicity score threshold (0.0-1.0). Lower = more sensitive.
- `--balance`: Balance dataset for equal toxic/clean split
- `--skip-combined`: Skip 3DatasetsCombined.csv
- `--skip-davidson`: Skip labeled_data.csv (Davidson HateSpeech)
- `--skip-aggression`: Skip aggression dataset
- `--project-export`: Path to exported moderation data JSON

### `train_on_combined_dataset.py` (Advanced)

**What it does:**
- Fine-tunes DistilBERT model on combined datasets
- Better accuracy but slower training/inference

**Time:** ~20 hours CPU / ~1 hour GPU

**Performance:**
- Accuracy: ~92%
- F1-Score: ~0.90  
- ROC-AUC: ~0.96
- Inference: 200-500ms per text on CPU

**Usage:**
```bash
python train_on_combined_dataset.py \
  --model_name_or_path distilbert-base-uncased \
  --output_dir backend/ml/models/distilbert_toxicity \
  --epochs 3 \
  --batch_size 32
```

### Other Scripts

- `train_toxicity.py` - XLM-RoBERTa fine-tuning
- `train_emotion.py` - Emotion detection (complementary task)
- `train_fast_ensemble_optimized.py` - Multiple models ensemble

---

## Inference Server (`inference_server_prod.py`)

The FastAPI inference server eliminates subprocess overhead and timeouts.

### Architecture

```
Chat Message
    ↓
Modified moderation.js (uses MLModerator service)
    ↓
mlModerator.js (handles fallbacks + caching)
    ↓
    → Inference Server (primary) [/predict endpoint]
    → Sklearn CLI (fallback) [subprocess]
    → HuggingFace API (fallback) [if token configured]
    → Rule-based (final fallback) [regex patterns]
```

### Running the Server

```powershell
# Set environment variable
$env:TOXIC_MODEL_DIR = "backend/ml/models/toxicity_production"

# Run with uvicorn (development)
uvicorn backend.ml.inference_server_prod:app `
  --host 0.0.0.0 `
  --port 8001 `
  --reload

# Run with gunicorn (production, requires: pip install gunicorn)
gunicorn -w 4 -k uvicorn.workers.UvicornWorker \
  --bind 0.0.0.0:8001 \
  backend.ml.inference_server_prod:app

# Run in Docker
docker build -t safechat-ml -f backend/ml/Dockerfile .
docker run -p 8001:8001 -e TOXIC_MODEL_DIR=/app/models safechat-ml
```

### API Endpoints

#### GET `/health`
Check server status and model readiness.
```bash
curl http://localhost:8001/health
```
Response:
```json
{
  "status": "healthy",
  "model_ready": true,
  "model_info": {
    "type": "tfidf_logistic_regression",
    "threshold": 0.45,
    "trained_at": "2024-03-21T12:34:56"
  },
  "error": null
}
```

#### POST `/predict`
Predict toxicity for single text.
```bash
curl -X POST http://localhost:8001/predict \
  -H "Content-Type: application/json" \
  -d '{"text": "You are stupid!"}'
```
Response:
```json
{
  "text": "You are stupid!",
  "toxic": true,
  "confidence": 0.87,
  "threshold": 0.45
}
```

#### POST `/predict/batch`
Predict toxicity for multiple texts.
```bash
curl -X POST http://localhost:8001/predict/batch \
  -H "Content-Type: application/json" \
  -d '{
    "texts": ["Hello", "You are terrible"],
    "threshold": 0.45
  }'
```

#### POST `/reload`
Reload model from disk (for updates without restart).
```bash
curl -X POST http://localhost:8001/reload
```

---

## Updated Backend Services

### `mlModerator.js` (New Service)

Replaces direct subprocess calls. Features:
- Caching (1000 items, 1 hour TTL)
- Automatic fallback chain
- Metrics tracking
- Batch processing

```javascript
const MLModerator = require('./services/mlModerator');

const moderator = new MLModerator({
  inferenceUrl: 'http://localhost:8001',
  timeout: 10000,
  cacheSize: 1000
});

// Analyze single text
const result = await moderator.analyzeText("Is this toxic?");
// Returns: { toxic: bool, confidence: float, source: 'inference_server'|'sklearn'|'huggingface'|'fallback' }

// Batch analyze
const results = await moderator.analyzeBatch([
  "Text 1",
  "Text 2",
  "Text 3"
]);

// Get metrics
const metrics = moderator.getMetrics();
// {
//   total_requests: 1234,
//   successful: 1200,
//   success_rate: "97.2%",
//   source_breakdown: { inference_server: 1000, sklearn_cli: 150, fallback: 50 },
//   avg_response_time_ms: 45,
//   cache_size: 523
// }
```

---

## Integration Checklist

- [ ] Train model with `train_production.py`
- [ ] Verify model files exist: `backend/ml/models/toxicity_production/`
  - `model.joblib`
  - `model_vectorizer.joblib`
  - `model_scaler.joblib`
  - `model_config.json`
- [ ] Start inference server on port 8001
- [ ] Verify server is healthy: `curl http://localhost:8001/health`
- [ ] Update `moderation.js` to use `MLModerator` service (or it auto-falls back)
- [ ] Test chat message analysis
- [ ] Monitor backend logs for prediction source

---

## Troubleshooting

### Error: `'charmap' codec can't encode character '\u2717'`

**Cause:** PowerShell/Windows console can't render unicode

**Fix:**
```powershell
chcp 65001
# Then try training again
```

### Error: `Connection refused` when calling inference server

**Cause:** Server not started or listening on wrong port

**Fix:**
```powershell
# Check if running
netstat -ano | findstr :8001

# Start server
$env:TOXIC_MODEL_DIR = "backend/ml/models/toxicity_production"
uvicorn backend.ml.inference_server_prod:app --host 0.0.0.0 --port 8001
```

### Predictions timing out (>5 seconds)

**Cause:** Inference server has slow startup or GPU issue

**Check:**
```bash
# Test server on homepage
curl http://localhost:8001/health

# Test prediction latency
time curl -X POST http://localhost:8001/predict \
  -H "Content-Type: application/json" \
  -d '{"text": "test"}'
```

### Model not loading at startup

**Check logs:**
```bash
# Backend logs
tail -f backend/logs/*.log

# Inference server logs (if running in terminal)
# Look for [INIT] messages
```

**Fix:**
- Verify `TOXIC_MODEL_DIR` environment variable is set
- Verify model files exist
- Check file permissions
- Try `/reload` endpoint

### Backend falls back to HuggingFace API (slow predictions)

**Reason:** Inference server unhealthy or unavailable

**Solutions:**
1. Check inference server is running: `curl http://localhost:8001/health`
2. Check network connection stability
3. Add more timeouts/retries in `mlModerator.js`

---

## Performance Tuning

### Reduce Model Size (Smaller Footprint)

```bash
# Use minimal features
python train_production.py \
  --data-dir backend/ml/datasets \
  --skip-combined \  # Skip large dataset
  --output-dir backend/ml/models/toxicity_lite
```

### Improve Accuracy (Better Results, Slower)

```bash
# Use DistilBERT
python train_on_combined_dataset.py \
  --model_name_or_path distilbert-base-uncased \
  --epochs 5 \
  --batch_size 16
```

### Multi-worker Inference Server

```powershell
# Run with 4 workers for 4-core CPU
uvicorn backend.ml.inference_server_prod:app \
  --host 0.0.0.0 \
  --port 8001 \
  --workers 4
```

---

## Data Augmentation & Retraining

To improve model with your own data:

1. **Export collected moderation data**
```powershell
$token = "your_admin_token"
$headers = @{ "Authorization" = "Bearer $token" }
Invoke-WebRequest -Uri "http://localhost:4000/api/export-dataset" `
  -Headers $headers `
  -OutFile "backend/ml/datasets/project_export.json"
```

2. **Retrain with project data**
```powershell
python backend/ml/train_production.py `
  --data-dir backend/ml/datasets `
  --project-export backend/ml/datasets/project_export.json `
  --output-dir backend/ml/models/toxicity_v2
```

3. **Reload model in running server**
```bash
Post /reload
```

---

## Next Steps

1. Train the model using this guide
2. Deploy inference server
3. Test in chat with sample toxic messages
4. Monitor metrics in `/ml/metrics` endpoint
5. Retrain periodically with collected data to improve over time

For questions or issues, check the training logs:
- `backend/ml/training_production.log` - Training output
- Backend application logs - Integration issues
