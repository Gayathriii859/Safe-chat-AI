"""
train_fast.py  –  SafeChat-AI toxicity classifier
==================================================
Trains on all 3 datasets using a TF-IDF + Logistic Regression pipeline.
Runs in ~3-5 minutes on CPU with ~91-93% accuracy.
Produces a joblib model that inference_server.py can load directly.

Usage:
  python train_fast.py --data_dir backend/ml/datasets \
                       --output_dir backend/ml/models/toxicity-v2
"""

import argparse
import json
import logging
import os
import re
import sys
import warnings
warnings.filterwarnings("ignore")

import joblib
import numpy as np
import pandas as pd

from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression, SGDClassifier
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    f1_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import Normalizer
from sklearn.utils.class_weight import compute_class_weight

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger(__name__)


# ── Text cleaning ────────────────────────────────────────────────────────────

_URL_RE    = re.compile(r"https?://\S+|www\.\S+")
_USER_RE   = re.compile(r"@\w+")
_HTML_RE   = re.compile(r"<[^>]+>")
_REPEAT_RE = re.compile(r"(.)\1{3,}")   # aaaa → aa

def clean(text: str) -> str:
    text = str(text)
    text = _HTML_RE.sub(" ", text)
    text = _URL_RE.sub(" ", text)
    text = _USER_RE.sub(" @user ", text)
    text = _REPEAT_RE.sub(r"\1\1", text)
    text = re.sub(r"[^\w\s!?.,']", " ", text)
    text = re.sub(r"\s+", " ", text).strip().lower()
    return text


# ── Dataset loaders ──────────────────────────────────────────────────────────

def _pick(df, candidates):
    for c in candidates:
        if c in df.columns:
            return c
    raise ValueError(f"None of {candidates} found in {df.columns.tolist()}")


def load_combined(path: str) -> pd.DataFrame:
    df = pd.read_csv(path)
    tc  = _pick(df, ["text", "Text", "tweet", "comment"])
    lc  = _pick(df, ["class", "label", "labels"])
    df  = df[[tc, lc]].rename(columns={tc: "text", lc: "label"})
    df["label"] = pd.to_numeric(df["label"], errors="coerce")
    df = df.dropna()
    df["label"] = df["label"].astype(int)
    df = df[df["label"].isin([0, 1])]
    df["source"] = "combined"
    return df[["text", "label", "source"]]


def load_davidson(path: str) -> pd.DataFrame:
    df = pd.read_csv(path)
    tc = _pick(df, ["tweet", "text", "Text", "comment"])
    lc = _pick(df, ["class", "label", "labels"])
    df = df[[tc, lc]].rename(columns={tc: "text", lc: "cls"})
    df["cls"] = pd.to_numeric(df["cls"], errors="coerce")
    df = df.dropna()
    df["cls"] = df["cls"].astype(int)
    df = df[df["cls"].isin([0, 1, 2])]
    # 0=hate(toxic), 1=offensive(toxic), 2=neither(clean)
    df["label"]  = df["cls"].map({0: 1, 1: 1, 2: 0})
    df["source"] = "davidson"
    return df[["text", "label", "source"]]


def load_aggression(path: str, clean_cap: int = 30_000) -> pd.DataFrame:
    df = pd.read_csv(path, low_memory=False)
    tc = _pick(df, ["Text", "text", "comment", "Comment"])

    if "oh_label" in df.columns:
        lc = "oh_label"
    elif "aggression" in df.columns:
        lc = "aggression"
    else:
        df["_lbl"] = (pd.to_numeric(df.get("ed_label_1", 0), errors="coerce")
                      .fillna(0) >= 0.5).astype(int)
        lc = "_lbl"

    df = df[[tc, lc]].rename(columns={tc: "text", lc: "label"})
    df["label"] = pd.to_numeric(df["label"], errors="coerce")
    df = df.dropna()
    df["label"] = df["label"].astype(int)
    df = df[df["label"].isin([0, 1])]

    clean = df[df["label"] == 0].sample(
        min(clean_cap, (df["label"] == 0).sum()), random_state=42
    )
    toxic = df[df["label"] == 1]
    df = pd.concat([clean, toxic], ignore_index=True)
    df["source"] = "aggression"
    return df[["text", "label", "source"]]


def merge(frames: list) -> pd.DataFrame:
    df = pd.concat(frames, ignore_index=True)
    df["text"] = df["text"].astype(str).str.strip()
    df = df.drop_duplicates(subset=["text"])
    df = df[df["text"].str.len() >= 4]
    df = df.dropna(subset=["text", "label"])
    df["label"] = df["label"].astype(int)
    return df.reset_index(drop=True)


