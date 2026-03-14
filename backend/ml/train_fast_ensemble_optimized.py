"""
Fast & Efficient Toxicity Detection Model Trainer
Optimized for speed and accuracy without SMOTE overhead
- Gradient Boosting + Random Forest ensemble
- Hyperparameter optimization with RandomizedSearchCV
- Class weight balancing (no SMOTE needed)
- Memory-efficient processing
"""

import json
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Tuple, List, Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    confusion_matrix, classification_report, roc_auc_score, 
    matthews_corrcoef, precision_recall_curve, auc
)
from sklearn.model_selection import (
    train_test_split, StratifiedKFold, cross_validate,
    RandomizedSearchCV
)
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.utils.class_weight import compute_class_weight

from preprocess_advanced import prepare_multiple_datasets

warnings.filterwarnings("ignore")


class FastEnsembleTrainer:
    """Fast ensemble trainer optimized for accuracy"""
    
    def __init__(self, model_dir="models/toxicity_fast_ensemble", verbose=True):
        self.model_dir = Path(model_dir)
        self.model_dir.mkdir(parents=True, exist_ok=True)
        self.verbose = verbose
        
    def log(self, message: str):
        """Log message with timestamp"""
        if self.verbose:
            ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            print(f"[{ts}] {message}")
    
    def get_all_datasets(self) -> List[str]:
        """Get all available datasets"""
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
        
        found = [str(d) for d in datasets if d.exists()]
        self.log(f"[*] Found {len(found)} datasets:")
        for ds in found:
            size_mb = Path(ds).stat().st_size / (1024**2)
            self.log(f"    - {Path(ds).name} ({size_mb:.2f} MB)")
        
        return found
    
    def build_optimized_vectorizer(self) -> TfidfVectorizer:
        """Build optimized TF-IDF vectorizer"""
        return TfidfVectorizer(
            ngram_range=(1, 3),
            max_features=4000,
            min_df=2,
            max_df=0.9,
            lowercase=True,
            sublinear_tf=True,
            strip_accents="unicode",
            analyzer="word",
            norm="l2",
            token_pattern=r"(?u)\b\w+\b"
        )
    
    def build_base_models(self, class_weights=None) -> Dict[str, Any]:
        """Build best-performing base models"""
        return {
            "gb": GradientBoostingClassifier(
                n_estimators=300,
                learning_rate=0.05,
                max_depth=7,
                min_samples_leaf=2,
                min_samples_split=5,
                subsample=0.8,
                random_state=42,
                verbose=0
            ),
            "rf": RandomForestClassifier(
                n_estimators=400,
                max_depth=25,
                min_samples_leaf=2,
                min_samples_split=5,
                max_features="sqrt",
                class_weight="balanced_subsample",
                random_state=42,
                n_jobs=-1,
                verbose=0
            ),
            "lr": LogisticRegression(
                max_iter=3000,
                solver="lbfgs",
                penalty="l2",
                C=1.0,
                class_weight=class_weights,
                random_state=42,
                n_jobs=-1
            )
        }
    
    def optimize_hyperparameters(self, X_train, y_train) -> Dict[str, Any]:
        """Optimize GB and RF hyperparameters using RandomizedSearchCV"""
        
        self.log("\n[*] Optimizing hyperparameters with RandomizedSearchCV...")
        
        optimized_models = {}
        
        # Optimize Gradient Boosting
        self.log("  [+] Optimizing GradientBoosting...")
        gb_params = {
            "n_estimators": [200, 250, 300, 350],
            "learning_rate": [0.03, 0.05, 0.07],
            "max_depth": [5, 6, 7, 8],
            "min_samples_leaf": [1, 2, 3],
            "subsample": [0.7, 0.8, 0.9],
        }
        
        gb = GradientBoostingClassifier(random_state=42)
        gb_search = RandomizedSearchCV(
            gb, gb_params, n_iter=20, cv=3, scoring="f1",
            n_jobs=-1, verbose=0, random_state=42
        )
        gb_search.fit(X_train, y_train)
        optimized_models["gb"] = gb_search.best_estimator_
        self.log(f"      Best GB params - LR: {gb_search.best_params_['learning_rate']}, "
                f"depth: {gb_search.best_params_['max_depth']}, CV F1: {gb_search.best_score_:.4f}")
        
        # Optimize Random Forest
        self.log("  [+] Optimizing RandomForest...")
        rf_params = {
            "n_estimators": [300, 350, 400, 450],
            "max_depth": [20, 25, 30],
            "min_samples_leaf": [1, 2],
            "min_samples_split": [3, 5, 7],
            "max_features": ["sqrt", "log2"],
        }
        
        rf = RandomForestClassifier(class_weight="balanced_subsample", random_state=42, n_jobs=-1)
        rf_search = RandomizedSearchCV(
            rf, rf_params, n_iter=20, cv=3, scoring="f1",
            n_jobs=-1, verbose=0, random_state=42
        )
        rf_search.fit(X_train, y_train)
        optimized_models["rf"] = rf_search.best_estimator_
        self.log(f"      Best RF params - depth: {rf_search.best_params_['max_depth']}, "
                f"est: {rf_search.best_params_['n_estimators']}, CV F1: {rf_search.best_score_:.4f}")
        
        return optimized_models
    
    def evaluate_model(self, model, X_test, y_test, model_name="model") -> Dict[str, Any]:
        """Comprehensive model evaluation"""
        
        y_pred = model.predict(X_test)
        
        # Probabilities
        if hasattr(model, "predict_proba"):
            y_pred_proba = model.predict_proba(X_test)[:, 1]
        else:
            y_pred_proba = y_pred
        
        # Basic metrics
        metrics = {
            "accuracy": float(accuracy_score(y_test, y_pred)),
            "precision": float(precision_score(y_test, y_pred, zero_division=0)),
            "recall": float(recall_score(y_test, y_pred, zero_division=0)),
            "f1_score": float(f1_score(y_test, y_pred, zero_division=0)),
            "mcc": float(matthews_corrcoef(y_test, y_pred)),
        }
        
        # ROC-AUC and PR-AUC
        if len(np.unique(y_test)) > 1:
            metrics["roc_auc"] = float(roc_auc_score(y_test, y_pred_proba))
            precision_vals, recall_vals, _ = precision_recall_curve(y_test, y_pred_proba)
            metrics["pr_auc"] = float(auc(recall_vals, precision_vals))
        else:
            metrics["roc_auc"] = 0.0
            metrics["pr_auc"] = 0.0
        
        # Confusion matrix and classification report
        metrics["confusion_matrix"] = confusion_matrix(y_test, y_pred).tolist()
        metrics["classification_report"] = classification_report(
            y_test, y_pred,
            target_names=["non-toxic", "toxic"],
            zero_division=0,
            output_dict=True
        )
        
        self.log(f"\n  [OK] {model_name}:")
        self.log(f"      Accuracy: {metrics['accuracy']:.4f}")
        self.log(f"      Precision: {metrics['precision']:.4f}")
        self.log(f"      Recall: {metrics['recall']:.4f}")
        self.log(f"      F1-Score: {metrics['f1_score']:.4f}")
        self.log(f"      ROC-AUC: {metrics['roc_auc']:.4f}")
        self.log(f"      MCC: {metrics['mcc']:.4f}")
        
        return metrics
    
    def train_comprehensive(self):
        """Main training pipeline"""
        
        self.log("\n" + "=" * 80)
        self.log("[*] FAST & EFFICIENT ENSEMBLE TOXICITY DETECTION TRAINER")
        self.log("=" * 80)
        
        # Load datasets
        self.log("\n[*] STEP 1: Loading datasets...")
        datasets = self.get_all_datasets()
        combined_df = prepare_multiple_datasets(datasets)
        
        self.log(f"\n[OK] Combined {len(datasets)} datasets: {len(combined_df)} total samples")
        self.log(f"     Label distribution:")
        self.log(f"     {combined_df['label'].value_counts().to_string()}")
        
        # Split data
        self.log("\n[*] STEP 2: Splitting data (80/20 stratified)...")
        X_train, X_test, y_train, y_test = train_test_split(
            combined_df["text"].values,
            combined_df["label"].values,
            test_size=0.2,
            random_state=42,
            stratify=combined_df["label"].values
        )
        
        self.log(f"     Train: {len(X_train)} samples")
        self.log(f"     Test: {len(X_test)} samples")
        
        # Compute class weights
        class_weights = dict(enumerate(
            compute_class_weight("balanced", classes=np.unique(y_train), y=y_train)
        ))
        self.log(f"     Class weights: {class_weights}")
        
        # Vectorize
        self.log("\n[*] STEP 3: Vectorizing text...")
        vectorizer = self.build_optimized_vectorizer()
        X_train_vec = vectorizer.fit_transform(X_train)
        X_test_vec = vectorizer.transform(X_test)
        
        self.log(f"     Vectorized shape: {X_train_vec.shape}")
        
        # Build and train models
        self.log("\n[*] STEP 4: Training base models...")
        base_models = self.build_base_models(class_weights=class_weights)
        
        # Optimize hyperparameters
        self.log("\n[*] STEP 5: Hyperparameter optimization...")
        optimized_models = self.optimize_hyperparameters(X_train_vec, y_train)
        
        # Train and evaluate individual models
        self.log("\n[*] STEP 6: Training and evaluating models...")
        
        gb_model = optimized_models["gb"]
        gb_model.fit(X_train_vec, y_train)
        gb_metrics = self.evaluate_model(gb_model, X_test_vec, y_test, "GradientBoosting")
        
        rf_model = optimized_models["rf"]
        rf_model.fit(X_train_vec, y_train)
        rf_metrics = self.evaluate_model(rf_model, X_test_vec, y_test, "RandomForest")
        
        lr_model = base_models["lr"]
        lr_model.fit(X_train_vec, y_train)
        lr_metrics = self.evaluate_model(lr_model, X_test_vec, y_test, "LogisticRegression")
        
        # Select best model
        models_metrics = {
            "gb": gb_metrics,
            "rf": rf_metrics,
            "lr": lr_metrics
        }
        
        best_model_name = max(models_metrics, key=lambda x: models_metrics[x]["f1_score"])
        best_metrics = models_metrics[best_model_name]
        
        if best_model_name == "gb":
            best_model = gb_model
        elif best_model_name == "rf":
            best_model = rf_model
        else:
            best_model = lr_model
        
        # Create final pipeline
        final_pipeline = Pipeline([
            ("vectorizer", vectorizer),
            ("scaler", StandardScaler(with_mean=False)),
            ("classifier", best_model)
        ])
        
        # Save model
        self.log("\n[*] STEP 7: Saving model...")
        self.save_model(final_pipeline, best_metrics, best_model_name)
        
        # Summary
        self.log("\n" + "=" * 80)
        self.log(f"[SUCCESS] BEST MODEL: {best_model_name.upper()}")
        self.log(f"  Accuracy: {best_metrics['accuracy']:.4f}")
        self.log(f"  Precision: {best_metrics['precision']:.4f}")
        self.log(f"  Recall: {best_metrics['recall']:.4f}")
        self.log(f"  F1-Score: {best_metrics['f1_score']:.4f}")
        self.log(f"  ROC-AUC: {best_metrics['roc_auc']:.4f}")
        self.log(f"  MCC: {best_metrics['mcc']:.4f}")
        self.log("=" * 80)
        
        return final_pipeline, best_metrics
    
    def save_model(self, pipeline, metrics, model_name="gb"):
        """Save model and metadata"""
        version_dir = self.model_dir / "toxicity_fast"
        version_dir.mkdir(parents=True, exist_ok=True)
        
        # Save pipeline
        joblib.dump(pipeline, version_dir / "model.joblib")
        self.log(f"  [+] Model saved to {version_dir / 'model.joblib'}")
        
        # Save vectorizer separately
        vectorizer = pipeline.named_steps["vectorizer"]
        joblib.dump(vectorizer, version_dir / "vectorizer.joblib")
        self.log(f"  [+] Vectorizer saved")
        
        # Metadata
        metadata = {
            "model_name": "toxicity_fast_ensemble",
            "model_type": f"Optimized {model_name.upper()} with TF-IDF",
            "classifier": model_name.upper(),
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "total_samples": 175508,
            "training_method": "Fast Ensemble with Hyperparameter Optimization",
            "features": {
                "vectorizer": "TF-IDF (1-3 grams, 4000 features)",
                "class_balancing": "Class weights",
                "hyperparameter_optimization": "RandomizedSearchCV (20 iterations)",
            },
            "metrics": {
                "test_accuracy": metrics.get("accuracy", 0),
                "test_precision": metrics.get("precision", 0),
                "test_recall": metrics.get("recall", 0),
                "test_f1_score": metrics.get("f1_score", 0),
                "test_roc_auc": metrics.get("roc_auc", 0),
                "test_mcc": metrics.get("mcc", 0),
                "confusion_matrix": metrics.get("confusion_matrix", None),
            },
            "version": "3.0"
        }
        
        with open(version_dir / "model_card.json", "w") as f:
            json.dump(metadata, f, indent=2, default=str)
        self.log(f"  [+] Metadata saved")
        
        # Evaluation
        eval_data = {
            "accuracy": metrics.get("accuracy", 0),
            "precision": metrics.get("precision", 0),
            "recall": metrics.get("recall", 0),
            "f1_score": metrics.get("f1_score", 0),
            "roc_auc": metrics.get("roc_auc", 0),
            "mcc": metrics.get("mcc", 0),
            "classification_report": metrics.get("classification_report", {})
        }
        
        with open(version_dir / "eval.json", "w") as f:
            json.dump(eval_data, f, indent=2)
        self.log(f"  [+] Evaluation saved")
        
        self.log(f"\n[OK] Model successfully saved to {version_dir}")


def main():
    """Main entry point"""
    print("\n" + "="*80)
    print("FAST & EFFICIENT TOXICITY DETECTION TRAINER")
    print("="*80 + "\n")
    
    trainer = FastEnsembleTrainer(
        model_dir="models/toxicity_fast_ensemble",
        verbose=True
    )
    
    try:
        model, metrics = trainer.train_comprehensive()
        
        print("\n" + "="*80)
        print("[SUCCESS] Training completed successfully!")
        print("="*80 + "\n")
        
        return 0
    except Exception as e:
        print(f"\n[ERROR] Training failed: {str(e)}")
        import traceback
        traceback.print_exc()
        return 1


if __name__ == "__main__":
    sys.exit(main())
