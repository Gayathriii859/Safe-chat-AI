from __future__ import annotations

from collections import Counter
import math

import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from sklearn.feature_extraction.text import CountVectorizer


TOXIC_LEXICON = [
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
]


def label_distribution_figure(df: pd.DataFrame):
    values = df["label"].value_counts().sort_index()
    labels = ["Non-Bullying", "Cyberbullying"]
    counts = [int(values.get(0, 0)), int(values.get(1, 0))]
    return px.pie(names=labels, values=counts, title="Bullying vs Non-Bullying Distribution", hole=0.4)


def top_words_figure(df: pd.DataFrame, top_n: int = 20):
    vec = CountVectorizer(stop_words="english", max_features=2000)
    matrix = vec.fit_transform(df["text"].astype(str).tolist())
    freq = np.asarray(matrix.sum(axis=0)).ravel()
    names = np.array(vec.get_feature_names_out())
    idx = np.argsort(freq)[::-1][:top_n]
    sub = pd.DataFrame({"word": names[idx], "count": freq[idx]})
    return px.bar(sub, x="word", y="count", title="Top Words in Dataset")


def toxic_word_heatmap_figure(df: pd.DataFrame):
    toxic_df = df[df["label"] == 1]
    counts = []
    text_joined = " ".join(toxic_df["text"].astype(str).tolist()).lower()
    for word in TOXIC_LEXICON:
        counts.append(text_joined.count(word))

    heat = go.Figure(
        data=go.Heatmap(
            z=[counts],
            x=TOXIC_LEXICON,
            y=["toxic_count"],
            colorscale="Reds",
        )
    )
    heat.update_layout(title="Toxic Word Heatmap")
    return heat


def model_comparison_figure(metrics: dict):
    rows = []
    for model_name, model_metrics in metrics.items():
        rows.append(
            {
                "model": model_name,
                "accuracy": model_metrics["accuracy"],
                "precision": model_metrics["precision"],
                "recall": model_metrics["recall"],
                "f1": model_metrics["f1"],
                "roc_auc": model_metrics["roc_auc"],
            }
        )
    frame = pd.DataFrame(rows)
    long = frame.melt(id_vars=["model"], var_name="metric", value_name="score")
    return px.bar(long, x="metric", y="score", color="model", barmode="group", title="Model Metric Comparison")


def confusion_matrix_figure(matrix: list[list[int]], title: str):
    fig = go.Figure(
        data=go.Heatmap(
            z=matrix,
            x=["Pred Non-Bullying", "Pred Bullying"],
            y=["Actual Non-Bullying", "Actual Bullying"],
            colorscale="Blues",
            showscale=True,
        )
    )
    fig.update_layout(title=title)
    return fig


def roc_curve_figure(roc_data: dict, title: str):
    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=roc_data.get("fpr", []),
            y=roc_data.get("tpr", []),
            mode="lines",
            name="ROC",
        )
    )
    fig.add_trace(
        go.Scatter(x=[0, 1], y=[0, 1], mode="lines", line={"dash": "dash"}, name="Chance")
    )
    fig.update_layout(title=title, xaxis_title="False Positive Rate", yaxis_title="True Positive Rate")
    return fig


def bullying_trend_figure(log_df: pd.DataFrame):
    if log_df.empty:
        return px.line(pd.DataFrame({"time": [], "count": []}), x="time", y="count", title="Bullying Trend Over Time")

    frame = log_df.copy()
    frame["timestamp"] = pd.to_datetime(frame["timestamp"], errors="coerce", utc=True)
    frame = frame.dropna(subset=["timestamp"])
    frame["is_bully"] = (frame["prediction"] == "Cyberbullying").astype(int)
    grouped = frame.set_index("timestamp").resample("1h")["is_bully"].sum().reset_index()
    return px.line(grouped, x="timestamp", y="is_bully", title="Bullying Trend Over Time")