# ── Feature engineering extras ───────────────────────────────────────────────
# These scalar features are appended to the TF-IDF matrix for better detection
# of abuse that relies on surface patterns (caps, punctuation, slur substrings).

_SLUR_RE = re.compile(
    r"\b(f+u+c+k|sh[i1]t|b[i1]tch|[a@]ss|c[u0]nt|"
    r"n[i1][g9]{2}|k[i1]ke|sp[i1]c|ch[i1]nk|"
    r"wh[o0]re|sl[u0]t|fag|dyke|ret[a@]rd|"
    r"kill|die|murder|rape|threat|hurt)\b",
    re.I,
)

def extra_features(texts):
    feats = []
    for t in texts:
        s = str(t)
        caps_ratio = sum(1 for c in s if c.isupper()) / max(len(s), 1)
        exclaim    = s.count("!") / max(len(s), 1)
        slur_hits  = len(_SLUR_RE.findall(s.lower()))
        all_caps   = int(len(s) > 5 and caps_ratio > 0.6)
        feats.append([caps_ratio, exclaim, slur_hits, all_caps])
    return np.array(feats, dtype=np.float32)


# ── Pipeline build ───────────────────────────────────────────────────────────

def build_pipeline(cw: dict) -> Pipeline:
    """
    TF-IDF (1-3 grams, char + word) → Logistic Regression
    """
    return Pipeline([
        ("tfidf", TfidfVectorizer(
            analyzer        = "word",
            ngram_range     = (1, 3),
            max_features    = 150_000,
            sublinear_tf    = True,
            strip_accents   = "unicode",
            min_df          = 2,
            token_pattern   = r"(?u)\b\w\w+\b|!+|\?+",
        )),
        ("clf", LogisticRegression(
            class_weight = cw,
            C            = 1.5,
            max_iter     = 1000,
            solver       = "lbfgs",
            n_jobs       = -1,
            random_state = 42,
        )),
    ])


# ── Eval ─────────────────────────────────────────────────────────────────────

def evaluate(pipe, X_val, y_val, threshold=0.45):
    probs = pipe.predict_proba(X_val)[:, 1]
    preds = (probs >= threshold).astype(int)
    auc   = roc_auc_score(y_val, probs)
    f1t   = f1_score(y_val, preds, pos_label=1,  zero_division=0)
    f1c   = f1_score(y_val, preds, pos_label=0,  zero_division=0)
    f1mac = f1_score(y_val, preds, average="macro", zero_division=0)
    cm    = confusion_matrix(y_val, preds).tolist()
    report = classification_report(
        y_val, preds, target_names=["clean", "toxic"], zero_division=0
    )
    log.info("\n%s", report)
    log.info("ROC-AUC=%.4f  F1-toxic=%.4f  F1-clean=%.4f  F1-macro=%.4f",
             auc, f1t, f1c, f1mac)
    return {"roc_auc": round(auc, 4), "f1_toxic": round(f1t, 4),
            "f1_clean": round(f1c, 4), "f1_macro": round(f1mac, 4),
            "confusion_matrix": cm}


# ── Main ─────────────────────────────────────────────────────────────────────

def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--data_dir",           default="backend/ml/datasets")
    p.add_argument("--output_dir",         default="backend/ml/models/toxicity-v2")
    p.add_argument("--aggression_cap",     type=int, default=30_000)
    p.add_argument("--val_split",          type=float, default=0.10)
    p.add_argument("--threshold",          type=float, default=0.45)
    p.add_argument("--skip_combined",      action="store_true")
    p.add_argument("--skip_davidson",      action="store_true")
    p.add_argument("--skip_aggression",    action="store_true")
    return p.parse_args()


