from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split

try:
    from pymongo import MongoClient
except Exception:  # pragma: no cover - optional dependency
    MongoClient = None

from ml.evaluate_model import compute_binary_metrics
from ml.feature_engineering import (
    BertEmbeddingConfig,
    build_bert_top_classifier,
    build_random_forest_pipeline,
    extract_bert_embeddings,
)
from ml.preprocess import clean_text, load_and_prepare_dataset


@dataclass
class TrainingConfig:
    test_size: float = 0.2
    random_state: int = 42
    threshold: float = 0.5
    cv_folds: int = 5


class ModelRegistry:
    def __init__(self, model_root: str):
        self.model_root = Path(model_root)
        self.model_root.mkdir(parents=True, exist_ok=True)
        self.index_file = self.model_root / "model_index.json"
        self.latest_file = self.model_root / "latest.json"

    def create_version_dir(self) -> Path:
        stamp = datetime.now(timezone.utc).strftime("version_%Y%m%d_%H%M%S")
        version_dir = self.model_root / stamp
        version_dir.mkdir(parents=True, exist_ok=False)
        return version_dir

    def register(self, metadata: dict[str, Any]) -> None:
        items = []
        if self.index_file.exists():
            with open(self.index_file, "r", encoding="utf-8") as fh:
                items = json.load(fh)
        items.append(metadata)
        with open(self.index_file, "w", encoding="utf-8") as fh:
            json.dump(items, fh, indent=2)

        with open(self.latest_file, "w", encoding="utf-8") as fh:
            json.dump(metadata, fh, indent=2)

    def load_latest(self) -> dict[str, Any]:
        if not self.latest_file.exists():
            raise FileNotFoundError("No trained model found. Train a model first.")
        with open(self.latest_file, "r", encoding="utf-8") as fh:
            return json.load(fh)


