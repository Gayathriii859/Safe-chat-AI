"""
Gradio moderation playground for Safe-Chat-AI.

Runs a local UI for testing moderation responses from the backend /api/analyze endpoint
and displays moderation class + suggested action in realtime.

Usage:
  python gradio_moderation_app.py --backend-url http://localhost:4000 --port 7860
"""

import argparse
import json
import os
from typing import Dict, Any
import urllib.request
import urllib.error
import importlib

gr = None


def load_model_card(model_card_path: str) -> Dict[str, Any]:
    if not model_card_path:
        return {}
    if not os.path.isfile(model_card_path):
        return {}
    try:
        with open(model_card_path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def build_training_overview_markdown(model_card: Dict[str, Any]) -> str:
    metrics = model_card.get("metrics", {}) if isinstance(model_card, dict) else {}
    datasets = model_card.get("datasets", []) if isinstance(model_card, dict) else []

    roc_auc = metrics.get("roc_auc", "N/A")
    f1_macro = metrics.get("f1_macro", "N/A")
    f1_toxic = metrics.get("f1_toxic", "N/A")
    f1_clean = metrics.get("f1_clean", "N/A")
    confusion_matrix = metrics.get("confusion_matrix", "N/A")

    model_type = model_card.get("model_type", "sklearn-tfidf-logreg")
    threshold = model_card.get("threshold", "N/A")

    dataset_lines = "\n".join([f"- {item}" for item in datasets]) if datasets else "- Not available"

    return (
        "## Training Configuration and Metrics\n\n"
        "### Models and Algorithms\n"
        f"- Production safety model: {model_type}\n"
        "- Core classifier algorithm: Logistic Regression (scikit-learn)\n"
        "- Optional advanced training path: Transformer fine-tuning (XLM-RoBERTa/DistilBERT via Hugging Face)\n"
        "- Optional multitask path: Emotion classifier + Safety classifier (Transformer Trainer pipeline)\n\n"
        "### Feature Engineering Techniques\n"
        "- Text normalization: lowercase, URL removal, mention replacement, repeated-char normalization\n"
        "- Token-level features: TF-IDF word n-grams (1 to 3)\n"
        "- Vocabulary controls: max_features=150000, min_df=2, sublinear TF\n"
        "- Class balancing: computed class weights\n"
        "- Rule-based semantic overlays at inference: threat/hate/profanity category hit patterns\n\n"
        "### Datasets Used\n"
        f"{dataset_lines}\n\n"
        "### Evaluation Metrics (Saved Model Card)\n"
        f"- Threshold: {threshold}\n"
        f"- ROC-AUC: {roc_auc}\n"
        f"- F1 Macro: {f1_macro}\n"
        f"- F1 Toxic: {f1_toxic}\n"
        f"- F1 Clean: {f1_clean}\n"
        f"- Confusion Matrix: {confusion_matrix}\n"
    )


def analyze_text(text: str, backend_url: str) -> Dict[str, Any]:
    text = (text or "").strip()
    if not text:
        return {
            "classification": "normal_message",
            "recommended_action": "allow",
            "severity": "safe",
            "abuse_score": 0.0,
            "is_abusive": False,
            "abuse_type": None,
            "is_quarantined": False,
            "category_hits": {},
            "emotions": [],
        }

    try:
        payload = json.dumps({"text": text}).encode("utf-8")
        request = urllib.request.Request(
            f"{backend_url.rstrip('/')}/api/analyze",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=6) as response:
            raw = response.read().decode("utf-8")
        payload = json.loads(raw).get("data", {})
        return {
            "classification": payload.get("classification", "normal_message"),
            "recommended_action": payload.get("recommended_action", "allow"),
            "severity": payload.get("severity", "safe"),
            "abuse_score": payload.get("abuse_score", 0.0),
            "is_abusive": bool(payload.get("is_abusive", False)),
            "abuse_type": payload.get("abuse_type"),
            "is_quarantined": bool(payload.get("is_quarantined", False)),
            "category_hits": payload.get("category_hits", {}),
            "emotions": payload.get("emotions", []),
        }
    except (urllib.error.URLError, urllib.error.HTTPError, ValueError) as exc:
        return {
            "error": f"Backend analyze failed: {exc}",
            "classification": "unknown",
            "recommended_action": "check_backend",
            "severity": "unknown",
            "abuse_score": 0.0,
            "is_abusive": False,
            "abuse_type": None,
            "is_quarantined": False,
            "category_hits": {},
            "emotions": [],
        }


def format_summary(result: Dict[str, Any]) -> str:
    if result.get("error"):
        return result["error"]

    lines = [
        f"Classification: {result.get('classification')}",
        f"Recommended Action: {result.get('recommended_action')}",
        f"Severity: {result.get('severity')}",
        f"Abuse Score: {result.get('abuse_score')}",
        f"Is Abusive: {result.get('is_abusive')}",
        f"Abuse Type: {result.get('abuse_type')}",
        f"Quarantined: {result.get('is_quarantined')}",
    ]
    return "\n".join(lines)


def build_app(backend_url: str, model_card_path: str):
    global gr
    if gr is None:
        gr = importlib.import_module("gradio")

    model_card = load_model_card(model_card_path)
    training_overview_md = build_training_overview_markdown(model_card)

    with gr.Blocks(title="Safe-Chat-AI Moderation Playground") as demo:
        gr.Markdown("# Safe-Chat-AI Moderation Playground")
        gr.Markdown(
            "Test your backend moderation in realtime using Gradio. "
            "This sends text to `/api/analyze` and displays classification and actions."
        )
        gr.Markdown(training_overview_md)

        text_input = gr.Textbox(
            label="Message Text",
            placeholder="Type a chat message to test moderation...",
            lines=4,
        )
        run_btn = gr.Button("Analyze")

        summary = gr.Textbox(label="Summary", lines=8)
        json_out = gr.JSON(label="Raw Result")

        def run(text: str):
            result = analyze_text(text, backend_url)
            return format_summary(result), result

        run_btn.click(fn=run, inputs=[text_input], outputs=[summary, json_out])
        text_input.submit(fn=run, inputs=[text_input], outputs=[summary, json_out])

        examples = gr.Examples(
            examples=[
                ["Hello team, can we review this task tomorrow?"],
                ["You are so stupid and annoying."],
                ["I hate you, go away."],
                ["I will kill you."],
            ],
            inputs=[text_input],
        )

    return demo


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--backend-url", default="http://localhost:4000")
    parser.add_argument("--model-card", default="backend/ml/models/toxicity-v2/model_card.json")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=7860)
    parser.add_argument("--share", action="store_true")
    args = parser.parse_args()

    app = build_app(args.backend_url, args.model_card)
    app.launch(server_name=args.host, server_port=args.port, share=args.share)


if __name__ == "__main__":
    main()