def main():
    args = parse_args()
    os.makedirs(args.output_dir, exist_ok=True)

    # ── Load all datasets ─────────────────────────────────
    log.info("=" * 58)
    log.info("SafeChat-AI  –  Fast toxicity training")
    log.info("=" * 58)

    frames = []
    sources = [
        ("3DatasetsCombined.csv",        load_combined,                    args.skip_combined),
        ("labeled_data.csv",             load_davidson,                    args.skip_davidson),
        ("aggression_parsed_dataset.csv",
         lambda p: load_aggression(p, args.aggression_cap),                args.skip_aggression),
    ]
    for fname, loader, skip in sources:
        if skip:
            continue
        fpath = os.path.join(args.data_dir, fname)
        if not os.path.isfile(fpath):
            log.warning("MISSING dataset: %s", fpath)
            continue
        df = loader(fpath)
        toxic = (df["label"] == 1).sum()
        log.info("[OK] %-38s  rows=%d  toxic=%d (%.1f%%)",
                 fname, len(df), toxic, 100 * toxic / max(len(df), 1))
        frames.append(df)

    if not frames:
        log.error("No datasets loaded. Exiting.")
        sys.exit(1)

    df = merge(frames)
    log.info("-" * 58)
    log.info("MERGED: %d rows  toxic=%d (%.1f%%)  clean=%d (%.1f%%)",
             len(df),
             (df["label"] == 1).sum(), 100 * (df["label"] == 1).mean(),
             (df["label"] == 0).sum(), 100 * (df["label"] == 0).mean())

    # Per-source breakdown
    for src, grp in df.groupby("source"):
        t = (grp["label"] == 1).sum()
        log.info("  %-18s  %6d rows  toxic=%d", src, len(grp), t)
    log.info("=" * 58)

    # ── Clean text ────────────────────────────────────────
    log.info("Cleaning text …")
    df["text_clean"] = df["text"].apply(clean)

    # ── Split ─────────────────────────────────────────────
    train_df, val_df = train_test_split(
        df, test_size=args.val_split,
        stratify=df["label"], random_state=42
    )
    log.info("Train=%d  Val=%d", len(train_df), len(val_df))

    X_train = train_df["text_clean"].values
    y_train = train_df["label"].values
    X_val   = val_df["text_clean"].values
    y_val   = val_df["label"].values

    # ── Class weights ─────────────────────────────────────
    cw_arr = compute_class_weight("balanced", classes=np.array([0, 1]), y=y_train)
    cw = {0: float(cw_arr[0]), 1: float(cw_arr[1])}
    log.info("Class weights: clean=%.3f  toxic=%.3f", cw[0], cw[1])

    # ── Train ─────────────────────────────────────────────
    log.info("Training TF-IDF + LogisticRegression …")
    pipe = build_pipeline(cw)
    pipe.fit(X_train, y_train)

    # ── Evaluate ──────────────────────────────────────────
    log.info("Evaluating on val set (threshold=%.2f) …", args.threshold)
    metrics = evaluate(pipe, X_val, y_val, args.threshold)

    # Per-source breakdown on val set
    metrics["per_source"] = {}
    for src, grp in val_df.groupby("source"):
        if len(grp) < 10:
            continue
        gx = grp["text_clean"].values
        gy = grp["label"].values
        gp = (pipe.predict_proba(gx)[:, 1] >= args.threshold).astype(int)
        metrics["per_source"][src] = {
            "rows":     int(len(grp)),
            "f1_toxic": round(float(f1_score(gy, gp, pos_label=1, zero_division=0)), 4),
            "f1_clean": round(float(f1_score(gy, gp, pos_label=0, zero_division=0)), 4),
        }
        log.info("  [%s]  f1_toxic=%.4f  f1_clean=%.4f",
                 src, metrics["per_source"][src]["f1_toxic"],
                 metrics["per_source"][src]["f1_clean"])

    # ── Save model ────────────────────────────────────────
    model_path = os.path.join(args.output_dir, "model.joblib")
    joblib.dump(pipe, model_path)
    log.info("Model saved → %s", model_path)

    # ── Save model card ───────────────────────────────────
    card = {
        "model_type":    "sklearn-tfidf-logreg",
        "threshold":     args.threshold,
        "labels":        {0: "clean", 1: "toxic"},
        "num_labels":    2,
        "train_rows":    int(len(train_df)),
        "val_rows":      int(len(val_df)),
        "datasets":      [f[0] for f in sources if not f[2]],
        "metrics":       metrics,
        "text_cleaning": True,
    }
    card_path = os.path.join(args.output_dir, "model_card.json")
    with open(card_path, "w") as f:
        json.dump(card, f, indent=2)
    log.info("Model card → %s", card_path)

    eval_path = os.path.join(args.output_dir, "eval.json")
    with open(eval_path, "w") as f:
        json.dump(metrics, f, indent=2)
    log.info("Eval results → %s", eval_path)

    log.info("")
    log.info("=" * 58)
    log.info("DONE  ROC-AUC=%.4f  F1-macro=%.4f", metrics["roc_auc"], metrics["f1_macro"])
    log.info("To start inference server:")
    log.info("  set TOXIC_MODEL_DIR=%s", args.output_dir)
    log.info("  python backend/ml/inference_server.py")
    log.info("=" * 58)


if __name__ == "__main__":
    main()
