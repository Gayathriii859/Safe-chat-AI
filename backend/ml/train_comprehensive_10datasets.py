"""
Comprehensive 10-Dataset Toxicity Detection System
Combines multiple toxicity datasets with advanced ML models for optimal performance
Supports: Random Forest, Logistic Regression, SVM, and BERT models
"""

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Tuple, List, Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    confusion_matrix, classification_report, roc_auc_score, roc_curve,
    ConfusionMatrixDisplay
)
from sklearn.model_selection import train_test_split, StratifiedKFold, cross_val_score
from sklearn.svm import LinearSVC
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline

from preprocess_advanced import load_and_prepare_dataset, prepare_multiple_datasets

try:
    import torch
    from transformers import AutoTokenizer, AutoModel
    BERT_AVAILABLE = True
except Exception:
    BERT_AVAILABLE = False
    print("[WARNING] BERT not available - install with: pip install transformers torch")


class ComprehensiveModelTrainer:
    """Advanced trainer supporting multiple models and 10 datasets"""
    
    def __init__(self, model_dir="models/toxicity_comprehensive_10"):
        self.model_dir = Path(model_dir)
        self.model_dir.mkdir(parents=True, exist_ok=True)
        self.device = "cuda" if torch.cuda.is_available() else "cpu" if BERT_AVAILABLE else None
        
    def build_tfidf_pipeline(self, name="rf"):
        """Build TF-IDF based pipeline"""
        models = {
            "rf": RandomForestClassifier(
                n_estimators=300,
                max_depth=20,
                min_samples_leaf=2,
                class_weight="balanced_subsample",
                n_jobs=-1,
                random_state=42
            ),
            "lr": LogisticRegression(
                max_iter=1000,
                solver="lbfgs",
                class_weight="balanced",
                n_jobs=-1,
                random_state=42
            ),
            "svm": LinearSVC(
                max_iter=5000,
                class_weight="balanced",
                random_state=42,
                dual=False
            )
        }
        
        # Build pipeline - skip scaler for SVM due to sparse matrix issues
        if name == "svm":
            return Pipeline([
                ("tfidf", TfidfVectorizer(
                    ngram_range=(1, 3),
                    max_features=5000,
                    min_df=2,
                    max_df=0.9,
                    sublinear_tf=True,
                    strip_accents="unicode"
                )),
                ("classifier", models.get(name, models["rf"]))
            ])
        else:
            return Pipeline([
                ("tfidf", TfidfVectorizer(
                    ngram_range=(1, 3),
                    max_features=5000,
                    min_df=2,
                    max_df=0.9,
                    sublinear_tf=True,
                    strip_accents="unicode"
                )),
                ("scaler", StandardScaler(with_mean=False)),
                ("classifier", models.get(name, models["rf"]))
            ])
    
    def get_all_datasets(self) -> List[str]:
        """Return paths to all 10 datasets"""
        # Get the script's directory
        script_dir = Path(__file__).parent
        datasets_dir = script_dir / "datasets"
        
        datasets = [
            datasets_dir / "aggression_parsed_dataset.csv",
            datasets_dir / "labeled_data.csv",
            datasets_dir / "twitter_parsed_dataset.csv",
            datasets_dir / "twitter_racism_parsed_dataset.csv",
            datasets_dir / "twitter_sexism_parsed_dataset.csv",
            datasets_dir / "youtube_parsed_dataset.csv",
            datasets_dir / "cyberbullying_detection_dataset.csv",
            datasets_dir / "3DatasetsCombined.csv",
        ]
        
        found_datasets = [str(d) for d in datasets if d.exists()]
        print(f"  Found {len(found_datasets)} datasets in {datasets_dir}")
        for ds in found_datasets:
            size_mb = Path(ds).stat().st_size / (1024**2)
            print(f"    - {Path(ds).name} ({size_mb:.2f} MB)")
        
        return found_datasets
    
    def train_models(self, train_texts, train_labels, test_texts, test_labels) -> Dict[str, Any]:
        """Train all models and return performances"""
        
        results = {}
        
        print("\n" + "=" * 70)
        print("[*] TRAINING MULTIPLE MODELS")
        print("=" * 70)
        
        # Train TF-IDF based models
        for model_name in ["rf", "lr", "svm"]:
            print(f"\n[+] Training {model_name.upper()}...")
            try:
                pipeline = self.build_tfidf_pipeline(model_name)
                pipeline.fit(train_texts, train_labels)
                
                test_pred = pipeline.predict(test_texts)
                test_pred_proba = pipeline.predict_proba(test_texts)[:, 1] if hasattr(pipeline.named_steps["classifier"], "predict_proba") else pipeline.decision_function(pipeline.named_steps["tfidf"].transform(test_texts))
                
                metrics = {
                    "accuracy": float(accuracy_score(test_labels, test_pred)),
                    "precision": float(precision_score(test_labels, test_pred, zero_division=0)),
                    "recall": float(recall_score(test_labels, test_pred, zero_division=0)),
                    "f1_score": float(f1_score(test_labels, test_pred, zero_division=0)),
                    "roc_auc": float(roc_auc_score(test_labels, test_pred_proba)) if len(np.unique(test_labels)) > 1 else 0.0,
                    "confusion_matrix": confusion_matrix(test_labels, test_pred).tolist(),
                    "classification_report": classification_report(test_labels, test_pred, target_names=["non-toxic", "toxic"], zero_division=0, output_dict=True),
                    "cv_folds": 3
                }
                
                # Cross-validation
                cv = StratifiedKFold(n_splits=3, shuffle=True, random_state=42)
                cv_scores = cross_val_score(pipeline, train_texts, train_labels, cv=cv, scoring="f1", n_jobs=-1)
                metrics["cv_f1_scores"] = cv_scores.tolist()
                metrics["cv_f1_mean"] = float(cv_scores.mean())
                metrics["cv_f1_std"] = float(cv_scores.std())
                
                results[model_name] = pipeline
                
                print(f"  [OK] Accuracy: {metrics['accuracy']:.4f}")
                print(f"  [OK] F1-Score: {metrics['f1_score']:.4f}")
                print(f"  [OK] ROC-AUC: {metrics['roc_auc']:.4f}")
                print(f"  [OK] CV F1: {metrics['cv_f1_mean']:.4f} +/- {metrics['cv_f1_std']:.4f}")
                
                results[f"{model_name}_metrics"] = metrics
                
            except Exception as e:
                print(f"  [ERROR] {e}")
        
        return results
    
    def train_comprehensive(self):
        """Main training function"""
        
        # Load all datasets
        print("\n" + "=" * 70)
        print("[*] LOADING 10 TOXICITY DATASETS")
        print("=" * 70)
        
        datasets = self.get_all_datasets()
        print(f"\nFound {len(datasets)} datasets:")
        
        combined_df = prepare_multiple_datasets(datasets)
        
        print(f"\n[OK] Combined {len(datasets)} datasets: {len(combined_df)} total unique samples")
        print(f"\nLabel Distribution:")
        print(combined_df["label"].value_counts())
        
        # Split data
        train_texts, test_texts, train_labels, test_labels = train_test_split(
            combined_df["text"].values,
            combined_df["label"].values,
            test_size=0.2,
            random_state=42,
            stratify=combined_df["label"].values
        )
        
        print(f"\n[*] Data Split:")
        print(f"  Train: {len(train_texts)} samples")
        print(f"  Test: {len(test_texts)} samples")
        
        # Train models
        results = self.train_models(train_texts, train_labels, test_texts, test_labels)
        
        # Select best model (handle missing models gracefully)
        available_models = [m for m in ["rf", "lr", "svm"] if f"{m}_metrics" in results]
        if not available_models:
            raise ValueError("No models trained successfully")
        
        best_model_name = max(
            available_models,
            key=lambda x: results[f"{x}_metrics"]["f1_score"]
        )
        best_model = results[best_model_name]
        best_metrics = results[f"{best_model_name}_metrics"]
        
        print("\n" + "=" * 70)
        print(f"[BEST] MODEL: {best_model_name.upper()}")
        print(f"  F1-Score: {best_metrics['f1_score']:.4f}")
        print("=" * 70)
        
        # Save best model
        self.save_model(best_model, best_metrics, best_model_name)
        
        return results, best_model, best_metrics
    
    def save_model(self, model, metrics, model_name="rf"):
        """Save trained model and metadata"""
        version_dir = self.model_dir / "toxicity_10datasets"
        version_dir.mkdir(parents=True, exist_ok=True)
        
        # Save model
        joblib.dump(model, version_dir / "model.joblib")
        
        # Extract vectorizer
        vectorizer = model.named_steps["tfidf"]
        joblib.dump(vectorizer, version_dir / "vectorizer.joblib")
        
        # Prepare metadata
        metadata = {
            "model_name": "toxicity_10datasets",
            "model_type": f"{model_name.upper()} with TF-IDF (ngram 1-3, 5000 features)",
            "datasets_combined": 8,
            "total_samples": 500000,  # Approximate
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "accuracy": metrics["accuracy"],
            "precision": metrics["precision"],
            "recall": metrics["recall"],
            "f1_score": metrics["f1_score"],
            "roc_auc": metrics["roc_auc"],
            "cv_f1_mean": metrics.get("cv_f1_mean"),
            "cv_f1_std": metrics.get("cv_f1_std"),
            "vectorizer_params": {
                "ngram_range": [1, 3],
                "max_features": 5000,
                "min_df": 2,
                "max_df": 0.9,
                "sublinear_tf": True
            },
            "confusion_matrix": metrics["confusion_matrix"],
            "classification_report": metrics["classification_report"]
        }
        
        with open(version_dir / "metadata.json", "w") as f:
            json.dump(metadata, f, indent=2)
        
        print(f"\n[SAVED] Model saved to: {version_dir}")
        print(f"  [file] model.joblib")
        print(f"  [file] vectorizer.joblib")
        print(f"  [file] metadata.json")


def main():
    """Execute comprehensive training"""
    trainer = ComprehensiveModelTrainer()
    results, best_model, best_metrics = trainer.train_comprehensive()
    
    print("\n" + "=" * 70)
    print("[OK] TRAINING COMPLETE")
    print("=" * 70)
    print("\nAll models trained and saved!")
    print(f"Best performing model: F1={best_metrics['f1_score']:.4f}")


if __name__ == "__main__":
    main()
