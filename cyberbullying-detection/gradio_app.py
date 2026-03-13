from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import gradio as gr
import pandas as pd
import plotly.express as px

from analytics.charts import (
    bullying_trend_by_message_figure,
    offensive_phrase_figure,
    toxic_word_cloud_figure,
    toxicity_level_bar_figure,
)
from analytics.dashboard import (
    build_chat_analytics,
    build_dataset_analytics,
    build_model_analytics,
    load_latest_metadata,
)
from ml.explain import explain_random_forest_prediction
from ml.file_ingestion import extract_messages_from_file
from ml.train_model import CyberbullyingPredictor, CyberbullyingTrainer

PROJECT_ROOT = Path(__file__).resolve().parent
DATASET_PATH = PROJECT_ROOT / "data" / "training_dataset.csv"

trainer = CyberbullyingTrainer(str(PROJECT_ROOT))


def _ensure_predictor() -> CyberbullyingPredictor:
    return CyberbullyingPredictor(str(PROJECT_ROOT))


def _format_prediction_md(result: dict[str, Any]) -> str:
    return (
        f"### Prediction Result\n"
        f"- Prediction: {result['prediction']}\n"
        f"- Toxicity Level: {result['toxicity_level']}\n"
        f"- Confidence Score: {result['confidence']}%\n"
        f"- Model: {result['selected_model']}\n"
        f"- Model Version: {result['model_version']}\n"
    )


def _batch_results_to_frame(results: list[dict[str, Any]]) -> pd.DataFrame:
    frame = pd.DataFrame(results)
    if frame.empty:
        return pd.DataFrame(columns=["message_id", "text", "prediction", "toxicity_level", "confidence", "selected_model"])
    cols = ["message_id", "text", "prediction", "toxicity_level", "confidence", "selected_model", "model_version"]
    return frame[[c for c in cols if c in frame.columns]]


def _batch_distribution_fig(frame: pd.DataFrame):
    if frame.empty:
        return px.pie(pd.DataFrame({"label": [], "count": []}), names="label", values="count", title="Bullying vs Non-Bullying")
    counts = frame["prediction"].value_counts()
    out = pd.DataFrame({"label": counts.index.tolist(), "count": counts.values.tolist()})
    return px.pie(out, names="label", values="count", hole=0.4, title="Bullying vs Non-Bullying")


def predict_message(text: str, model_choice: str):
    if not text or not text.strip():
        return "Please enter a message", "", {}

    predictor = _ensure_predictor()
    choice = None if model_choice == "best" else model_choice
    result = predictor.predict(text, model_name=choice)

    return _format_prediction_md(result), result["highlighted_text"], result


def batch_predict_from_text(multiline_text: str, model_choice: str):
    rows = [line.strip() for line in str(multiline_text or "").splitlines() if line.strip()]
    if not rows:
        empty = pd.DataFrame(columns=["message_id", "text", "prediction", "toxicity_level", "confidence", "selected_model"])
        return "No messages provided.", empty, _batch_distribution_fig(empty), toxicity_level_bar_figure(empty), bullying_trend_by_message_figure(empty), toxic_word_cloud_figure(empty), offensive_phrase_figure(empty)

    predictor = _ensure_predictor()
    choice = None if model_choice == "best" else model_choice
    results = predictor.predict_batch(rows, model_name=choice)
    frame = _batch_results_to_frame(results)
    bullying_count = int((frame["prediction"] == "Cyberbullying").sum())
    summary = (
        f"### Batch Summary\n"
        f"- Total messages analyzed: {len(frame)}\n"
        f"- Bullying messages: {bullying_count}\n"
        f"- Non-bullying messages: {len(frame) - bullying_count}\n"
        f"- Bullying percentage: {round((bullying_count / max(len(frame), 1)) * 100, 2)}%"
    )
    return (
        summary,
        frame,
        _batch_distribution_fig(frame),
        toxicity_level_bar_figure(frame),
        bullying_trend_by_message_figure(frame),
        toxic_word_cloud_figure(frame),
        offensive_phrase_figure(frame),
    )