class CyberbullyingTrainer:
    def __init__(self, project_root: str):
        self.project_root = Path(project_root)
        self.model_root = self.project_root / "models"
        self.registry = ModelRegistry(str(self.model_root))

    def train_from_file(self, dataset_path: str, config: TrainingConfig | None = None) -> dict[str, Any]:
        df = load_and_prepare_dataset(dataset_path)
        return self.train_from_dataframe(df, config=config)

    def train_from_dataframe(self, df: pd.DataFrame, config: TrainingConfig | None = None) -> dict[str, Any]:
        cfg = config or TrainingConfig()
        if len(df) < 30:
            raise ValueError("Dataset too small. Provide at least 30 rows for meaningful training.")

        X = df["text"].map(clean_text)
        y = df["label"].astype(int)

        X_train, X_test, y_train, y_test = train_test_split(
            X,
            y,
            test_size=cfg.test_size,
            random_state=cfg.random_state,
            stratify=y,
        )

        version_dir = self.registry.create_version_dir()

        rf_model, rf_metrics, rf_cv = self._train_random_forest(
            X_train, y_train, X_test, y_test, cfg
        )
        rf_path = version_dir / "random_forest.joblib"
        joblib.dump(rf_model, rf_path)

        bert_artifacts, bert_metrics, bert_cv = self._train_bert_features(
            X_train, y_train, X_test, y_test, cfg
        )
        bert_path = version_dir / "bert_classifier.joblib"
        joblib.dump(bert_artifacts, bert_path)

        best_model = "bert_features" if bert_metrics["f1"] >= rf_metrics["f1"] else "random_forest"

        metadata = {
            "version": version_dir.name,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "dataset_rows": int(len(df)),
            "label_distribution": {
                "non_bullying": int((y == 0).sum()),
                "bullying": int((y == 1).sum()),
            },
            "threshold": cfg.threshold,
            "best_model": best_model,
            "artifacts": {
                "random_forest": os.path.relpath(rf_path, self.project_root),
                "bert_features": os.path.relpath(bert_path, self.project_root),
            },
            "metrics": {
                "random_forest": rf_metrics,
                "bert_features": bert_metrics,
            },
            "cross_validation": {
                "random_forest": rf_cv,
                "bert_features": bert_cv,
            },
        }

        with open(version_dir / "metrics.json", "w", encoding="utf-8") as fh:
            json.dump(metadata, fh, indent=2)

        self.registry.register(metadata)
        return metadata

    def _train_random_forest(self, X_train, y_train, X_test, y_test, cfg: TrainingConfig):
        rf_pipeline = build_random_forest_pipeline(random_state=cfg.random_state)
        rf_pipeline.fit(X_train, y_train)

        rf_prob = rf_pipeline.predict_proba(X_test)[:, 1]
        rf_metrics = compute_binary_metrics(y_test, rf_prob, threshold=cfg.threshold)

        skf = StratifiedKFold(n_splits=cfg.cv_folds, shuffle=True, random_state=cfg.random_state)
        rf_cv_scores = {
            "accuracy": cross_val_score(rf_pipeline, X_train, y_train, cv=skf, scoring="accuracy").mean().item(),
            "precision": cross_val_score(rf_pipeline, X_train, y_train, cv=skf, scoring="precision").mean().item(),
            "recall": cross_val_score(rf_pipeline, X_train, y_train, cv=skf, scoring="recall").mean().item(),
            "f1": cross_val_score(rf_pipeline, X_train, y_train, cv=skf, scoring="f1").mean().item(),
            "roc_auc": cross_val_score(rf_pipeline, X_train, y_train, cv=skf, scoring="roc_auc").mean().item(),
        }

        return rf_pipeline, rf_metrics, rf_cv_scores

    def _train_bert_features(self, X_train, y_train, X_test, y_test, cfg: TrainingConfig):
        embed_cfg = BertEmbeddingConfig()
        X_train_emb = extract_bert_embeddings(X_train.tolist(), config=embed_cfg)
        X_test_emb = extract_bert_embeddings(X_test.tolist(), config=embed_cfg)

        bert_top = build_bert_top_classifier(random_state=cfg.random_state)
        bert_top.fit(X_train_emb, y_train)

        bert_prob = bert_top.predict_proba(X_test_emb)[:, 1]
        bert_metrics = compute_binary_metrics(y_test, bert_prob, threshold=cfg.threshold)

        skf = StratifiedKFold(n_splits=cfg.cv_folds, shuffle=True, random_state=cfg.random_state)
        cv_accuracy = []
        cv_precision = []
        cv_recall = []
        cv_f1 = []
        cv_roc = []
        for train_idx, valid_idx in skf.split(X_train_emb, y_train):
            clf = build_bert_top_classifier(random_state=cfg.random_state)
            clf.fit(X_train_emb[train_idx], np.asarray(y_train)[train_idx])
            probs = clf.predict_proba(X_train_emb[valid_idx])[:, 1]
            fold_metrics = compute_binary_metrics(np.asarray(y_train)[valid_idx], probs, threshold=cfg.threshold)
            cv_accuracy.append(fold_metrics["accuracy"])
            cv_precision.append(fold_metrics["precision"])
            cv_recall.append(fold_metrics["recall"])
            cv_f1.append(fold_metrics["f1"])
            cv_roc.append(fold_metrics["roc_auc"])

        bert_cv_scores = {
            "accuracy": float(np.mean(cv_accuracy)),
            "precision": float(np.mean(cv_precision)),
            "recall": float(np.mean(cv_recall)),
            "f1": float(np.mean(cv_f1)),
            "roc_auc": float(np.mean(cv_roc)),
        }

        artifacts = {
            "bert_model_name": embed_cfg.model_name,
            "max_length": embed_cfg.max_length,
            "batch_size": embed_cfg.batch_size,
            "classifier": bert_top,
        }
        return artifacts, bert_metrics, bert_cv_scores


