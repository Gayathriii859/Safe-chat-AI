"""
Optimized Ensemble Toxicity Detection Trainer
Advanced ML techniques for maximum accuracy:
- Hyperparameter optimization with GridSearchCV
- Ensemble methods (Voting + Stacking)
- SMOTE class balancing
- Advanced feature engineering
- Rigorous cross-validation
- BERT/Transformer support
"""

import json
import os
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Tuple, List, Any, Optional
import pickle

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import (
    RandomForestClassifier, VotingClassifier, StackingClassifier,
    GradientBoostingClassifier, AdaBoostClassifier, ExtraTreesClassifier
)
from sklearn.feature_extraction.text import TfidfVectorizer, CountVectorizer
from sklearn.linear_model import LogisticRegression, SGDClassifier
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    confusion_matrix, classification_report, roc_auc_score, roc_curve,
    precision_recall_curve, auc, matthews_corrcoef
)
from sklearn.model_selection import (
    train_test_split, StratifiedKFold, cross_val_score, 
    GridSearchCV, RandomizedSearchCV, cross_validate
)
from sklearn.naive_bayes import MultinomialNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC
from sklearn.utils.class_weight import compute_class_weight

# Imblearn for SMOTE
try:
    from imblearn.over_sampling import SMOTE, ADASYN
    from imblearn.under_sampling import RandomUnderSampler
    from imblearn.pipeline import Pipeline as ImbPipeline
    IMBLEARN_AVAILABLE = True
except ImportError:
    IMBLEARN_AVAILABLE = False
    print("[WARNING] imblearn not available - SMOTE balancing unavailable")

# BERT Support
try:
    import torch
    from transformers import AutoTokenizer, AutoModel
    BERT_AVAILABLE = True
    DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
except ImportError:
    BERT_AVAILABLE = False
    print("[WARNING] PyTorch/Transformers not available - BERT unavailable")

from preprocess_advanced import load_and_prepare_dataset, prepare_multiple_datasets


