from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd

from analytics.charts import (
    bullying_trend_figure,
    common_toxic_words_figure,
    confusion_matrix_figure,
    label_distribution_figure,
    model_comparison_figure,
    roc_curve_figure,
    top_words_figure,
    toxic_word_heatmap_figure,
)
from ml.preprocess import load_and_prepare_dataset
from ml.train_model import ModelRegistry, load_prediction_logs


def load_latest_metadata(project_root: str) -> dict[str, Any]:
    registry = ModelRegistry(str(Path(project_root) / "models"))
    return registry.load_latest()


def build_dataset_analytics(dataset_path: str) -> dict[str, Any]:
    df = load_and_prepare_dataset(dataset_path)
    return {
        "total_messages": int(len(df)),
        "bullying_messages": int((df["label"] == 1).sum()),
        "non_bullying_messages": int((df["label"] == 0).sum()),
        "label_distribution_fig": label_distribution_figure(df),
        "word_frequency_fig": top_words_figure(df),
        "toxic_heatmap_fig": toxic_word_heatmap_figure(df),
    }


def build_model_analytics(metadata: dict[str, Any]) -> dict[str, Any]:
    metrics = metadata["metrics"]
    best = metadata.get("best_model", "random_forest")
    best_metrics = metrics[best]

    return {
        "comparison_fig": model_comparison_figure(metrics),
        "confusion_matrix_fig": confusion_matrix_figure(best_metrics["confusion_matrix"], f"Confusion Matrix ({best})"),
        "roc_curve_fig": roc_curve_figure(best_metrics["roc_curve"], f"ROC Curve ({best})"),
        "best_model": best,
        "best_metrics": best_metrics,
    }


def build_chat_analytics(project_root: str) -> dict[str, Any]:
    logs = load_prediction_logs(str(Path(project_root) / "data" / "prediction_logs.jsonl"))
    live_count = int(len(logs))
    bullying_count = int((logs.get("prediction", pd.Series(dtype=str)) == "Cyberbullying").sum()) if not logs.empty else 0

    return {
        "live_predictions_count": live_count,
        "live_bullying_count": bullying_count,
        "trend_fig": bullying_trend_figure(logs),
        "common_toxic_words_fig": common_toxic_words_figure(logs),
    }