def analyze_uploaded_file(uploaded_file, model_choice: str):
    if uploaded_file is None:
        empty = pd.DataFrame(columns=["message_id", "text", "prediction", "toxicity_level", "confidence", "selected_model"])
        return "Please upload a file.", empty, _batch_distribution_fig(empty), toxicity_level_bar_figure(empty), bullying_trend_by_message_figure(empty), toxic_word_cloud_figure(empty), offensive_phrase_figure(empty)

    local_path = uploaded_file.name if hasattr(uploaded_file, "name") else str(uploaded_file)
    messages = extract_messages_from_file(local_path)

    predictor = _ensure_predictor()
    choice = None if model_choice == "best" else model_choice
    results = predictor.predict_batch(messages, model_name=choice)
    frame = _batch_results_to_frame(results)
    bullying_count = int((frame["prediction"] == "Cyberbullying").sum())
    summary = (
        f"### File Analysis Summary\n"
        f"- Source messages extracted: {len(messages)}\n"
        f"- Total messages analyzed: {len(frame)}\n"
        f"- Bullying messages: {bullying_count}\n"
        f"- Non-bullying messages: {len(frame) - bullying_count}\n"
        f"- Bullying percentage: {round((bullying_count / max(len(frame), 1)) * 100, 2)}%"
    )

    return (
        summary,
        frame,
        _batch_distribution_fig(frame),
        toxicity_level_bar_figure(frame),
        bullying_trend_by_message_figure(frame),
        toxic_word_cloud_figure(frame),
        offensive_phrase_figure(frame),
    )


def explain_message(text: str):
    if not text or not text.strip():
        return {"available": False, "reason": "Enter text to explain."}

    meta = load_latest_metadata(str(PROJECT_ROOT))
    rf_path = PROJECT_ROOT / meta["artifacts"]["random_forest"]
    return explain_random_forest_prediction(str(rf_path), text)


def train_from_upload(uploaded_file):
    if uploaded_file is None:
        return "Please upload a dataset first.", {}

    try:
        local_path = uploaded_file.name if hasattr(uploaded_file, "name") else str(uploaded_file)
        df_preview = None
        ext = os.path.splitext(local_path)[1].lower()
        if ext == ".csv":
            df_preview = pd.read_csv(local_path)
        elif ext in {".xlsx", ".xls"}:
            df_preview = pd.read_excel(local_path)
        elif ext in {".json", ".jsonl"}:
            df_preview = pd.read_json(local_path, lines=(ext == ".jsonl"))
        else:
            return "Unsupported format. Use CSV, Excel, or JSON.", {}

        temp_copy = PROJECT_ROOT / "data" / f"uploaded_training{ext}"
        df_preview.to_csv(temp_copy, index=False)

        metadata = trainer.train_from_file(str(temp_copy))
        message = (
            f"Training complete.\n"
            f"Version: {metadata['version']}\n"
            f"Best model: {metadata['best_model']}\n"
            f"Rows: {metadata['dataset_rows']}"
        )
        return message, metadata
    except Exception as exc:
        return f"Training failed: {exc}", {}


def train_default_dataset():
    try:
        metadata = trainer.train_from_file(str(DATASET_PATH))
        return (
            f"Default training complete. Version: {metadata['version']}, Best model: {metadata['best_model']}",
            metadata,
        )
    except Exception as exc:
        return f"Training failed: {exc}", {}


