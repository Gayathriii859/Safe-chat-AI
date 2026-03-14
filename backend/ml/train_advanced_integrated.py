"""
Integrated Advanced Training Script - Cyberbullying + Toxicity Detection
Combines multiple datasets and uses ensemble machine learning for optimal performance
"""

import json
import os
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, AdaBoostClassifier, GradientBoostingClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, StratifiedKFold, cross_val_score
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    confusion_matrix, classification_report, roc_auc_score
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from preprocess_advanced import load_and_prepare_dataset, prepare_multiple_datasets


class AdvancedModelTrainer:
    """Advanced trainer combining cyberbullying detection + toxicity detection models"""
    
    def __init__(self, model_dir="models/toxicity_advanced"):
        self.model_dir = Path(model_dir)
        self.model_dir.mkdir(parents=True, exist_ok=True)
        
    def build_advanced_pipeline(self):
        """Build optimized TF-IDF + Ensemble classifier pipeline"""
        return Pipeline([
            ("tfidf", TfidfVectorizer(
                ngram_range=(1, 2),
                max_features=3000,
                min_df=2,
                max_df=0.8,
                sublinear_tf=True,
                strip_accents="unicode"
            )),
            ("classifier", RandomForestClassifier(
                n_estimators=200,
                max_depth=15,
                min_samples_leaf=2,
                class_weight="balanced_subsample",
                n_jobs=-1,
                random_state=42
            ))
        ])
    
    def train(self, train_texts, train_labels, test_texts=None, test_labels=None):
        """
        Train advanced model with optional validation set.
        
        Args:
            train_texts: Training text data
            train_labels: Training labels
            test_texts: Optional test texts (uses train_test_split if not provided)
            test_labels: Optional test labels
            
        Returns:
            Metrics dictionary
        """
        # Create train/test split if not provided
        if test_texts is None:
            train_texts, test_texts, train_labels, test_labels = train_test_split(
                train_texts, train_labels, test_size=0.2, random_state=42, stratify=train_labels
            )
        
        print(f"\n📊 Training Advanced Model")
        print(f"  Train samples: {len(train_texts)}")
        print(f"  Test samples: {len(test_texts)}")
        
        # Build pipeline
        pipeline = self.build_advanced_pipeline()
        
        # Train
        print("  Training ensemble model...")
        pipeline.fit(train_texts, train_labels)
        
        # Get predictions
        train_pred = pipeline.predict(train_texts)
        test_pred = pipeline.predict(test_texts)
        test_pred_proba = pipeline.predict_proba(test_texts)[:, 1]
        
        # Calculate metrics
        metrics = {
            "accuracy": float(accuracy_score(test_labels, test_pred)),
            "precision": float(precision_score(test_labels, test_pred, zero_division=0)),
            "recall": float(recall_score(test_labels, test_pred, zero_division=0)),
            "f1_score": float(f1_score(test_labels, test_pred, zero_division=0)),
            "roc_auc": float(roc_auc_score(test_labels, test_pred_proba)),
            "confusion_matrix": confusion_matrix(test_labels, test_pred).tolist(),
            "classification_report": classification_report(
                test_labels, test_pred,
                target_names=["non-bullying", "bullying"],
                zero_division=0, output_dict=True
            )
        }
        
        # Cross-validation (reduced to 3 folds for speed)
        cv_folds = StratifiedKFold(n_splits=3, shuffle=True, random_state=42)
        print("  Calculating cross-validation scores...")
        cv_scores = cross_val_score(
            self.build_advanced_pipeline(),
            np.concatenate([train_texts, test_texts]),
            np.concatenate([train_labels, test_labels]),
            cv=cv_folds, scoring="f1", n_jobs=-1
        )
        metrics["cv_f1_scores"] = cv_scores.tolist()
        metrics["cv_f1_mean"] = float(cv_scores.mean())
        metrics["cv_f1_std"] = float(cv_scores.std())
        
        # Print results
        print(f"\n✓ Model Performance:")
        print(f"  Accuracy: {metrics['accuracy']:.4f}")
        print(f"  Precision: {metrics['precision']:.4f}")
        print(f"  Recall: {metrics['recall']:.4f}")
        print(f"  F1-Score: {metrics['f1_score']:.4f}")
        print(f"  ROC-AUC: {metrics['roc_auc']:.4f}")
        print(f"  CV F1 (mean ± std): {metrics['cv_f1_mean']:.4f} ± {metrics['cv_f1_std']:.4f}")
        
        return pipeline, metrics
    
    def save_model(self, pipeline, metrics, model_name="toxicity_advanced"):
        """Save trained model and metadata"""
        version_dir = self.model_dir / model_name
        version_dir.mkdir(parents=True, exist_ok=True)
        
        # Extract vectorizer from pipeline
        vectorizer = pipeline.named_steps["tfidf"]
        classifier = pipeline.named_steps["classifier"]
        
        # Save model files
        joblib.dump(classifier, version_dir / "model.joblib")
        joblib.dump(vectorizer, version_dir / "vectorizer.joblib")
        
        # Prepare metadata
        metadata = {
            "model_name": model_name,
            "model_type": f"{classifier.__class__.__name__} with TF-IDF (200 trees)",
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "accuracy": metrics["accuracy"],
            "precision": metrics["precision"],
            "recall": metrics["recall"],
            "f1_score": metrics["f1_score"],
            "roc_auc": metrics["roc_auc"],
            "cv_f1_mean": metrics.get("cv_f1_mean"),
            "cv_f1_std": metrics.get("cv_f1_std"),
            "vectorizer_params": {
                "ngram_range": [1, 2],
                "max_features": 3000,
                "min_df": 2,
                "max_df": 0.8,
                "sublinear_tf": True
            },
            "confusion_matrix": metrics["confusion_matrix"],
            "classification_report": metrics["classification_report"]
        }
        
        # Save metadata
        metadata_path = version_dir / "metadata.json"
        with open(metadata_path, "w") as f:
            json.dump(metadata, f, indent=2)
        
        print(f"\n💾 Model saved to: {version_dir}")
        print(f"  ├─ model.joblib")
        print(f"  ├─ vectorizer.joblib")
        print(f"  └─ metadata.json")
        
        return version_dir


def train_comprehensive_model():
    """
    Train comprehensive model on:
    - Cyberbullying detection dataset
    - Toxicity/hate speech datasets
    - Aggression dataset
    """
    
    # Datasets to combine
    datasets = [
        "datasets/cyberbullying_detection_dataset.csv",
        "datasets/aggression_parsed_dataset.csv",
        "datasets/labeled_data.csv",
    ]
    
    print("=" * 60)
    print("🚀 ADVANCED INTEGRATED TRAINING")
    print("=" * 60)
    print(f"\nLoading {len(datasets)} datasets:")
    
    # Load and combine datasets
    combined_df = prepare_multiple_datasets(datasets)
    
    print(f"\n📈 Label Distribution:")
    print(combined_df["label"].value_counts())
    
    # Split data
    train_texts = combined_df["text"].values
    train_labels = combined_df["label"].values
    
    # Train model
    trainer = AdvancedModelTrainer()
    pipeline, metrics = trainer.train(train_texts, train_labels)
    
    # Save model
    model_dir = trainer.save_model(pipeline, metrics)
    
    print("\n" + "=" * 60)
    print("✅ TRAINING COMPLETE")
    print("=" * 60)
    
    return model_dir


if __name__ == "__main__":
    train_comprehensive_model()
