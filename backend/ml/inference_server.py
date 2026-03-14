"""
inference_server.py  –  SafeChat-AI toxicity server
====================================================
Supports two model backends auto-detected at startup:
  1. sklearn  – model.joblib  (output of train_fast.py)
  2. transformer – pytorch_model.bin  (output of train_on_combined_dataset.py)

Run:
  uvicorn inference_server:app --host 0.0.0.0 --port 8001

Env vars:
  TOXIC_MODEL_DIR   path to model directory  (default ./models/toxicity-v2)
"""

import json
import os
import re
import sys
from typing import Any, Dict, List, Optional

import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

# ── Category patterns ────────────────────────────────────────────────────────

_CATEGORY_PATTERNS: Dict[str, List[str]] = {
    "racial_slur": [
        r"\bn[i1][g9][g9][a@e3][rs]?\b", r"\bwetback\b", r"\bspic\b",
        r"\bchink\b", r"\bgook\b", r"\btowelhead\b", r"\bsand.?nigger\b",
        r"\bnegro\b", r"\bcracker\b", r"\bcoon\b", r"\bjigaboo\b",
    ],
    "hate_speech": [
        r"\bnazi\b", r"\bsubhuman\b", r"\bsavage\b", r"\bvermin\b",
        r"\bscum\b", r"\bdeport\b", r"\bkaffir\b", r"\bjihadist\b",
        r"\bterrorist\b", r"\bfilth\b",
    ],
    "sexual_harassment": [
        r"\brape\b", r"\brapist\b", r"\bsexual.?assault\b", r"\bgrope\b",
        r"\bpedo\b", r"\bpedophile\b", r"\bpredator\b", r"\bperv\b",
        r"\bsend.?nudes\b",
    ],
    "misogyny": [
        r"\bwhore\b", r"\bslut\b", r"\bskank\b", r"\bthot\b",
        r"\bslag\b", r"\btart\b",
    ],
    "homophobia": [
        r"\bfaggot\b", r"\bfag\b", r"\bdyke\b", r"\btranny\b",
    ],
    "threat": [
        r"\bkill\s+you\b", r"\bkill\s+yourself\b", r"\bkys\b",
        r"\blynch\b", r"\bshoot\s+you\b", r"\bdie\s+bitch\b",
        r"\bi\s+hope\s+you\s+die\b", r"\bdeserve\s+to\s+die\b",
        r"\bcut\s+you\b", r"\bbeat\s+you\b",
    ],
    "ableism": [
        r"\bretard\b", r"\bretarded\b", r"\bspaz\b", r"\bspastic\b",
    ],
    "profanity": [
        r"\bf+u+c+k+\b", r"\bsh[i1]t+\b", r"\bb[i1]tch\b",
        r"\bass+h[o0]le\b", r"\bc[u0]nt\b", r"\bd[i1]ck\b", r"\bprick\b",
    ],
}

_COMPILED = {
    cat: [re.compile(p, re.IGNORECASE) for p in pats]
    for cat, pats in _CATEGORY_PATTERNS.items()
}

_ABUSE_LABELS = {
    "threat":            "Violent Threat",
    "racial_slur":       "Racial Slur",
    "hate_speech":       "Hate Speech",
    "sexual_harassment": "Sexual Harassment",
    "misogyny":          "Misogyny / Sexism",
    "homophobia":        "Homophobic Slur",
    "ableism":           "Ableist Language",
    "profanity":         "Profanity",
}

_URL_RE    = re.compile(r"https?://\S+|www\.\S+")
_USER_RE   = re.compile(r"@\w+")
_HTML_RE   = re.compile(r"<[^>]+>")
_REPEAT_RE = re.compile(r"(.)\1{3,}")

def _clean(text: str) -> str:
    text = str(text)
    text = _HTML_RE.sub(" ", text)
    text = _URL_RE.sub(" ", text)
    text = _USER_RE.sub(" @user ", text)
    text = _REPEAT_RE.sub(r"\1\1", text)
    text = re.sub(r"[^\w\s!?.,']", " ", text)
    return re.sub(r"\s+", " ", text).strip().lower()


def detect_categories(text: str) -> Dict[str, int]:
    hits: Dict[str, int] = {}
    for cat, pats in _COMPILED.items():
        count = sum(1 for p in pats if p.search(text))
        if count:
            hits[cat] = count
    return hits


def score_to_abuse_type(hits: Dict[str, int], toxic_prob: float) -> Optional[str]:
    if not hits and toxic_prob < 0.50:
        return None
    if hits:
        priority = ["threat", "racial_slur", "hate_speech", "sexual_harassment",
                    "misogyny", "homophobia", "ableism", "profanity"]
        for cat in priority:
            if cat in hits:
                return _ABUSE_LABELS[cat]
    if toxic_prob > 0.87:
        return "Severe Harassment"
    if toxic_prob > 0.70:
        return "Harassment"
    if toxic_prob > 0.55:
        return "Hostile Language"
    return "Potentially Toxic"


def prob_to_severity(p: float) -> str:
    if p > 0.75:
        return "high"
    if p > 0.55:
        return "medium"
    if p > 0.35:
        return "low"
    return "safe"


# ── Model loading ────────────────────────────────────────────────────────────

MODEL_DIR = os.environ.get("TOXIC_MODEL_DIR", "./models/toxicity_production/toxicity_v3_production")
if not os.path.isdir(MODEL_DIR):
    MODEL_DIR = "./models/toxicity-v2"
