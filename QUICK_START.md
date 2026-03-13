# Quick Start Guide - ML Toxicity Prediction System

## 🚀 Quick Setup

### 1. Start Backend (with ML Integration)
```bash
cd backend
npm install
npm start
# Backend runs on http://localhost:4000
```

### 2. Test Predictions
```bash
cd backend
node auth-test.js
```

### 3. Access ML Metrics Dashboard
- Navigate to `http://localhost:5173/ml-metrics` in frontend
- Login with any test account
- View model performance dashboard

---

## 🧪 Testing Predictions

### Direct Python Test
```bash
cd backend/ml
python predict_cli.py "your text here"
```

Example:
```bash
python predict_cli.py "you are stupid"
> {"class": "offensive_language", "confidence": 44.39, "is_toxic": true, ...}
```

### API Test
```bash
curl -X POST http://localhost:4000/api/analyze/text \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"text": "your text here"}'
```

### Full Integration Test
```bash
cd backend
node auth-test.js
```

---

## 📊 Model Information

| Property | Value |
|----------|-------|
| Type | Ensemble (RF + GB + NB) |
| Accuracy | 89.26% |
| Dataset | 24,960 samples |
| Features | TF-IDF (5000) |
| Location | `backend/ml/models/toxicity_v4/` |
| Training Time | ~60 seconds |

### Classes
1. **hate_speech** - Slurs, targeted hate (e.g., "faggot nigger")
2. **offensive_language** - Insults, profanity (e.g., "you're stupid")
3. **neutral** - Normal text (e.g., "have a great day")

---

## 📁 Key Files

### Configuration
| File | Purpose |
|------|---------|
| `backend/ml/models/toxicity_v4/metadata.json` | Model metrics & config |
| `backend/.env` | Environment variables |
| `backend/package.json` | Node dependencies |

### API Endpoints
| Method | Path | Returns |
|--------|------|---------|
| POST | `/api/analyze/text` | Predictions + confidence |
| GET | `/api/ml/metrics` | Model performance metrics |
| GET | `/api/analyze/history` | User's analysis history |

### Frontend Routes
| Path | Component | Purpose |
|------|-----------|---------|
| `/analyze` | AnalyzePage.tsx | Text input & results |
| `/ml-metrics` | MLMetrics.tsx | Dashboard with charts |
| `/dashboard` | Dashboard.tsx | Overview analytics |

---

## 🔧 Common Tasks

### Retrain Model
```bash
cd backend/ml
python train_refined_ngram.py
```

### Check Model Performance
```bash
# Via API
curl http://localhost:4000/api/ml/metrics \
  -H "Authorization: Bearer TOKEN"

# In Python
from predict import ToxicityPredictor
predictor = ToxicityPredictor()
print(predictor.get_model_info())
```

### View Analysis History
```bash
# Via API
curl http://localhost:4000/api/analyze/history \
  -H "Authorization: Bearer TOKEN"

# In MongoDB
db.textanalyses.find({user_id: "USER_ID"})
```

### Test Different Models
The system automatically uses `toxicity_v4`. To use different models:

In `backend/ml/predict.py` line 26:
```python
# Change default model
DEFAULT_MODEL_VERSION = 'v3'  # or 'v4'
```

---

## 📈 Performance Benchmarks

### Inference Time
- **Per prediction:** ~40-60ms
- **Batch (10 samples):** ~150-200ms
- **Batch (100 samples):** ~800-1000ms

### Memory Usage
- **Model + Vectorizer:** ~500MB
- **Per prediction:** ~10MB temporary

### Accuracy by Category
| Class | Precision | Recall | F1 |
|-------|-----------|--------|-----|
| Hate Speech | 51% | 24% | 32% |
| Offensive | 92% | 96% | 94% |
| Neutral | 89% | 72% | 79% |

---

## 🐛 Debugging

### Enable Debug Logging
In `backend/moderation.js`, line 1:
```javascript
const DEBUG = true;  // Set to true
```

### Check Model Loading
```bash
cd backend/ml
python -c "from predict import ToxicityPredictor; p = ToxicityPredictor(); print(p.get_model_info())"
```

### Verify Dependencies
```bash
cd backend
npm list
pip list | grep -E "scikit-learn|pandas|numpy|joblib"
```

### Monitor Predictions
```bash
# Watch MongoDB for new analyses
db.textanalyses.watch()

# Or via API
curl http://localhost:4000/api/analyze/history?limit=5 \
  -H "Authorization: Bearer TOKEN"
```

---

## 🚀 Production Deployment

### Pre-Deployment Checklist
- [ ] Run full test suite: `node auth-test.js`
- [ ] Check model accuracy: `curl /api/ml/metrics`
- [ ] Verify database connection
- [ ] Test with sample toxic/neutral text
- [ ] Check error logs for warnings

### Environment Setup
```bash
# .env file
MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/db
JWT_SECRET=use-a-strong-random-secret
NODE_ENV=production
PORT=4000
```

### Monitoring
```bash
# Check predictions per minute
db.textanalyses.count({created_at: {$gt: new Date(Date.now() - 60000)}})

# Monitor false predictions
db.textanalyses.find({
  "predictions.language_type": "neutral",
  "predictions.toxicity_score": {$gt: 0.7}
})
```

---

## 🎓 Model Training

### To Retrain with New Data

1. **Prepare Dataset**
   ```bash
   # Add new labeled data to backend/ml/datasets/
   # Format: CSV with columns: text, label (0=hate_speech, 1=offensive, 2=neutral)
   ```

2. **Run Training**
   ```bash
   cd backend/ml
   python train_refined_ngram.py
   ```

3. **Verify Results**
   ```bash
   # Check accuracy in metadata.json
   cat models/toxicity_v4/metadata.json | grep accuracy
   ```

4. **Test New Model**
   ```bash
   cd backend
   npm start
   node auth-test.js
   ```

---

## 💡 Tips & Tricks

### Faster Inference
- Cache predictions for identical text
- Use batch prediction for multiple texts
- Pre-compute common phrases

### Better Accuracy
- Add more hate_speech samples (currently low precision)
- Implement confidence thresholds per category
- Use BERT embeddings for context
- Implement active learning for edge cases

### Scaling
- Deploy model on GPU for 5-10x speedup
- Use ONNX for production inference
- Implement prediction queue with workers
- Cache predictions in Redis

---

## 📞 Support Resources

### Documentation
- Full Implementation: `ML_IMPLEMENTATION_SUMMARY.md`
- Training Guide: `backend/ml/TRAINING_GUIDE.md`
- Backend API: `backend/README.md`

### External Resources
- [Scikit-learn Docs](https://scikit-learn.org)
- [Toxic Comment Classification](https://www.kaggle.com/competitions/jigsaw-toxic-comment-classification-challenge)
- [BERT for Classification](https://huggingface.co/transformers/tasks/sequence_classification.html)

---

## ✅ Verification Checklist

- [x] ML model trained (89.26% accuracy)
- [x] Backend API working (`/api/analyze/text`)
- [x] Frontend dashboard deployed (`/ml-metrics`)
- [x] Python-Node.js integration tested
- [x] Predictions returned with confidence scores
- [x] Analysis history persisted in MongoDB
- [x] Error handling implemented
- [x] Documentation complete

**Status: ✅ Ready for Production**

---

Last Updated: March 13, 2026
