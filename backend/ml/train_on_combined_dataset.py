"""
train_on_combined_dataset.py  –  Safe-Chat-AI Toxicity Classifier
==================================================================
Trains a classification model on all available labeled data:

  Dataset                        Schema                            Rows
  ──────────────────────────────────────────────────────────────────────
  3DatasetsCombined.csv          text, class (0=clean 1=toxic)     51 k
  labeled_data.csv (Davidson)    tweet, class (0=hate 1=off 2=ok)  26 k
  aggression_parsed_dataset.csv  Text, oh_label (0=clean 1=agg)   116 k
  ──────────────────────────────────────────────────────────────────────
  Combined (after dedup / cap)                                  ~103 k

Modes
  Binary      (default): 0=clean  1=toxic/abusive
  Multi-class (--multi_class): 0=clean  1=offensive  2=hate_speech

Quick CPU run (test):
  python train_on_combined_dataset.py --epochs 2 --batch_size 16

Full GPU run:
  python train_on_combined_dataset.py \\
        --data_dir  backend/ml/datasets \\
        --output_dir backend/ml/models/toxicity-v2 \\
        --model     distilbert-base-uncased \\
        --epochs 4  --batch_size 64  --max_len 128

Better base model (fine-tunes faster on toxic content):
  python train_on_combined_dataset.py \\
        --model  unitary/toxic-bert \\
        --epochs 3 --batch_size 32
"""

import argparse
import json
import logging
import os
import warnings

import numpy as np
import pandas as pd
import torch
from datasets import Dataset
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    f1_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.utils.class_weight import compute_class_weight
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    DataCollatorWithPadding,
    Trainer,
    TrainingArguments,
)

warnings.filterwarnings("ignore")
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)

# ─────────────────────────────────────────────────────────
# Label maps
# ─────────────────────────────────────────────────────────

BINARY_LABELS     = {0: "clean",    1: "toxic"}
MULTICLASS_LABELS = {0: "clean",    1: "offensive",  2: "hate_speech"}


# ─────────────────────────────────────────────────────────
# CLI
# ─────────────────────────────────────────────────────────

def parse_args():
    p = argparse.ArgumentParser(description="Train SafeChat toxicity classifier")
    p.add_argument("--data_dir",    default="backend/ml/datasets")
    p.add_argument("--output_dir",  default="backend/ml/models/toxicity-v2")
    p.add_argument("--model",       default="distilbert-base-uncased",
                   help="HF model id, e.g. distilbert-base-uncased  unitary/toxic-bert  roberta-base")
    p.add_argument("--epochs",      type=int,   default=3)
    p.add_argument("--batch_size",  type=int,   default=32)
    p.add_argument("--lr",          type=float, default=2e-5)
    p.add_argument("--max_len",     type=int,   default=128)
    p.add_argument("--val_split",   type=float, default=0.10)
    p.add_argument("--seed",        type=int,   default=42)
    p.add_argument("--threshold",   type=float, default=0.50)
    p.add_argument("--warmup_ratio",type=float, default=0.06)
    p.add_argument("--weight_decay",type=float, default=0.01)
    p.add_argument("--multi_class", action="store_true",
                   help="Train 3-class model (clean / offensive / hate_speech)")
    p.add_argument("--skip_combined",   action="store_true")
    p.add_argument("--skip_labeled",    action="store_true")
    p.add_argument("--skip_aggression", action="store_true")
    p.add_argument("--aggression_clean_cap", type=int, default=30000,
                   help="Max non-aggressive rows imported from aggression dataset")
    return p.parse_args()


# ─────────────────────────────────────────────────────────
# Per-dataset loaders
# Each returns DataFrame with columns:
#   text  binary_label  multiclass_label  source
# ─────────────────────────────────────────────────────────

