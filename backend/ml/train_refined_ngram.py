#!/usr/bin/env python3
"""
Train toxicity classifier using refined n-gram dictionary dataset.
This script loads the refined n-gram dictionary with prophate scores and trains
an ensemble model for better toxicity prediction.

Usage: python train_refined_ngram.py
"""

import pandas as pd
import numpy as np
import joblib
import json
from pathlib import Path
from datetime import datetime
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier, VotingClassifier
from sklearn.naive_bayes import MultinomialNB
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, classification_report, confusion_matrix
import warnings

warnings.filterwarnings('ignore')

# Configuration
NGRAM_CSV_PATH = 'datasets/refined_ngram_dict.csv'
LABELED_DATA_PATH = 'datasets/labeled_data.csv'
MODEL_OUTPUT_DIR = 'ml/models/toxicity_v4'
NGRAM_PROPHATE_THRESHOLD = 0.5  # Score >= 0.5 is toxic


class RefinedNgramTrainer:
    """Train toxicity classifier using refined n-gram dictionary."""

    def __init__(self):
        self.model = None
        self.vectorizer = None
        self.ngram_data = None
        self.labeled_data = None
        self.combined_data = None
        self.X_train = None
        self.X_test = None
        self.y_train = None
        self.y_test = None
        self.results = {}

    def load_ngram_dataset(self):
        """Load the refined n-gram dictionary."""
        print("\n📖 Loading n-gram dataset...")
        try:
            df = pd.read_csv(NGRAM_CSV_PATH)
            print(f"✓ Loaded {len(df)} n-grams from {NGRAM_CSV_PATH}")
            
            # Create labels based on prophate threshold
            df['label'] = df['prophate'].apply(
                lambda x: 'offensive_language' if x >= NGRAM_PROPHATE_THRESHOLD else 'neutral'
            )
            df['text'] = df['ngram']
            
            self.ngram_data = df[['text', 'label', 'prophate']]
            
            # Print statistics
            label_dist = self.ngram_data['label'].value_counts()
            print(f"\n📊 N-gram label distribution:")
            for label, count in label_dist.items():
                print(f"  - {label}: {count} ({count/len(self.ngram_data)*100:.1f}%)")
            
            return True
        except Exception as e:
            print(f"❌ Error loading n-gram dataset: {e}")
            return False

    def load_labeled_dataset(self):
        """Load the original labeled dataset."""
        print("\n📖 Loading labeled dataset...")
        try:
            df = pd.read_csv(LABELED_DATA_PATH)
            print(f"✓ Loaded {len(df)} samples from {LABELED_DATA_PATH}")
            
            # Select only text and class columns
            if 'class' in df.columns and 'tweet' in df.columns:
                self.labeled_data = df[['tweet', 'class']].copy()
                self.labeled_data.columns = ['text', 'label']
            elif 'label' in df.columns and 'text' in df.columns:
                self.labeled_data = df[['text', 'label']].copy()
            else:
                print("⚠️  Could not find expected columns in labeled dataset")
                return False
            
            # Map numeric labels to class names if needed
            label_map = {0: 'hate_speech', 1: 'offensive_language', 2: 'neutral'}
            if self.labeled_data['label'].dtype in ['int', 'int64', 'float']:
                self.labeled_data['label'] = self.labeled_data['label'].map(label_map)
            
            # Print statistics
            label_dist = self.labeled_data['label'].value_counts()
            print(f"\n📊 Labeled dataset distribution:")
            for label, count in label_dist.items():
                print(f"  - {label}: {count} ({count/len(self.labeled_data)*100:.1f}%)")
            
            return True
        except Exception as e:
            print(f"⚠️  Could not load labeled dataset: {e}")
            return False

    def combine_datasets(self):
        """Combine n-gram and labeled datasets."""
        print("\n🔗 Combining datasets...")
        
        datasets = []
        
        if self.ngram_data is not None:
            datasets.append(self.ngram_data[['text', 'label']])
            print(f"  + N-gram dataset: {len(self.ngram_data)} samples")
        
        if self.labeled_data is not None:
            datasets.append(self.labeled_data)
            print(f"  + Labeled dataset: {len(self.labeled_data)} samples")
        
        if not datasets:
            print("❌ No datasets available to combine")
            return False
        
        # Combine all datasets
        combined = pd.concat(datasets, ignore_index=True)
        
        # Remove duplicates (keep first occurrence)
        before_dedup = len(combined)
        combined = combined.drop_duplicates(subset=['text'], keep='first')
        removed = before_dedup - len(combined)
        
        print(f"  = Combined total: {len(combined)} unique samples")
        if removed > 0:
            print(f"  ✓ Removed {removed} duplicates")
        
        # Print final distribution
        label_dist = combined['label'].value_counts()
        print(f"\n📊 Final combined distribution:")
        total = len(combined)
        for label, count in label_dist.items():
            print(f"  - {label}: {count} ({count/total*100:.1f}%)")
        
        self.combined_data = combined
        return True

    def prepare_data(self):
        """Prepare and split data for training."""
        print("\n📦 Preparing data...")
        
        if self.combined_data is None:
            print("❌ No combined data available")
            return False
        
        # Filter to only valid labels
        valid_labels = {'offensive_language', 'neutral', 'hate_speech'}
        self.combined_data = self.combined_data[
            self.combined_data['label'].astype(str).isin(valid_labels)
        ]
        
        # Ensure labels are strings
        self.combined_data['label'] = self.combined_data['label'].astype(str)
        
        X = self.combined_data['text'].astype(str).reset_index(drop=True)
        y = self.combined_data['label'].reset_index(drop=True)
        
        print(f"\n📊 Preparing {len(X)} samples")
        print(f"   Label distribution:")
        for label, count in y.value_counts().items():
            print(f"   - {label}: {count} ({count/len(y)*100:.1f}%)")
        
        # Split data
        self.X_train, self.X_test, self.y_train, self.y_test = train_test_split(
            X, y, test_size=0.2, random_state=42, stratify=y
        )
        
        print(f"\n✓ Train set: {len(self.X_train)} samples")
        print(f"✓ Test set: {len(self.X_test)} samples")
        
        return True

    def build_vectorizer(self):
        """Build and fit TF-IDF vectorizer."""
        print("\n🔧 Building TF-IDF vectorizer...")
        
        self.vectorizer = TfidfVectorizer(
            max_features=5000,
            ngram_range=(1, 2),
            min_df=1,
            max_df=0.95,
            sublinear_tf=True,
            lowercase=True,
            token_pattern=r'(?u)\b\w+\b',
        )
        
        X_train_tfidf = self.vectorizer.fit_transform(self.X_train)
        
        # Get feature count (compatibility with different sklearn versions)
        try:
            n_features = len(self.vectorizer.get_feature_names_out())
        except:
            try:
                n_features = self.vectorizer.n_features_in_
            except:
                n_features = 5000
        
        print(f"✓ Vectorizer fitted with {n_features} features")
        
        return X_train_tfidf

    def build_and_train_model(self, X_train_tfidf):
        """Build and train ensemble model."""
        print("\n🤖 Building ensemble model...")
        
        # Create individual classifiers
        rf = RandomForestClassifier(
            n_estimators=200,
            max_depth=20,
            min_samples_split=5,
            class_weight='balanced',
            random_state=42,
            n_jobs=-1
        )
        
        gb = GradientBoostingClassifier(
            n_estimators=100,
            learning_rate=0.1,
            max_depth=5,
            random_state=42
        )
        
        nb = MultinomialNB(alpha=0.1)
        
        # Create voting ensemble
        self.model = VotingClassifier(
            estimators=[('rf', rf), ('gb', gb), ('nb', nb)],
            voting='soft',
            weights=[3, 2, 1]
        )
        
        print("✓ Ensemble created: Random Forest (w=3) + Gradient Boosting (w=2) + Naive Bayes (w=1)")
        
        print("\n🎯 Training model...")
        self.model.fit(X_train_tfidf, self.y_train)
        print("✓ Model trained")
        
        return True

    def evaluate_model(self):
        """Evaluate model on test set."""
        print("\n📊 Evaluating model...")
        
        X_test_tfidf = self.vectorizer.transform(self.X_test)
        y_pred = self.model.predict(X_test_tfidf)
        
        accuracy = accuracy_score(self.y_test, y_pred)
        precision_weighted = precision_score(self.y_test, y_pred, average='weighted', zero_division=0)
        recall_weighted = recall_score(self.y_test, y_pred, average='weighted', zero_division=0)
        f1_weighted = f1_score(self.y_test, y_pred, average='weighted', zero_division=0)
        f1_macro = f1_score(self.y_test, y_pred, average='macro', zero_division=0)
        
        print(f"🎯 Accuracy: {accuracy:.4f} ({accuracy*100:.2f}%)")
        print(f"📈 Precision (weighted): {precision_weighted:.4f}")
        print(f"📈 Recall (weighted): {recall_weighted:.4f}")
        print(f"📈 F1-Score (weighted): {f1_weighted:.4f}")
        print(f"📈 F1-Score (macro): {f1_macro:.4f}")
        
        # Cross-validation
        print("\n🔄 Cross-validation (5-fold)...")
        cv_scores = cross_val_score(self.model, X_test_tfidf, self.y_test, cv=5, scoring='f1_weighted')
        print(f"CV F1 Scores: {[f'{s:.4f}' for s in cv_scores]}")
        print(f"CV Mean F1: {cv_scores.mean():.4f} (+/- {cv_scores.std():.4f})")
        
        # Classification report
        print("\n📋 Classification Report:")
        print(classification_report(self.y_test, y_pred))
        
        # Store results
        self.results = {
            'accuracy': float(accuracy),
            'precision_weighted': float(precision_weighted),
            'recall_weighted': float(recall_weighted),
            'f1_weighted': float(f1_weighted),
            'f1_macro': float(f1_macro),
            'cv_mean': float(cv_scores.mean()),
            'cv_std': float(cv_scores.std()),
            'test_samples': len(self.X_test),
            'train_samples': len(self.X_train),
        }
        
        return True

    def save_model(self):
        """Save model and vectorizer to disk."""
        print("\n💾 Saving model...")
        
        output_path = Path(MODEL_OUTPUT_DIR)
        output_path.mkdir(parents=True, exist_ok=True)
        
        # Save model
        model_file = output_path / 'model.joblib'
        joblib.dump(self.model, str(model_file))
        print(f"✓ Model saved to {model_file}")
        
        # Save vectorizer
        vectorizer_file = output_path / 'vectorizer.joblib'
        joblib.dump(self.vectorizer, str(vectorizer_file))
        print(f"✓ Vectorizer saved to {vectorizer_file}")
        
        # Get feature count
        try:
            n_features = len(self.vectorizer.get_feature_names_out())
        except:
            try:
                n_features = self.vectorizer.n_features_in_
            except:
                n_features = 5000
        
        # Save metadata
        metadata = {
            'accuracy': self.results['accuracy'],
            'f1_macro': self.results['f1_macro'],
            'f1_weighted': self.results['f1_weighted'],
            'cv_mean': self.results['cv_mean'],
            'cv_std': self.results['cv_std'],
            'test_samples': self.results['test_samples'],
            'train_samples': self.results['train_samples'],
            'features': n_features,
            'classes': ['hate_speech', 'neutral', 'offensive_language'],
            'trained_at': datetime.now().isoformat(),
            'dataset': {
                'ngram_samples': len(self.ngram_data) if self.ngram_data is not None else 0,
                'labeled_samples': len(self.labeled_data) if self.labeled_data is not None else 0,
                'combined_samples': len(self.combined_data),
            }
        }
        
        metadata_file = output_path / 'metadata.json'
        with open(str(metadata_file), 'w') as f:
            json.dump(metadata, f, indent=2)
        print(f"✓ Metadata saved to {metadata_file}")
        
        return True

    def test_predictions(self):
        """Test model with sample predictions."""
        print("\n🧪 Testing predictions...")
        
        test_texts = [
            "you are stupid and worthless",
            "this is a great product",
            "i hate you so much",
            "have a nice day",
            "faggot nigger terrorist",
            "im so happy today",
        ]
        
        X_test_samples = self.vectorizer.transform(test_texts)
        predictions = self.model.predict(X_test_samples)
        probabilities = self.model.predict_proba(X_test_samples)
        
        print("\nSample Predictions:")
        for text, pred, prob in zip(test_texts, predictions, probabilities):
            max_prob = np.max(prob)
            print(f"  '{text}'")
            print(f"    → {pred} (confidence: {max_prob*100:.2f}%)")

    def run(self):
        """Execute full training pipeline."""
        print("=" * 70)
        print("🚀 STARTING TOXICITY CLASSIFIER TRAINING (Refined N-gram Dataset)")
        print("=" * 70)
        
        # Load datasets
        if not self.load_ngram_dataset():
            print("❌ Failed to load n-gram dataset")
            return False
        
        self.load_labeled_dataset()  # Optional
        
        # Combine and prepare
        if not self.combine_datasets():
            print("❌ Failed to combine datasets")
            return False
        
        if not self.prepare_data():
            print("❌ Failed to prepare data")
            return False
        
        # Build and train
        X_train_tfidf = self.build_vectorizer()
        if not self.build_and_train_model(X_train_tfidf):
            print("❌ Failed to build and train model")
            return False
        
        # Evaluate
        if not self.evaluate_model():
            print("❌ Failed to evaluate model")
            return False
        
        # Save
        if not self.save_model():
            print("❌ Failed to save model")
            return False
        
        # Test
        self.test_predictions()
        
        print("\n" + "=" * 70)
        print("✅ TRAINING COMPLETE!")
        print("=" * 70)
        print(f"📍 Model saved to: {MODEL_OUTPUT_DIR}")
        print(f"🎯 Final Accuracy: {self.results['accuracy']*100:.2f}%")
        print(f"📊 F1 Score (weighted): {self.results['f1_weighted']:.4f}")
        print("=" * 70)
        
        return True


if __name__ == '__main__':
    trainer = RefinedNgramTrainer()
    trainer.run()