def refresh_dashboard():
    meta = load_latest_metadata(str(PROJECT_ROOT))
    dataset = build_dataset_analytics(str(DATASET_PATH))
    model = build_model_analytics(meta)
    chat = build_chat_analytics(str(PROJECT_ROOT))

    stats_md = (
        "### Analytics Summary\n"
        f"- Total messages: {dataset['total_messages']}\n"
        f"- Bullying messages: {dataset['bullying_messages']}\n"
        f"- Non-bullying messages: {dataset['non_bullying_messages']}\n"
        f"- Live predictions: {chat['live_predictions_count']}\n"
        f"- Live bullying detections: {chat['live_bullying_count']}\n"
        f"- Best model: {model['best_model']}\n"
    )

    return (
        stats_md,
        dataset["label_distribution_fig"],
        dataset["word_frequency_fig"],
        dataset["toxic_heatmap_fig"],
        model["comparison_fig"],
        model["confusion_matrix_fig"],
        chat["trend_fig"],
        chat["common_toxic_words_fig"],
    )


def refresh_evaluation(model_name: str):
    meta = load_latest_metadata(str(PROJECT_ROOT))
    key = "random_forest" if model_name == "random_forest" else "bert_features"
    metrics = meta["metrics"][key]

    metrics_md = (
        f"### {key} Metrics\n"
        f"- Accuracy: {metrics['accuracy']:.4f}\n"
        f"- Precision: {metrics['precision']:.4f}\n"
        f"- Recall: {metrics['recall']:.4f}\n"
        f"- F1 Score: {metrics['f1']:.4f}\n"
        f"- ROC-AUC: {metrics['roc_auc']:.4f}\n"
    )

    model_analytics = build_model_analytics(meta)
    roc_fig = model_analytics["roc_curve_fig"] if meta["best_model"] == key else None
    cm_fig = model_analytics["confusion_matrix_fig"] if meta["best_model"] == key else None

    if roc_fig is None:
        from analytics.charts import confusion_matrix_figure, roc_curve_figure

        roc_fig = roc_curve_figure(metrics["roc_curve"], f"ROC Curve ({key})")
        cm_fig = confusion_matrix_figure(metrics["confusion_matrix"], f"Confusion Matrix ({key})")

    return metrics_md, roc_fig, cm_fig, metrics["classification_report"]