def common_toxic_words_figure(log_df: pd.DataFrame, top_n: int = 15):
    if log_df.empty or "text" not in log_df:
        return px.bar(pd.DataFrame({"word": [], "count": []}), x="word", y="count", title="Most Common Toxic Words")

    toxic_text = " ".join(log_df[log_df["prediction"] == "Cyberbullying"]["text"].astype(str).tolist()).lower()
    tokens = [tok for tok in toxic_text.split() if tok.isalpha() and len(tok) > 2]
    counts = Counter(tokens).most_common(top_n)
    frame = pd.DataFrame(counts, columns=["word", "count"]) if counts else pd.DataFrame({"word": [], "count": []})
    return px.bar(frame, x="word", y="count", title="Most Common Toxic Words in Live Predictions")


def toxicity_level_bar_figure(frame: pd.DataFrame):
    levels = ["Safe", "Low", "Medium", "High"]
    counts = frame.get("toxicity_level", pd.Series(dtype=str)).value_counts()
    out = pd.DataFrame({"toxicity_level": levels, "count": [int(counts.get(x, 0)) for x in levels]})
    return px.bar(out, x="toxicity_level", y="count", title="Toxicity Level Distribution")


def bullying_trend_by_message_figure(frame: pd.DataFrame):
    if frame.empty:
        return px.line(pd.DataFrame({"message_id": [], "rolling_bullying_rate": []}), x="message_id", y="rolling_bullying_rate", title="Bullying Trend")

    tmp = frame.copy()
    if "message_id" not in tmp.columns:
        tmp["message_id"] = np.arange(1, len(tmp) + 1)
    tmp["is_bully"] = (tmp["prediction"] == "Cyberbullying").astype(int)
    tmp["rolling_bullying_rate"] = tmp["is_bully"].rolling(window=min(10, len(tmp)), min_periods=1).mean()
    return px.line(tmp, x="message_id", y="rolling_bullying_rate", title="Bullying Trend by Message", markers=True)


def offensive_phrase_figure(frame: pd.DataFrame, top_n: int = 15):
    if frame.empty:
        return px.bar(pd.DataFrame({"phrase": [], "count": []}), x="phrase", y="count", title="Most Common Offensive Phrases")

    toxic_text = " ".join(frame[frame["prediction"] == "Cyberbullying"].get("text", pd.Series(dtype=str)).astype(str).tolist()).lower()
    tokens = [tok for tok in toxic_text.split() if tok.isalpha() and len(tok) > 2]
    if len(tokens) < 2:
        return px.bar(pd.DataFrame({"phrase": [], "count": []}), x="phrase", y="count", title="Most Common Offensive Phrases")

    bi = [f"{tokens[i]} {tokens[i + 1]}" for i in range(len(tokens) - 1)]
    counts = Counter(bi).most_common(top_n)
    out = pd.DataFrame(counts, columns=["phrase", "count"]) if counts else pd.DataFrame({"phrase": [], "count": []})
    return px.bar(out, x="phrase", y="count", title="Most Common Offensive Phrases")


def toxic_word_cloud_figure(frame: pd.DataFrame, top_n: int = 40):
    if frame.empty:
        return go.Figure()

    toxic_text = " ".join(frame[frame["prediction"] == "Cyberbullying"].get("text", pd.Series(dtype=str)).astype(str).tolist()).lower()
    tokens = [tok for tok in toxic_text.split() if tok.isalpha() and len(tok) > 2]
    counts = Counter(tokens).most_common(top_n)
    if not counts:
        return go.Figure()

    words = [w for w, _ in counts]
    freqs = [c for _, c in counts]
    n = len(words)
    angles = np.linspace(0, 2 * np.pi, n, endpoint=False)
    radii = np.linspace(0.15, 1.0, n)
    x = radii * np.cos(angles)
    y = radii * np.sin(angles)
    sizes = [12 + 42 * (f / max(freqs)) for f in freqs]

    fig = go.Figure(
        data=[
            go.Scatter(
                x=x,
                y=y,
                mode="text",
                text=words,
                textfont={"size": sizes, "color": "#b91c1c"},
                hovertext=[f"{w}: {c}" for w, c in counts],
                hoverinfo="text",
            )
        ]
    )
    fig.update_layout(title="Toxic Terms Word Cloud", xaxis={"visible": False}, yaxis={"visible": False}, template="plotly_white")
    return fig
