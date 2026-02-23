"""
prepare_datasets.py
===================
Validates, merges and previews all three datasets WITHOUT training.
Run this first to verify the data pipeline is working correctly.

  python prepare_datasets.py --data_dir backend/ml/datasets
"""

import argparse
import os
import sys

import pandas as pd


# ── helpers ──────────────────────────────────────────────────────────────────

def _pick(df, candidates):
    for c in candidates:
        if c in df.columns:
            return c
    raise ValueError(f"None of {candidates} found in columns {df.columns.tolist()}")


def load_combined(path):
    df = pd.read_csv(path)
    tc = _pick(df, ["text", "Text", "tweet", "comment"])
    lc = _pick(df, ["class", "label", "labels"])
    df = df[[tc, lc]].rename(columns={tc: "text", lc: "class"})
    df["text"]   = df["text"].astype(str).str.strip()
    df["class"]  = pd.to_numeric(df["class"], errors="coerce")
    df = df.dropna().copy()
    df["class"]  = df["class"].astype(int)
    df = df[df["class"].isin([0, 1])]
    df["binary"] = df["class"]
    df["source"] = "combined"
    return df[["text", "binary", "source"]]


def load_davidson(path):
    df = pd.read_csv(path)
    tc = _pick(df, ["tweet", "text", "Text", "comment"])
    lc = _pick(df, ["class", "label", "labels"])
    df = df[[tc, lc]].rename(columns={tc: "text", lc: "class"})
    df["text"]  = df["text"].astype(str).str.strip()
    df["class"] = pd.to_numeric(df["class"], errors="coerce")
    df = df.dropna().copy()
    df["class"] = df["class"].astype(int)
    df = df[df["class"].isin([0, 1, 2])]
    # Binary: neither(2)->0,  hate(0) or offensive(1) -> 1
    df["binary"] = df["class"].map({0: 1, 1: 1, 2: 0})
    df["source"] = "davidson"
    return df[["text", "binary", "source"]]


def load_aggression(path, clean_cap=30000):
    df = pd.read_csv(path, low_memory=False)
    tc = _pick(df, ["Text", "text", "comment", "Comment"])

    if "oh_label" in df.columns:
        lc = "oh_label"
    elif "aggression" in df.columns:
        lc = "aggression"
    else:
        df["_d"] = (pd.to_numeric(df.get("ed_label_1", 0), errors="coerce")
                    .fillna(0) >= 0.5).astype(int)
        lc = "_d"

    df = df[[tc, lc]].rename(columns={tc: "text", lc: "oh"})
    df["text"] = df["text"].astype(str).str.strip()
    df["oh"]   = pd.to_numeric(df["oh"], errors="coerce")
    df = df.dropna().copy()
    df["oh"] = df["oh"].astype(int)
    df = df[df["oh"].isin([0, 1])]

    # Cap clean
    clean = df[df["oh"] == 0].sample(min(clean_cap, (df["oh"] == 0).sum()), random_state=42)
    toxic = df[df["oh"] == 1]
    df = pd.concat([clean, toxic], ignore_index=True)

    df["binary"] = df["oh"]
    df["source"] = "aggression"
    return df[["text", "binary", "source"]]


def merge(frames):
    df = pd.concat(frames, ignore_index=True)
    df = df.drop_duplicates(subset="text")
    df = df[df["text"].str.len() >= 4]
    df = df.dropna(subset=["text", "binary"])
    df["binary"] = df["binary"].astype(int)
    return df.reset_index(drop=True)


# ── main ─────────────────────────────────────────────────────────────────────

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data_dir", default="backend/ml/datasets")
    ap.add_argument("--aggression_clean_cap", type=int, default=30000)
    args = ap.parse_args()

    print("\n" + "=" * 60)
    print("SafeChat-AI  –  Dataset validation")
    print("=" * 60)

    frames = []
    checks = [
        ("3DatasetsCombined.csv", load_combined),
        ("labeled_data.csv",      load_davidson),
        ("aggression_parsed_dataset.csv",
         lambda p: load_aggression(p, args.aggression_clean_cap)),
    ]

    for fname, loader in checks:
        fpath = os.path.join(args.data_dir, fname)
        if not os.path.isfile(fpath):
            print(f"\n  [MISSING] {fpath}")
            continue
        try:
            df = loader(fpath)
            toxic = (df["binary"] == 1).sum()
            clean = (df["binary"] == 0).sum()
            print(f"\n  [OK] {fname}")
            print(f"       rows={len(df):>7}  toxic={toxic:>6} ({100*toxic/max(len(df),1):.1f}%)  "
                  f"clean={clean:>6} ({100*clean/max(len(df),1):.1f}%)")
            print(f"       sample toxic : {df[df['binary']==1]['text'].iloc[0][:80]!r}")
            print(f"       sample clean : {df[df['binary']==0]['text'].iloc[0][:80]!r}")
            frames.append(df)
        except Exception as e:
            print(f"\n  [ERROR] {fname}: {e}")
            import traceback; traceback.print_exc()

    if not frames:
        print("\nNo datasets loaded. Stopping.")
        sys.exit(1)

    merged = merge(frames)
    toxic  = (merged["binary"] == 1).sum()
    clean  = (merged["binary"] == 0).sum()

    print("\n" + "-" * 60)
    print(f"MERGED  rows={len(merged)}  toxic={toxic} ({100*toxic/len(merged):.1f}%)  "
          f"clean={clean} ({100*clean/len(merged):.1f}%)")
    print("\nSource breakdown:")
    for src, grp in merged.groupby("source"):
        t = (grp["binary"] == 1).sum()
        print(f"  {src:<20}  {len(grp):>7}  toxic={t:>6}")

    print("\n[ALL OK] Ready to train. Run:")
    print("  python train_on_combined_dataset.py \\")
    print("    --data_dir", args.data_dir)
    print("    --output_dir backend/ml/models/toxicity-v2 \\")
    print("    --epochs 3 --batch_size 32")
    print("=" * 60 + "\n")


if __name__ == "__main__":
    main()