class CyberbullyingPredictor:
    TOXIC_WORDS = {
        "stupid",
        "idiot",
        "useless",
        "hate",
        "loser",
        "trash",
        "kill",
        "die",
        "slut",
        "whore",
        "retard",
        "moron",
    }

    def __init__(self, project_root: str):
        self.project_root = Path(project_root)
        self.registry = ModelRegistry(str(self.project_root / "models"))
        self.model_meta = self.registry.load_latest()
        self.rf_model = joblib.load(self.project_root / self.model_meta["artifacts"]["random_forest"])
        self.bert_artifacts = joblib.load(self.project_root / self.model_meta["artifacts"]["bert_features"])
        self.log_file = self.project_root / "data" / "prediction_logs.jsonl"
        self.log_file.parent.mkdir(parents=True, exist_ok=True)
        self.mongo_collection = None
        mongo_uri = os.getenv("MONGO_URI")
        if mongo_uri and MongoClient is not None:
            try:
                db_name = os.getenv("MONGO_DB", "safe_chat_ai")
                coll_name = os.getenv("MONGO_COLLECTION", "prediction_logs")
                self.mongo_collection = MongoClient(mongo_uri)[db_name][coll_name]
            except Exception:
                self.mongo_collection = None

    def _toxicity_level(self, confidence: float) -> str:
        if confidence >= 0.85:
            return "High"
        if confidence >= 0.60:
            return "Medium"
        if confidence >= 0.45:
            return "Low"
        return "Safe"

    def _highlight_toxic_words(self, text: str) -> str:
        words = text.split()
        out = []
        for token in words:
            plain = "".join(ch for ch in token.lower() if ch.isalpha())
            if plain in self.TOXIC_WORDS:
                out.append(f"<span style='background-color:#ffe08a;padding:2px 4px;border-radius:4px'>{token}</span>")
            else:
                out.append(token)
        return " ".join(out)

    def predict(self, text: str, model_name: str | None = None) -> dict[str, Any]:
        cleaned = clean_text(text)
        selected = model_name or self.model_meta.get("best_model", "random_forest")

        rf_prob = float(self.rf_model.predict_proba([cleaned])[:, 1][0])

        bert_emb = extract_bert_embeddings([cleaned], BertEmbeddingConfig(model_name=self.bert_artifacts["bert_model_name"]))
        bert_prob = float(self.bert_artifacts["classifier"].predict_proba(bert_emb)[:, 1][0])

        if selected == "random_forest":
            prob = rf_prob
        elif selected == "bert_features":
            prob = bert_prob
        else:
            prob = (rf_prob + bert_prob) / 2

        label = "Cyberbullying" if prob >= self.model_meta.get("threshold", 0.5) else "Non-Bullying"
        confidence = prob if label == "Cyberbullying" else 1 - prob

        result = {
            "prediction": label,
            "toxicity_level": self._toxicity_level(prob),
            "confidence": round(confidence * 100, 2),
            "confidence_raw": round(prob, 6),
            "selected_model": selected,
            "rf_probability": round(rf_prob, 6),
            "bert_probability": round(bert_prob, 6),
            "highlighted_text": self._highlight_toxic_words(text),
            "model_version": self.model_meta["version"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        self._log_prediction(text, result)
        return result

    def _log_prediction(self, text: str, result: dict[str, Any]) -> None:
        row = {
            "timestamp": result["timestamp"],
            "text": text,
            "prediction": result["prediction"],
            "toxicity_level": result["toxicity_level"],
            "confidence_raw": result["confidence_raw"],
            "selected_model": result["selected_model"],
            "model_version": result["model_version"],
        }
        with open(self.log_file, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(row, ensure_ascii=True) + "\n")

        if self.mongo_collection is not None:
            try:
                self.mongo_collection.insert_one(row)
            except Exception:
                pass

    def predict_batch(self, texts: list[str], model_name: str | None = None) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for idx, text in enumerate(texts, start=1):
            item = self.predict(text, model_name=model_name)
            item["message_id"] = idx
            item["text"] = text
            results.append(item)
        return results


def load_prediction_logs(path: str) -> pd.DataFrame:
    p = Path(path)
    if not p.exists():
        return pd.DataFrame(columns=["timestamp", "prediction", "confidence_raw", "toxicity_level"])
    rows = []
    with open(p, "r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return pd.DataFrame(rows)