def load_combined_dataset(path):
    """3DatasetsCombined.csv – columns: text, class (0=clean 1=toxic)"""
    logger.info("Loading 3DatasetsCombined  ← %s", path)
    df = pd.read_csv(path)

    text_col  = _pick_col(df, ["text", "Text", "tweet", "comment"])
    label_col = _pick_col(df, ["class", "label", "labels"])

    df = df.rename(columns={text_col: "text", label_col: "_c"})
    df["text"] = df["text"].astype(str).str.strip()
    df["_c"]   = pd.to_numeric(df["_c"], errors="coerce")
    df = df.dropna(subset=["text", "_c"])
    df["_c"] = df["_c"].astype(int)
    df = df[df["_c"].isin([0, 1])]

    df["binary_label"]     = df["_c"]
    df["multiclass_label"] = df["_c"]   # 0=clean, 1=offensive (can't distinguish here)
    df["source"]           = "combined"
    _log_stats(df, "3DatasetsCombined")
    return df[["text", "binary_label", "multiclass_label", "source"]]


def load_davidson_dataset(path):
    """
    Davidson (2017) hate-speech Twitter dataset.
    Columns: tweet, class  (0=hate_speech  1=offensive_language  2=neither)
    Binary:       (0 or 1) → toxic=1,  (2) → clean=0
    Multi-class:  (2)→0  (1)→1  (0)→2
    """
    logger.info("Loading Davidson labeled_data  ← %s", path)
    df = pd.read_csv(path)

    text_col  = _pick_col(df, ["tweet", "text", "Text", "comment"])
    label_col = _pick_col(df, ["class", "label", "labels"])

    df = df.rename(columns={text_col: "text", label_col: "_c"})
    df["text"] = df["text"].astype(str).str.strip()
    df["_c"]   = pd.to_numeric(df["_c"], errors="coerce")
    df = df.dropna(subset=["text", "_c"])
    df["_c"] = df["_c"].astype(int)
    df = df[df["_c"].isin([0, 1, 2])]

    # Binary:        hate(0)->1  offensive(1)->1  neither(2)->0
    df["binary_label"]     = df["_c"].map({0: 1, 1: 1, 2: 0})
    # Multi-class:   hate(0)->2  offensive(1)->1  neither(2)->0
    df["multiclass_label"] = df["_c"].map({0: 2, 1: 1, 2: 0})
    df["source"] = "davidson"
    _log_stats(df, "Davidson")
    return df[["text", "binary_label", "multiclass_label", "source"]]


def load_aggression_dataset(path, clean_cap):
    """
    Wikipedia Aggression dataset (Wulczyn et al., 2017).
    Columns: Text, ed_label_0, ed_label_1, oh_label
      ed_label_0 = fraction rating NON-aggressive  (label 0)
      ed_label_1 = fraction rating AGGRESSIVE       (label 1)
      oh_label   = majority-vote label: 0=non-aggressive  1=aggressive
    Binary mapping: oh_label 0->0  1->1
    """
    logger.info("Loading Wikipedia Aggression  ← %s", path)
    df = pd.read_csv(path, low_memory=False)

    text_col = _pick_col(df, ["Text", "text", "comment", "Comment"])

    # Determine label column
    if "oh_label" in df.columns:
        lbl = "oh_label"
    elif "aggression" in df.columns:
        lbl = "aggression"
    else:
        # derive from ed_label_1
        df["_derived"] = (pd.to_numeric(df.get("ed_label_1", 0), errors="coerce").fillna(0) >= 0.5).astype(int)
        lbl = "_derived"

    df = df.rename(columns={text_col: "text", lbl: "_oh"})
    df["text"] = df["text"].astype(str).str.strip()
    df["_oh"]  = pd.to_numeric(df["_oh"], errors="coerce")
    df = df.dropna(subset=["text", "_oh"])
    df["_oh"] = df["_oh"].astype(int)
    df = df[df["_oh"].isin([0, 1])]

    # Drop borderline clean rows (ed_label_1 between 0.30 and 0.50)  →  noisy
    if "ed_label_1" in df.columns:
        agg_score = pd.to_numeric(df["ed_label_1"], errors="coerce").fillna(0.0)
        borderline = (df["_oh"] == 0) & (agg_score > 0.30)
        n_drop = borderline.sum()
        if n_drop:
            logger.info("  Dropping %d borderline non-aggressive rows", n_drop)
        df = df[~borderline].copy()

    # Cap clean samples so they don't swamp the corpus
    clean = df[df["_oh"] == 0]
    toxic = df[df["_oh"] == 1]
    if len(clean) > clean_cap:
        clean = clean.sample(clean_cap, random_state=42)
        logger.info("  Capped clean samples at %d (had %d)", clean_cap, len(df[df["_oh"] == 0]))
    df = pd.concat([clean, toxic], ignore_index=True)

    df["binary_label"]     = df["_oh"]
    df["multiclass_label"] = df["_oh"]  # only 0/1 available
    df["source"] = "aggression"
    _log_stats(df, "Aggression")
    return df[["text", "binary_label", "multiclass_label", "source"]]


