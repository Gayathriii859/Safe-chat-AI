from __future__ import annotations

from typing import Any

import joblib
import numpy as np

from ml.preprocess import clean_text


def explain_random_forest_prediction(model_path: str, text: str, top_k: int = 10) -> dict[str, Any]:
    try:
        import shap
    except Exception:
        return {"available": False, "reason": "SHAP is not installed in the active environment."}

    pipeline = joblib.load(model_path)
    tfidf = pipeline.named_steps["tfidf"]
    rf = pipeline.named_steps["rf"]

    cleaned = clean_text(text)
    vec = tfidf.transform([cleaned])

    explainer = shap.TreeExplainer(rf)
    shap_values = explainer.shap_values(vec)

    if isinstance(shap_values, list):
        positive_class = shap_values[1][0]
    else:
        positive_class = shap_values[0]

    indices = np.argsort(np.abs(positive_class))[::-1][:top_k]
    feature_names = np.array(tfidf.get_feature_names_out())

    contributions = []
    for idx in indices:
        if idx >= len(feature_names):
            continue
        contributions.append(
            {
                "feature": feature_names[idx],
                "shap_value": float(positive_class[idx]),
            }
        )

    return {"available": True, "top_contributions": contributions}