if not os.path.isdir(MODEL_DIR):
    MODEL_DIR = "./models/xlm-toxic"

_card_path = os.path.join(MODEL_DIR, "model_card.json")
THRESHOLD  = 0.45
LABELS     = {0: "clean", 1: "toxic"}
MODEL_TYPE = "unknown"

if os.path.isfile(_card_path):
    try:
        with open(_card_path) as f:
            _card = json.load(f)
        THRESHOLD = float(_card.get("threshold", THRESHOLD))
        if "labels" in _card:
            LABELS = {int(k): v for k, v in _card["labels"].items()}
        MODEL_TYPE = _card.get("model_type", "unknown")
    except Exception as e:
        print(f"[warn] Could not read model_card.json: {e}")

# -- sklearn backend
_sklearn_pipe = None
_joblib_path  = os.path.join(MODEL_DIR, "model.joblib")
if os.path.isfile(_joblib_path):
    import joblib as _joblib
    print(f"[info] Loading sklearn model from {_joblib_path}")
    _sklearn_pipe = _joblib.load(_joblib_path)
    MODEL_TYPE    = "sklearn"
    print(f"[info] sklearn model loaded  threshold={THRESHOLD}")

# -- transformer backend (fallback if no sklearn model)
_hf_model     = None
_hf_tokenizer = None
if _sklearn_pipe is None:
    try:
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        print(f"[info] Loading transformer from {MODEL_DIR}")
        _hf_tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR)
        _hf_model     = AutoModelForSequenceClassification.from_pretrained(MODEL_DIR)
        _hf_model.eval()
        MODEL_TYPE = "transformer"
        if hasattr(_hf_model.config, "id2label") and _hf_model.config.id2label:
            LABELS = {int(k): v for k, v in _hf_model.config.id2label.items()}
        print(f"[info] Transformer loaded  labels={LABELS}")
    except Exception as e:
        print(f"[error] Could not load any model from {MODEL_DIR}: {e}")
        sys.exit(1)


# ── Inference ────────────────────────────────────────────────────────────────

def _predict_sklearn(text: str, threshold: float):
    cleaned    = _clean(text)
    probs      = _sklearn_pipe.predict_proba([cleaned])[0]
    toxic_prob = float(probs[1])
    is_abusive = toxic_prob >= threshold
    label_probs = {LABELS.get(i, f"label_{i}"): float(probs[i]) for i in range(len(probs))}
    return toxic_prob, is_abusive, label_probs


def _predict_transformer(text: str, threshold: float):
    import torch
    inputs = _hf_tokenizer(
        text, truncation=True, padding=True, max_length=256, return_tensors="pt"
    )
    with torch.no_grad():
        logits = _hf_model(**inputs).logits.squeeze(0).cpu()
    is_binary = (
        len(LABELS) == 2
        and getattr(_hf_model.config, "problem_type", "") != "multi_label_classification"
    )
    if is_binary:
        probs      = torch.softmax(logits, dim=-1).numpy()
        toxic_prob = float(probs[1])
    else:
        probs      = torch.sigmoid(logits).numpy()
        toxic_prob = float(np.max(probs))
    is_abusive  = toxic_prob >= threshold
    label_probs = {LABELS.get(i, f"label_{i}"): float(probs[i]) for i in range(len(probs))}
    return float(toxic_prob), bool(is_abusive), label_probs


def run_predict(text: str, threshold: float = THRESHOLD) -> Dict[str, Any]:
    if not text or not text.strip():
        raise ValueError("text is empty")

    if _sklearn_pipe is not None:
        toxic_prob, is_abusive, label_probs = _predict_sklearn(text, threshold)
    else:
        toxic_prob, is_abusive, label_probs = _predict_transformer(text, threshold)

    category_hits = detect_categories(text)

    # Rule boost: pattern hits always flag as abusive
    if category_hits and not is_abusive:
        rule_score = min(1.0, sum(category_hits.values()) * 0.25)
        toxic_prob = max(toxic_prob, rule_score)
        is_abusive = toxic_prob >= threshold

    abuse_type = score_to_abuse_type(category_hits, toxic_prob) if is_abusive else None
    severity   = prob_to_severity(toxic_prob)

    # Censor toxic words if flagged
    censored_text = text
    if is_abusive:
        for cat, pats in _COMPILED.items():
            for p in pats:
                censored_text = p.sub(lambda m: "*" * len(m.group(0)), censored_text)

    return {
        "is_abusive":    bool(is_abusive),
        "abuse_score":   round(toxic_prob, 4),
        "abuse_type":    abuse_type,
        "severity":      severity,
        "label_probs":   label_probs,
        "category_hits": category_hits,
        "threshold_used": threshold,
        "model_type":    MODEL_TYPE,
        "censored_text": censored_text,
    }


# ── FastAPI ──────────────────────────────────────────────────────────────────

app = FastAPI(title="SafeChat-AI Toxicity Server")


class PredictRequest(BaseModel):
    text:      str
    threshold: float = 0.0   # 0 means use model default


@app.post("/predict")
def api_predict(req: PredictRequest):
    thr = req.threshold if req.threshold > 0 else THRESHOLD
    try:
        result = run_predict(req.text, thr)
        return {"ok": True, "result": result}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/health")
def health():
    return {
        "ok":         True,
        "model_dir":  MODEL_DIR,
        "model_type": MODEL_TYPE,
        "labels":     LABELS,
        "threshold":  THRESHOLD,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)

