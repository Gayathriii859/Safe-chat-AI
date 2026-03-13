from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel

from analytics.dashboard import (
    build_chat_analytics,
    build_dataset_analytics,
    build_model_analytics,
    load_latest_metadata,
)
from ml.file_ingestion import extract_messages_from_file
from ml.train_model import CyberbullyingPredictor, CyberbullyingTrainer

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATASET = PROJECT_ROOT / "data" / "training_dataset.csv"


class PredictRequest(BaseModel):
    text: str
    model_name: str | None = None


class BatchPredictRequest(BaseModel):
    texts: list[str]
    model_name: str | None = None


app = FastAPI(title="Cyberbullying Detection API", version="1.0.0")
trainer = CyberbullyingTrainer(str(PROJECT_ROOT))
_predictor: CyberbullyingPredictor | None = None


def predictor() -> CyberbullyingPredictor:
    global _predictor
    if _predictor is None:
        _predictor = CyberbullyingPredictor(str(PROJECT_ROOT))
    return _predictor


@app.get("/health")
def health() -> dict[str, Any]:
    status = "ready"
    try:
        meta = load_latest_metadata(str(PROJECT_ROOT))
    except Exception:
        status = "no_model"
        meta = {}
    return {"status": status, "latest_model": meta.get("version")}


@app.post("/predict")
def predict(payload: PredictRequest) -> dict[str, Any]:
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Text is required")
    try:
        result = predictor().predict(payload.text, model_name=payload.model_name)
        return {"ok": True, "result": result}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/batch-predict")
def batch_predict(payload: BatchPredictRequest) -> dict[str, Any]:
    texts = [str(t).strip() for t in (payload.texts or []) if str(t).strip()]
    if not texts:
        raise HTTPException(status_code=400, detail="texts cannot be empty")

    results = predictor().predict_batch(texts, model_name=payload.model_name)
    bullying_count = sum(1 for r in results if r["prediction"] == "Cyberbullying")
    return {
        "ok": True,
        "summary": {
            "total_messages": len(results),
            "bullying_messages": bullying_count,
            "non_bullying_messages": len(results) - bullying_count,
            "bullying_percentage": round((bullying_count / max(len(results), 1)) * 100, 2),
        },
        "results": results,
    }


@app.post("/analyze-file")
def analyze_file(file: UploadFile = File(...), model_name: str | None = None) -> dict[str, Any]:
    suffix = os.path.splitext(file.filename or "")[1].lower()
    if suffix not in {".txt", ".eml", ".pdf", ".docx", ".csv", ".xlsx", ".xls"}:
        raise HTTPException(status_code=400, detail="Supported file types: .txt, .eml, .pdf, .docx, .csv, .xlsx, .xls")

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(file.file.read())
        tmp_path = tmp.name

    try:
        messages = extract_messages_from_file(tmp_path)
        results = predictor().predict_batch(messages, model_name=model_name)
        bullying_count = sum(1 for r in results if r["prediction"] == "Cyberbullying")
        return {
            "ok": True,
            "summary": {
                "total_messages": len(results),
                "bullying_messages": bullying_count,
                "non_bullying_messages": len(results) - bullying_count,
                "bullying_percentage": round((bullying_count / max(len(results), 1)) * 100, 2),
            },
            "results": results,
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"File analysis failed: {exc}") from exc
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


@app.post("/train-upload")
def train_upload(file: UploadFile = File(...)) -> dict[str, Any]:
    suffix = os.path.splitext(file.filename or "")[1].lower()
    if suffix not in {".csv", ".xlsx", ".xls", ".json", ".jsonl"}:
        raise HTTPException(status_code=400, detail="Supported file types: CSV, Excel, JSON")

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(file.file.read())
        tmp_path = tmp.name

    try:
        metadata = trainer.train_from_file(tmp_path)
        global _predictor
        _predictor = CyberbullyingPredictor(str(PROJECT_ROOT))
        return {"ok": True, "metadata": metadata}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Training failed: {exc}") from exc
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


@app.post("/train-default")
def train_default() -> dict[str, Any]:
    if not DEFAULT_DATASET.exists():
        raise HTTPException(status_code=404, detail="Default dataset missing")
    metadata = trainer.train_from_file(str(DEFAULT_DATASET))
    global _predictor
    _predictor = CyberbullyingPredictor(str(PROJECT_ROOT))
    return {"ok": True, "metadata": metadata}


@app.get("/metrics/latest")
def metrics_latest() -> dict[str, Any]:
    try:
        meta = load_latest_metadata(str(PROJECT_ROOT))
    except Exception as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"ok": True, "metadata": meta}


@app.get("/analytics")
def analytics() -> dict[str, Any]:
    try:
        meta = load_latest_metadata(str(PROJECT_ROOT))
    except Exception as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    dataset_stats = build_dataset_analytics(str(DEFAULT_DATASET))
    model_stats = build_model_analytics(meta)
    chat_stats = build_chat_analytics(str(PROJECT_ROOT))
    return {
        "ok": True,
        "dataset": {
            "total_messages": dataset_stats["total_messages"],
            "bullying_messages": dataset_stats["bullying_messages"],
            "non_bullying_messages": dataset_stats["non_bullying_messages"],
        },
        "model": {
            "best_model": model_stats["best_model"],
            "best_metrics": model_stats["best_metrics"],
        },
        "chat": {
            "live_predictions_count": chat_stats["live_predictions_count"],
            "live_bullying_count": chat_stats["live_bullying_count"],
        },
    }