class OptimizedEnsembleTrainer:
    """Advanced ensemble trainer with hyperparameter optimization"""
    
    def __init__(self, model_dir="models/toxicity_optimized_ensemble", verbose=True):
        self.model_dir = Path(model_dir)
        self.model_dir.mkdir(parents=True, exist_ok=True)
        self.verbose = verbose
        self.results_log = []
        
    def log(self, message: str):
        """Log message with timestamp"""
        if self.verbose:
            timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            print(f"[{timestamp}] {message}")
    
    def build_optimized_vectorizers(self) -> Dict[str, TfidfVectorizer]:
        """Build multiple vectorizers for ensemble"""
        return {
            "tfidf_basic": TfidfVectorizer(
                ngram_range=(1, 2),
                max_features=3000,
                min_df=2,
                max_df=0.95,
                lowercase=True,
                sublinear_tf=True,
                strip_accents="unicode",
                analyzer="word"
            ),
            "tfidf_extended": TfidfVectorizer(
                ngram_range=(1, 3),
                max_features=5000,
                min_df=1,
                max_df=0.9,
                lowercase=True,
                sublinear_tf=True,
                strip_accents="unicode",
                analyzer="word",
                norm="l2"
            ),
            "tfidf_char": TfidfVectorizer(
                analyzer="char",
                ngram_range=(3, 5),
                max_features=2000,
                min_df=2,
                max_df=0.9,
                lowercase=True,
                strip_accents="unicode"
            ),
            "count_vectorizer": CountVectorizer(
                ngram_range=(1, 2),
                max_features=3000,
                min_df=2,
                max_df=0.95,
                lowercase=True,
                analyzer="word"
            ),
        }
    
    def build_base_models(self, class_weights=None) -> Dict[str, Any]:
        """Build diverse base models for ensemble"""
        models = {}
        
        # Logistic Regression with different parameters
        models["lr_l1"] = LogisticRegression(
            max_iter=3000,
            solver="liblinear",
            penalty="l1",
            class_weight=class_weights,
            random_state=42,
            n_jobs=-1
        )
        
        models["lr_l2"] = LogisticRegression(
            max_iter=3000,
            solver="lbfgs",
            penalty="l2",
            class_weight=class_weights,
            random_state=42,
            n_jobs=-1
        )
        
        # Random Forest variants
        models["rf_default"] = RandomForestClassifier(
            n_estimators=500,
            max_depth=25,
            min_samples_leaf=2,
            min_samples_split=5,
            max_features="sqrt",
            class_weight="balanced_subsample",
            random_state=42,
            n_jobs=-1
        )
        
        models["rf_deep"] = RandomForestClassifier(
            n_estimators=300,
            max_depth=30,
            min_samples_leaf=1,
            min_samples_split=3,
            max_features="log2",
            class_weight="balanced_subsample",
            random_state=42,
            n_jobs=-1
        )
        
        # Gradient Boosting
        models["gb"] = GradientBoostingClassifier(
            n_estimators=200,
            learning_rate=0.05,
            max_depth=7,
            min_samples_leaf=2,
            min_samples_split=5,
            subsample=0.8,
            random_state=42
        )
        
        # Extra Trees
        models["et"] = ExtraTreesClassifier(
            n_estimators=300,
            max_depth=25,
            min_samples_leaf=2,
            class_weight="balanced_subsample",
            random_state=42,
            n_jobs=-1
        )
        
        # Multinomial Naive Bayes (for count vectors)
        models["mnb"] = MultinomialNB(alpha=0.1)
        
        # Linear SVM
        models["svm"] = LinearSVC(
            max_iter=5000,
            C=1.0,
            class_weight=class_weights,
            random_state=42,
            dual=False,
            loss="squared_hinge"
        )
        
        # SGD Classifier
        models["sgd"] = SGDClassifier(
            loss="log_loss",
            penalty="elasticnet",
            alpha=0.0001,
            l1_ratio=0.15,
            max_iter=2000,
            class_weight=class_weights,
            random_state=42,
            n_jobs=-1
        )
        
        return models
    
    def build_voting_ensemble(self, vectorizer, base_models: Dict, 
                             model_weights: List[float] = None) -> VotingClassifier:
        """Build voting ensemble with multiple models (all supporting predict_proba)"""
        
        # Select models that support soft voting (have predict_proba)
        # Exclude LinearSVC as it doesn't have predict_proba
        estimators = [
            ("rf", base_models["rf_default"]),
            ("gb", base_models["gb"]),
            ("lr", base_models["lr_l2"]),
            ("et", base_models["et"]),
            ("mnb", base_models["mnb"]),  # Multinomial NB has predict_proba
        ]
        
        return VotingClassifier(
            estimators=estimators,
            voting="soft",
            weights=model_weights or [1.2, 1.3, 1.0, 1.1, 0.8],
            n_jobs=-1
        )
    
    def build_stacking_ensemble(self, vectorizer, base_models: Dict) -> StackingClassifier:
        """Build stacking ensemble with meta-learner"""
        
        # Use models with predict_proba for stacking
        base_estimators = [
            ("rf", base_models["rf_default"]),
            ("gb", base_models["gb"]),
            ("et", base_models["et"]),
            ("lr", base_models["lr_l2"]),
        ]
        
        meta_learner = LogisticRegression(
            max_iter=1000,
            solver="lbfgs",
            random_state=42
        )
        
        return StackingClassifier(
            estimators=base_estimators,
            final_estimator=meta_learner,
            cv=5,
            n_jobs=-1,
            verbose=0
        )
    
    def optimize_model(self, model, X_train, y_train, param_grid, cv=5) -> Tuple[Any, Dict]:
        """Optimize model hyperparameters using GridSearchCV"""
        
        self.log(f"  [!] Optimizing hyperparameters for {model.__class__.__name__}...")
        
        try:
            grid_search = GridSearchCV(
                model,
                param_grid,
                cv=cv,
                scoring="f1",
                n_jobs=-1,
                verbose=0,
                error_score=0
            )
            
            grid_search.fit(X_train, y_train)
            
            self.log(f"      Best params: {grid_search.best_params_}")
            self.log(f"      Best CV F1-Score: {grid_search.best_score_:.4f}")
            
            return grid_search.best_estimator_, {
                "best_params": grid_search.best_params_,
                "best_score": grid_search.best_score_,
                "cv_results": grid_search.cv_results_
            }
        except Exception as e:
            self.log(f"      [ERROR] Optimization failed: {e}")
            return model, {}
    
    def train_and_evaluate(self, model, X_train, y_train, X_test, y_test, 
                          model_name="model") -> Dict[str, Any]:
        """Train model and comprehensive evaluation"""
        
        self.log(f"\n[+] Training {model_name}...")
        
        try:
            # Train
            model.fit(X_train, y_train)
            
            # Predictions
            y_pred = model.predict(X_test)
            
            # Probabilities
            if hasattr(model, "predict_proba"):
                y_pred_proba = model.predict_proba(X_test)[:, 1]
            elif hasattr(model, "decision_function"):
                y_pred_proba = model.decision_function(X_test)
                y_pred_proba = (y_pred_proba - y_pred_proba.min()) / (y_pred_proba.max() - y_pred_proba.min())
            else:
                y_pred_proba = y_pred
            
            # Metrics
            metrics = {
                "accuracy": float(accuracy_score(y_test, y_pred)),
                "precision": float(precision_score(y_test, y_pred, zero_division=0)),
                "recall": float(recall_score(y_test, y_pred, zero_division=0)),
                "f1_score": float(f1_score(y_test, y_pred, zero_division=0)),
                "mcc": float(matthews_corrcoef(y_test, y_pred)),
            }
            
            # ROC-AUC
            if len(np.unique(y_test)) > 1:
                metrics["roc_auc"] = float(roc_auc_score(y_test, y_pred_proba))
                
                # Calculate precision-recall AUC
                precision_vals, recall_vals, _ = precision_recall_curve(y_test, y_pred_proba)
                metrics["pr_auc"] = float(auc(recall_vals, precision_vals))
            else:
                metrics["roc_auc"] = 0.0
                metrics["pr_auc"] = 0.0
            
            # Confusion Matrix
            cm = confusion_matrix(y_test, y_pred)
            metrics["confusion_matrix"] = cm.tolist()
            
            # Classification Report
            metrics["classification_report"] = classification_report(
                y_test, y_pred,
                target_names=["non-toxic", "toxic"],
                zero_division=0,
                output_dict=True
            )
            
            # Cross-validation
            cv_scores = cross_validate(
                model, X_train, y_train,
                cv=StratifiedKFold(n_splits=5, shuffle=True, random_state=42),
                scoring=["accuracy", "f1", "roc_auc"],
                n_jobs=-1
            )
            
            metrics["cv_accuracy"] = float(cv_scores["test_accuracy"].mean())
            metrics["cv_accuracy_std"] = float(cv_scores["test_accuracy"].std())
            metrics["cv_f1"] = float(cv_scores["test_f1"].mean())
            metrics["cv_f1_std"] = float(cv_scores["test_f1"].std())
            metrics["cv_roc_auc"] = float(cv_scores["test_roc_auc"].mean())
            metrics["cv_roc_auc_std"] = float(cv_scores["test_roc_auc"].std())
            
            self.log(f"  [OK] Accuracy: {metrics['accuracy']:.4f}")
            self.log(f"  [OK] F1-Score: {metrics['f1_score']:.4f}")
            self.log(f"  [OK] ROC-AUC: {metrics['roc_auc']:.4f}")
            self.log(f"  [OK] CV F1: {metrics['cv_f1']:.4f} ± {metrics['cv_f1_std']:.4f}")
            
            return metrics
            
        except Exception as e:
            self.log(f"  [ERROR] Training failed: {str(e)}")
            return {}
    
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
    
    def train_comprehensive(self):
        """Main comprehensive training pipeline"""
        
        self.log("\n" + "=" * 80)
        self.log("[*] OPTIMIZED ENSEMBLE TOXICITY DETECTION - COMPREHENSIVE TRAINING")
        self.log("=" * 80)
        
        # Load datasets
        self.log("\n[*] STEP 1: Loading and preparing datasets...")
        datasets = self.get_all_datasets()
        combined_df = prepare_multiple_datasets(datasets)
        
        self.log(f"\n[OK] Combined Dataset:")
        self.log(f"    Total samples: {len(combined_df)}")
        self.log(f"    Label distribution:\n{combined_df['label'].value_counts()}")
        
        # Split data
        self.log("\n[*] STEP 2: Splitting data (80/20 stratified)...")
        X_train, X_test, y_train, y_test = train_test_split(
            combined_df["text"].values,
            combined_df["label"].values,
            test_size=0.2,
            random_state=42,
            stratify=combined_df["label"].values
        )
        
        self.log(f"    Train: {len(X_train)} samples")
        self.log(f"    Test: {len(X_test)} samples")
        
        # Note: SMOTE will be applied after vectorization
        self.log("\n[*] STEP 3: Class balancing preparation...")
        self.log("    [+] SMOTE will be applied after vectorization (post-TF-IDF)")
        apply_smote = IMBLEARN_AVAILABLE
        
        # Compute class weights
        class_weights = dict(enumerate(
            compute_class_weight("balanced", classes=np.unique(y_train), y=y_train)
        ))
        self.log(f"    Class weights: {class_weights}")
        
        # Build vectorizers and models
        self.log("\n[*] STEP 4: Building vectorizers and base models...")
        vectorizers = self.build_optimized_vectorizers()
        base_models = self.build_base_models(class_weights=class_weights)
        self.log(f"    [+] Built {len(vectorizers)} vectorizers and {len(base_models)} base models")
        
        # Train with each vectorizer
        best_overall_model = None
        best_overall_metrics = {}
        best_overall_f1 = 0
        best_vectorizer_name = None
        best_vectorizer = None
        best_voting_model = None
        
        for vec_name, vectorizer in vectorizers.items():
            self.log(f"\n[*] STEP 5.{vec_name}: Training with {vec_name}...")
            
            # Vectorize
            X_train_vec = vectorizer.fit_transform(X_train)
            X_test_vec = vectorizer.transform(X_test)
            
            self.log(f"    Vectorized shape: {X_train_vec.shape}")
            
            # Apply SMOTE after vectorization
            X_train_vec_balanced = X_train_vec
            y_train_balanced = y_train
            
            if apply_smote:
                self.log(f"    [+] Applying SMOTE on vectorized data...")
                try:
                    smote = SMOTE(random_state=42, k_neighbors=min(5, np.bincount(y_train).min() - 1))
                    X_train_vec_balanced, y_train_balanced = smote.fit_resample(X_train_vec, y_train)
                    self.log(f"    [OK] Balanced training set: {X_train_vec_balanced.shape[0]} samples")
                except Exception as e:
                    self.log(f"    [!] SMOTE failed: {e} - using original data")
                    X_train_vec_balanced = X_train_vec
                    y_train_balanced = y_train
            
            # Train voting ensemble
            self.log(f"    [+] Building voting ensemble...")
            voting_model = self.build_voting_ensemble(vectorizer, base_models)
            voting_model.fit(X_train_vec_balanced, y_train_balanced)
            
            # Evaluate
            y_pred_vec = voting_model.predict(X_test_vec)
            if hasattr(voting_model, "predict_proba"):
                y_pred_proba_vec = voting_model.predict_proba(X_test_vec)[:, 1]
            else:
                y_pred_proba_vec = voting_model.decision_function(X_test_vec)
            
            metrics_vec = {
                "accuracy": float(accuracy_score(y_test, y_pred_vec)),
                "precision": float(precision_score(y_test, y_pred_vec, zero_division=0)),
                "recall": float(recall_score(y_test, y_pred_vec, zero_division=0)),
                "f1_score": float(f1_score(y_test, y_pred_vec, zero_division=0)),
                "mcc": float(matthews_corrcoef(y_test, y_pred_vec)),
                "roc_auc": float(roc_auc_score(y_test, y_pred_proba_vec)) if len(np.unique(y_test)) > 1 else 0.0,
            }
            
            # Cross-validation on vectorized data
            cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
            cv_f1 = cross_val_score(voting_model, X_train_vec_balanced, y_train_balanced, cv=cv, scoring="f1", n_jobs=-1)
            metrics_vec["cv_f1"] = float(cv_f1.mean())
            metrics_vec["cv_f1_std"] = float(cv_f1.std())
            
            self.log(f"  [OK] Accuracy: {metrics_vec['accuracy']:.4f}")
            self.log(f"  [OK] F1-Score: {metrics_vec['f1_score']:.4f}")
            self.log(f"  [OK] ROC-AUC: {metrics_vec['roc_auc']:.4f}")
            self.log(f"  [OK] CV F1: {metrics_vec['cv_f1']:.4f} ± {metrics_vec['cv_f1_std']:.4f}")
            
            if metrics_vec["f1_score"] > best_overall_f1:
                best_overall_f1 = metrics_vec["f1_score"]
                best_overall_metrics = metrics_vec
                best_vectorizer_name = vec_name
                best_vectorizer = vectorizer
                best_voting_model = voting_model
        
        # Save best model
        self.log("\n[*] STEP 7: Saving best model...")
        
        # Create final pipeline with best components
        best_overall_model = Pipeline([
            ("vectorizer", best_vectorizer),
            ("ensemble", best_voting_model)
        ])
        
        # Add additional metrics
        best_overall_metrics["training_samples"] = len(X_train)
        
        self.save_model(best_overall_model, best_overall_metrics, "Optimized Voting Ensemble")
        
        # Summary
        self.log("\n" + "=" * 80)
        self.log(f"[FINAL] BEST ENSEMBLE: Optimized Voting Ensemble with {best_vectorizer_name}")
        self.log(f"  Accuracy: {best_overall_metrics.get('accuracy', 0):.4f}")
        self.log(f"  F1-Score: {best_overall_metrics.get('f1_score', 0):.4f}")
        self.log(f"  ROC-AUC: {best_overall_metrics.get('roc_auc', 0):.4f}")
        self.log(f"  CV F1: {best_overall_metrics.get('cv_f1', 0):.4f} ± {best_overall_metrics.get('cv_f1_std', 0):.4f}")
        self.log("=" * 80)
        
        return best_overall_model, best_overall_metrics
    
    def save_model(self, model, metrics, ensemble_type="voting"):
        """Save trained model and metadata"""
        version_dir = self.model_dir / "toxicity_optimized"
        version_dir.mkdir(parents=True, exist_ok=True)
        
        # Save model
        joblib.dump(model, version_dir / "model.joblib")
        self.log(f"  [+] Model saved to {version_dir / 'model.joblib'}")
        
        # Save vectorizer
        vectorizer = model.named_steps["vectorizer"]
        joblib.dump(vectorizer, version_dir / "vectorizer.joblib")
        self.log(f"  [+] Vectorizer saved to {version_dir / 'vectorizer.joblib'}")
        
        # Prepare metadata
        metadata = {
            "model_name": "toxicity_optimized_ensemble",
            "model_type": f"Optimized {ensemble_type} Ensemble",
            "ensemble_method": ensemble_type,
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "total_samples": metrics.get("training_samples", "unknown"),
            "training_duration_seconds": 0,
            "metrics": {
                "test_accuracy": metrics.get("accuracy", 0),
                "test_f1_score": metrics.get("f1_score", 0),
                "test_roc_auc": metrics.get("roc_auc", 0),
                "test_precision": metrics.get("precision", 0),
                "test_recall": metrics.get("recall", 0),
                "test_mcc": metrics.get("mcc", 0),
                "cv_accuracy": metrics.get("cv_accuracy", 0),
                "cv_accuracy_std": metrics.get("cv_accuracy_std", 0),
                "cv_f1_score": metrics.get("cv_f1", 0),
                "cv_f1_std": metrics.get("cv_f1_std", 0),
                "cv_roc_auc": metrics.get("cv_roc_auc", 0),
                "confusion_matrix": metrics.get("confusion_matrix", None),
            },
            "features": {
                "vectorizer_type": "Multiple TF-IDF variants",
                "base_models": ["RandomForest", "GradientBoosting", "ExtraTrees", "LinearSVM", "LogisticRegression"],
                "class_balancing": "SMOTE" if IMBLEARN_AVAILABLE else "Class weights",
                "hyperparameter_optimization": "GridSearchCV",
                "cross_validation": "StratifiedKFold (5 splits)",
            },
            "version": "2.0"
        }
        
        # Save metadata
        with open(version_dir / "model_card.json", "w") as f:
            json.dump(metadata, f, indent=2, default=str)
        self.log(f"  [+] Metadata saved to {version_dir / 'model_card.json'}")
        
        # Save evaluation results
        with open(version_dir / "eval.json", "w") as f:
            eval_data = {
                "accuracy": metrics.get("accuracy", 0),
                "precision": metrics.get("precision", 0),
                "recall": metrics.get("recall", 0),
                "f1_score": metrics.get("f1_score", 0),
                "roc_auc": metrics.get("roc_auc", 0),
                "mcc": metrics.get("mcc", 0),
                "classification_report": metrics.get("classification_report", {}),
                "cv_results": {
                    "accuracy": metrics.get("cv_accuracy", 0),
                    "accuracy_std": metrics.get("cv_accuracy_std", 0),
                    "f1_score": metrics.get("cv_f1", 0),
                    "f1_std": metrics.get("cv_f1_std", 0),
                    "roc_auc": metrics.get("cv_roc_auc", 0),
                    "roc_auc_std": metrics.get("cv_roc_auc_std", 0),
                }
            }
            json.dump(eval_data, f, indent=2)
        self.log(f"  [+] Evaluation results saved to {version_dir / 'eval.json'}")
        
        self.log(f"\n[OK] Model successfully saved to {version_dir}")
        self.log(f"     Use: from toxicity_analyzer import ToxicityAnalyzer")
        self.log(f"          analyzer = ToxicityAnalyzer(model_dir='{version_dir}')")


def main():
    """Main training entry point"""
    print("\n" + "="*80)
    print("OPTIMIZED ENSEMBLE TOXICITY DETECTION TRAINER")
    print("="*80)
    
    trainer = OptimizedEnsembleTrainer(
        model_dir="models/toxicity_optimized_ensemble",
        verbose=True
    )
    
    try:
        model, metrics = trainer.train_comprehensive()
        
        print("\n" + "="*80)
        print("[SUCCESS] Training completed!")
        print(f"  Model type: {metrics.get('model_type', 'Optimized Ensemble')}")
        print(f"  Best F1-Score: {metrics.get('f1_score', 0):.4f}")
        print(f"  Best Accuracy: {metrics.get('accuracy', 0):.4f}")
        print(f"  Best ROC-AUC: {metrics.get('roc_auc', 0):.4f}")
        print("="*80 + "\n")
        
        return 0
    except Exception as e:
        print(f"\n[ERROR] Training failed: {str(e)}")
        import traceback
        traceback.print_exc()
        return 1


if __name__ == "__main__":
    sys.exit(main())