def build_app():
    with gr.Blocks(title="Cyberbullying Detection and Analysis System") as demo:
        gr.Markdown("# Full-Stack Cyberbullying Detection and Analysis System")

        with gr.Tab("Text Checker"):
            gr.Markdown("Analyze single or multiple messages for cyberbullying, harassment, and toxic language.")
            with gr.Row():
                txt = gr.Textbox(label="Enter chat message", lines=3, placeholder="You are useless and stupid")
                model_choice = gr.Dropdown(
                    choices=["best", "random_forest", "bert_features", "ensemble"],
                    value="best",
                    label="Model",
                )
            predict_btn = gr.Button("Predict", variant="primary")
            explain_btn = gr.Button("Explain (SHAP Random Forest)")
            prediction_md = gr.Markdown()
            highlighted_html = gr.HTML(label="Toxic Word Highlighting")
            raw_json = gr.JSON(label="Raw Prediction")
            explain_json = gr.JSON(label="Explainable AI")
            predict_btn.click(predict_message, inputs=[txt, model_choice], outputs=[prediction_md, highlighted_html, raw_json])
            explain_btn.click(explain_message, inputs=[txt], outputs=[explain_json])

            gr.Markdown("### Multi-message Batch Text Analysis")
            batch_input = gr.Textbox(
                label="Paste multiple messages (one per line)",
                lines=8,
                placeholder="You are dumb\nLet's finish the report today\nNobody likes you",
            )
            batch_btn = gr.Button("Analyze Batch Text", variant="primary")
            batch_summary = gr.Markdown()
            batch_table = gr.Dataframe(label="Batch Results", wrap=True)
            batch_dist = gr.Plot(label="Bullying Distribution")
            batch_toxicity = gr.Plot(label="Toxicity Levels")
            batch_trend = gr.Plot(label="Trend Analysis")
            batch_wordcloud = gr.Plot(label="Word Cloud of Toxic Terms")
            batch_phrases = gr.Plot(label="Most Common Offensive Phrases")
            batch_btn.click(
                batch_predict_from_text,
                inputs=[batch_input, model_choice],
                outputs=[batch_summary, batch_table, batch_dist, batch_toxicity, batch_trend, batch_wordcloud, batch_phrases],
            )

        with gr.Tab("File Upload"):
            gr.Markdown("Upload chat logs, emails, documents, or CSV files for batch cyberbullying analysis.")
            file_uploader = gr.File(label="Upload file", file_types=[".txt", ".eml", ".pdf", ".docx", ".csv", ".xlsx", ".xls"])
            file_model_choice = gr.Dropdown(
                choices=["best", "random_forest", "bert_features", "ensemble"],
                value="best",
                label="Model",
            )
            analyze_file_btn = gr.Button("Analyze Uploaded File", variant="primary")
            file_summary = gr.Markdown()
            file_table = gr.Dataframe(label="Per-message Results", wrap=True)
            file_dist = gr.Plot(label="Bullying Distribution")
            file_toxicity = gr.Plot(label="Toxicity Levels")
            file_trend = gr.Plot(label="Trend Analysis")
            file_wordcloud = gr.Plot(label="Word Cloud of Toxic Terms")
            file_phrases = gr.Plot(label="Most Common Offensive Phrases")
            analyze_file_btn.click(
                analyze_uploaded_file,
                inputs=[file_uploader, file_model_choice],
                outputs=[file_summary, file_table, file_dist, file_toxicity, file_trend, file_wordcloud, file_phrases],
            )

        with gr.Tab("Analytics Dashboard"):
            refresh_btn = gr.Button("Refresh Analytics", variant="primary")
            stats_md = gr.Markdown()
            dist_plot = gr.Plot(label="Label Distribution")
            word_plot = gr.Plot(label="Word Frequency")
            heat_plot = gr.Plot(label="Toxic Word Heatmap")
            comp_plot = gr.Plot(label="Model Comparison")
            cm_plot = gr.Plot(label="Confusion Matrix")
            trend_plot = gr.Plot(label="Bullying Trend")
            common_plot = gr.Plot(label="Common Toxic Words")
            refresh_btn.click(
                refresh_dashboard,
                outputs=[stats_md, dist_plot, word_plot, heat_plot, comp_plot, cm_plot, trend_plot, common_plot],
            )

        with gr.Tab("Model Evaluation"):
            eval_model = gr.Dropdown(choices=["random_forest", "bert_features"], value="random_forest", label="Model")
            eval_btn = gr.Button("Load Evaluation")
            eval_md = gr.Markdown()
            roc_plot = gr.Plot(label="ROC Curve")
            eval_cm_plot = gr.Plot(label="Confusion Matrix")
            report_json = gr.JSON(label="Classification Report")
            eval_btn.click(refresh_evaluation, inputs=[eval_model], outputs=[eval_md, roc_plot, eval_cm_plot, report_json])

        with gr.Tab("Admin Dataset Upload"):
            gr.Markdown("Admin/Faculty can upload new labeled datasets to retrain and version models.")
            uploader = gr.File(label="Upload dataset", file_types=[".csv", ".xlsx", ".xls", ".json", ".jsonl"])
            train_btn = gr.Button("Train from Upload", variant="primary")
            train_default_btn = gr.Button("Train with Default Dataset")
            train_msg = gr.Textbox(label="Training Status", lines=4)
            train_meta = gr.JSON(label="Training Metadata")
            train_btn.click(train_from_upload, inputs=[uploader], outputs=[train_msg, train_meta])
            train_default_btn.click(train_default_dataset, outputs=[train_msg, train_meta])

    return demo


if __name__ == "__main__":
    app = build_app()
    app.launch(server_name="0.0.0.0", server_port=7860)