def _pick_col(df, candidates):
    for c in candidates:
        if c in df.columns:
            return c
    raise ValueError(f"None of {candidates} found. Columns: {df.columns.tolist()}")


def _log_stats(df, name):
    n     = len(df)
    toxic = (df["binary_label"] == 1).sum()
    logger.info("  %-20s %7d rows  |  toxic=%d (%.1f%%)  clean=%d (%.1f%%)",
                name, n,
                toxic, 100 * toxic / max(n, 1),
                n - toxic, 100 * (n - toxic) / max(n, 1))


# ─────────────────────────────────────────────────────────
# Merge  &  clean
# ─────────────────────────────────────────────────────────

def merge_and_clean(frames):
    df     = pd.concat(frames, ignore_index=True)
    before = len(df)
    df     = df.drop_duplicates(subset="text")
    df     = df[df["text"].str.len() >= 4]
    df     = df.dropna(subset=["text", "binary_label", "multiclass_label"])
    df["binary_label"]     = df["binary_label"].astype(int)
    df["multiclass_label"] = df["multiclass_label"].astype(int)
    logger.info("Merged: %d  →  %d rows after dedup / length filter", before, len(df))
    return df.reset_index(drop=True)


# ─────────────────────────────────────────────────────────
# HF Dataset + tokenisation
# ─────────────────────────────────────────────────────────

def to_hf_dataset(df, label_col):
    return Dataset.from_dict({
        "text":   df["text"].tolist(),
        "labels": df[label_col].tolist(),
    })


def tokenize_ds(ds, tokenizer, max_len):
    def _tok(batch):
        return tokenizer(batch["text"], truncation=True, padding=False, max_length=max_len)
    return ds.map(_tok, batched=True)


# ─────────────────────────────────────────────────────────
# Metrics
# ─────────────────────────────────────────────────────────

def make_compute_metrics(num_labels, threshold):
    def compute_metrics(eval_pred):
        logits, labels = eval_pred
        if num_labels == 2:
            probs       = torch.softmax(torch.from_numpy(logits.astype(np.float32)), dim=-1).numpy()
            toxic_probs = probs[:, 1]
            preds       = (toxic_probs >= threshold).astype(int)
            f1_bin = f1_score(labels, preds, average="binary",   zero_division=0)
            f1_mac = f1_score(labels, preds, average="macro",    zero_division=0)
            try:
                auc = float(roc_auc_score(labels, toxic_probs))
            except Exception:
                auc = 0.0
            return {"f1_binary": round(f1_bin, 4),
                    "f1_macro":  round(f1_mac, 4),
                    "roc_auc":   round(auc,    4)}
        else:
            preds  = np.argmax(logits, axis=-1)
            f1_mac = f1_score(labels, preds, average="macro",    zero_division=0)
            f1_w   = f1_score(labels, preds, average="weighted", zero_division=0)
            return {"f1_macro":    round(f1_mac, 4),
                    "f1_weighted": round(f1_w,   4)}
    return compute_metrics


# ─────────────────────────────────────────────────────────
# Weighted Trainer
# ─────────────────────────────────────────────────────────

class WeightedTrainer(Trainer):
    def __init__(self, class_weights, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.class_weights = class_weights

    def compute_loss(self, model, inputs, return_outputs=False, **kwargs):
        labels  = inputs.pop("labels")
        outputs = model(**inputs)
        loss    = torch.nn.CrossEntropyLoss(
            weight=self.class_weights.to(outputs.logits.device)
        )(outputs.logits, labels)
        return (loss, outputs) if return_outputs else loss


# ─────────────────────────────────────────────────────────
# Main
# ─────────────────────────────────────────────────────────

def main():
    args = parse_args()
    os.makedirs(args.output_dir, exist_ok=True)

    label_map  = MULTICLASS_LABELS if args.multi_class else BINARY_LABELS
    label_col  = "multiclass_label" if args.multi_class else "binary_label"
    num_labels = len(label_map)

    # ── Load ──────────────────────────────────────────────
    frames = []
    p_comb = os.path.join(args.data_dir, "3DatasetsCombined.csv")
    p_dav  = os.path.join(args.data_dir, "labeled_data.csv")
    p_agg  = os.path.join(args.data_dir, "aggression_parsed_dataset.csv")

    if not args.skip_combined:
        if os.path.isfile(p_comb):     frames.append(load_combined_dataset(p_comb))
        else: logger.warning("MISSING: %s", p_comb)
    if not args.skip_labeled:
        if os.path.isfile(p_dav):      frames.append(load_davidson_dataset(p_dav))
        else: logger.warning("MISSING: %s", p_dav)
    if not args.skip_aggression:
        if os.path.isfile(p_agg):      frames.append(load_aggression_dataset(p_agg, args.aggression_clean_cap))
        else: logger.warning("MISSING: %s", p_agg)

    if not frames:
        raise RuntimeError("No datasets loaded. Check --data_dir.")

    df = merge_and_clean(frames)

    # Summary
    dist = df[label_col].value_counts().sort_index().to_dict()
    logger.info("=" * 56)
    logger.info("COMBINED DATASET: %d rows", len(df))
    for idx, name in label_map.items():
        logger.info("  class %d %-14s  %d  (%.1f%%)",
                    idx, name, dist.get(idx, 0),
                    100 * dist.get(idx, 0) / max(len(df), 1))
    logger.info("=" * 56)

    # ── Split ─────────────────────────────────────────────
    train_df, val_df = train_test_split(
        df, test_size=args.val_split,
        stratify=df[label_col], random_state=args.seed
    )
    logger.info("Train=%d  Val=%d", len(train_df), len(val_df))

    # ── Tokenise ──────────────────────────────────────────
    logger.info("Loading tokeniser: %s", args.model)
    tokenizer = AutoTokenizer.from_pretrained(args.model)

    train_ds = tokenize_ds(to_hf_dataset(train_df, label_col), tokenizer, args.max_len)
    val_ds   = tokenize_ds(to_hf_dataset(val_df,   label_col), tokenizer, args.max_len)

    # ── Model ─────────────────────────────────────────────
    id2label = {int(k): v for k, v in label_map.items()}
    label2id = {v: k for k, v in id2label.items()}

    model = AutoModelForSequenceClassification.from_pretrained(
        args.model,
        num_labels=num_labels,
        id2label=id2label,
        label2id=label2id,
        ignore_mismatched_sizes=True,
    )

    # ── Class weights ─────────────────────────────────────
    cw = compute_class_weight(
        "balanced",
        classes=np.arange(num_labels),
        y=train_df[label_col].values,
    )
    class_weights = torch.tensor(cw, dtype=torch.float32)
    logger.info("Class weights: %s",
                {id2label[i]: round(float(cw[i]), 3) for i in range(num_labels)})

    # ── Training args ─────────────────────────────────────
    use_fp16    = torch.cuda.is_available()
    best_metric = "roc_auc" if num_labels == 2 else "f1_macro"

    training_args = TrainingArguments(
        output_dir                  = args.output_dir,
        num_train_epochs            = args.epochs,
        per_device_train_batch_size = args.batch_size,
        per_device_eval_batch_size  = args.batch_size * 2,
        learning_rate               = args.lr,
        weight_decay                = args.weight_decay,
        warmup_ratio                = args.warmup_ratio,
        lr_scheduler_type           = "cosine",
        eval_strategy               = "epoch",
        save_strategy               = "epoch",
        load_best_model_at_end      = True,
        metric_for_best_model       = best_metric,
        greater_is_better           = True,
        logging_steps               = 200,
        fp16                        = use_fp16,
        dataloader_num_workers      = 0,
        report_to                   = "none",
        seed                        = args.seed,
        save_total_limit            = 2,
    )

    trainer = WeightedTrainer(
        class_weights    = class_weights,
        model            = model,
        args             = training_args,
        train_dataset    = train_ds,
        eval_dataset     = val_ds,
        processing_class = tokenizer,
        data_collator    = DataCollatorWithPadding(tokenizer),
        compute_metrics  = make_compute_metrics(num_labels, args.threshold),
    )

    # ── Train ─────────────────────────────────────────────
    logger.info("Training on %s  (fp16=%s) …", "GPU" if use_fp16 else "CPU", use_fp16)
    trainer.train()

    # ── Evaluate ──────────────────────────────────────────
    logger.info("Final evaluation on val set …")
    pred_out    = trainer.predict(val_ds)
    logits      = pred_out.predictions
    true_labels = val_df[label_col].values

    if num_labels == 2:
        probs       = torch.softmax(torch.from_numpy(logits.astype(np.float32)), dim=-1).numpy()
        toxic_probs = probs[:, 1]
        preds       = (toxic_probs >= args.threshold).astype(int)
        try:
            auc = float(roc_auc_score(true_labels, toxic_probs))
        except Exception:
            auc = 0.0
        logger.info("ROC-AUC=%.4f  F1(toxic)=%.4f",
                    auc, f1_score(true_labels, preds, pos_label=1, zero_division=0))
    else:
        preds = np.argmax(logits, axis=-1)
        auc   = 0.0
        logger.info("F1(macro)=%.4f",
                    f1_score(true_labels, preds, average="macro", zero_division=0))

    report = classification_report(
        true_labels, preds,
        target_names=[id2label[i] for i in range(num_labels)],
        output_dict=True, zero_division=0,
    )
    cm = confusion_matrix(true_labels, preds).tolist()
    logger.info("Confusion matrix:\n%s", np.array(cm))

    # Per-source breakdown on val set
    source_breakdown = {}
    for src in val_df["source"].unique():
        mask     = (val_df["source"] == src).values
        sub_true = true_labels[mask]
        sub_pred = preds[mask]
        source_breakdown[src] = {
            "n":       int(mask.sum()),
            "f1_macro": round(float(f1_score(sub_true, sub_pred,
                                              average="macro", zero_division=0)), 4),
        }

    eval_meta = {
        "mode":                  "multi_class" if args.multi_class else "binary",
        "threshold":             args.threshold,
        "roc_auc":               round(auc, 4),
        "confusion_matrix":      cm,
        "classification_report": report,
        "val_samples":           len(val_df),
        "source_breakdown":      source_breakdown,
        "label_distribution":    df[label_col].value_counts().sort_index().to_dict(),
    }
    eval_path = os.path.join(args.output_dir, "eval.json")
    with open(eval_path, "w") as f:
        json.dump(eval_meta, f, indent=2)
    logger.info("Eval saved → %s", eval_path)

    # ── Save model + card ─────────────────────────────────
    trainer.save_model(args.output_dir)
    tokenizer.save_pretrained(args.output_dir)

    model_card = {
        "base_model":            args.model,
        "task":                  "multi_class_toxicity" if args.multi_class else "binary_toxicity",
        "labels":                id2label,
        "num_labels":            num_labels,
        "recommended_threshold": args.threshold,
        "datasets_used": {
            "3DatasetsCombined":        not args.skip_combined,
            "labeled_data_davidson":    not args.skip_labeled,
            "aggression_parsed":        not args.skip_aggression,
        },
        "total_train_samples":   len(train_df),
        "total_val_samples":     len(val_df),
        "epochs":                args.epochs,
        "max_len":               args.max_len,
        "roc_auc":               round(auc, 4),
        "class_weights":         {id2label[i]: round(float(cw[i]), 4)
                                  for i in range(num_labels)},
    }
    with open(os.path.join(args.output_dir, "model_card.json"), "w") as f:
        json.dump(model_card, f, indent=2)

    logger.info("Model + tokeniser saved → %s", args.output_dir)
    logger.info("Training complete ✓")


if __name__ == "__main__":
    main()
