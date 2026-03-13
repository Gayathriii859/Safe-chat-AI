#!/usr/bin/env python3
"""
Advanced Toxicity Classifier Training Pipeline
Trains a ensemble model combining TF-IDF + Random Forest + Naive Bayes for better predictions
"""

import pandas as pd
import numpy as np
import pickle
import os
import json
from datetime import datetime
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.ensemble import RandomForestClassifier, VotingClassifier, GradientBoostingClassifier
from sklearn.naive_bayes import MultinomialNB
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.metrics import classification_report, confusion_matrix, accuracy_score, f1_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

import warnings
warnings.filterwarnings('ignore')

class ToxicityClassifier:
    def __init__(self, data_path=None):
        self.data_path = data_path or os.path.join(os.path.dirname(__file__), '../datasets/labeled_data.csv')
        self.model = None
        self.vectorizer = None
        self.label_map = {0: 'hate_speech', 1: 'offensive_language', 2: 'neutral'}
        self.reverse_label_map = {v: k for k, v in self.label_map.items()}
        self.model_dir = os.path.join(os.path.dirname(__file__), 'models/toxicity_v3')
        self.metrics = {}
        
    def load_data(self):
        """Load and preprocess the labeled dataset"""
        print("📊 Loading dataset...")
        try:
            df = pd.read_csv(self.data_path)
            print(f"✓ Loaded {len(df)} samples")
            
            # Clean text
            df['tweet'] = df['tweet'].fillna('').astype(str)
            df['tweet'] = df['tweet'].str.lower().str.strip()
            
            # Remove duplicates
            original_count = len(df)
            df = df.drop_duplicates(subset=['tweet'])
            print(f"✓ Removed {original_count - len(df)} duplicates, {len(df)} unique samples")
            
            # Filter out empty tweets
            df = df[df['tweet'].str.len() > 0]
            print(f"✓ Removed empty tweets, {len(df)} samples remaining")
            
            # Map class labels
            df['label'] = df['class'].map(self.label_map)
            
            # Print class distribution
            print("\n📈 Class Distribution:")
            for label, count in df['label'].value_counts().items():
                pct = (count / len(df)) * 100
                print(f"  {label}: {count} ({pct:.1f}%)")
            
            return df
        except Exception as e:
            print(f"❌ Error loading data: {e}")
            return None
    
    def build_model(self):
        """Build ensemble model combining multiple classifiers"""
        print("\n🔧 Building ensemble model...")
        
        # TF-IDF Vectorizer with optimized parameters
        self.vectorizer = TfidfVectorizer(
            max_features=5000,
            min_df=2,
            max_df=0.8,
            ngram_range=(1, 2),
            stop_words='english',
            strip_accents='unicode',
            lowercase=True,
            token_pattern=r'\b\w{2,}\b',  # Only words with 2+ chars
            sublinear_tf=True
        )
        
        # Multiple classifiers for voting
        rf_clf = RandomForestClassifier(
            n_estimators=200,
            max_depth=20,
            min_samples_split=5,
            min_samples_leaf=2,
            max_features='sqrt',
            random_state=42,
            n_jobs=-1,
            class_weight='balanced'
        )
        
        gb_clf = GradientBoostingClassifier(
            n_estimators=100,
            learning_rate=0.1,
            max_depth=5,
            min_samples_split=5,
            random_state=42,
            subsample=0.8
        )
        
        nb_clf = MultinomialNB(alpha=0.1)
        
        # Voting ensemble
        voting_clf = VotingClassifier(
            estimators=[
                ('rf', rf_clf),
                ('gb', gb_clf),
                ('nb', nb_clf)
            ],
            voting='soft',
            weights=[3, 2, 1]  # Weight Random Forest higher
        )
        
        self.model = voting_clf
        print("✓ Ensemble model created: Random Forest + Gradient Boosting + Naive Bayes")
        
    def train(self, test_size=0.2):
        """Train the model with cross-validation"""
        df = self.load_data()
        if df is None:
            return False
        
        print("\n🚀 Preparing training data...")
        X = df['tweet'].values
        y = df['class'].values
        
        # Split data
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=test_size, random_state=42, stratify=y
        )
        
        print(f"📌 Train/Test split: {len(X_train)}/{len(X_test)}")
        
        # Build model
        self.build_model()
        
        # Vectorize training data
        print("\n📝 Vectorizing text (TF-IDF)...")
        X_train_vec = self.vectorizer.fit_transform(X_train)
        X_test_vec = self.vectorizer.transform(X_test)
        print(f"✓ Features extracted: {X_train_vec.shape[1]} features")
        
        # Train model
        print("\n🎓 Training ensemble model...")
        self.model.fit(X_train_vec, y_train)
        print("✓ Model training complete")
        
        # Evaluate
        print("\n📊 Evaluating on test set...")
        y_pred = self.model.predict(X_test_vec)
        y_pred_proba = self.model.predict_proba(X_test_vec)
        
        accuracy = accuracy_score(y_test, y_pred)
        print(f"✓ Accuracy: {accuracy:.4f} ({accuracy*100:.2f}%)")
        
        # Detailed metrics
        print("\nDetailed Classification Report:")
        print(classification_report(y_test, y_pred, target_names=list(self.label_map.values())))
        
        # Confusion matrix
        cm = confusion_matrix(y_test, y_pred)
        print("\nConfusion Matrix:")
        print(cm)
        
        # Cross-validation
        print("\n🔄 Running 5-fold cross-validation...")
        cv_scores = cross_val_score(self.model, X_train_vec, y_train, cv=5, scoring='f1_weighted')
        print(f"✓ Cross-validation F1 scores: {cv_scores}")
        print(f"✓ Mean CV F1 Score: {cv_scores.mean():.4f} (+/- {cv_scores.std():.4f})")
        
        # Store metrics
        self.metrics = {
            'accuracy': float(accuracy),
            'f1_macro': float(f1_score(y_test, y_pred, average='macro')),
            'f1_weighted': float(f1_score(y_test, y_pred, average='weighted')),
            'cv_mean': float(cv_scores.mean()),
            'cv_std': float(cv_scores.std()),
            'test_samples': int(len(X_test)),
            'train_samples': int(len(X_train)),
            'features': int(X_train_vec.shape[1]),
            'classes': list(self.label_map.values()),
            'trained_at': datetime.now().isoformat()
        }
        
        return True
    
    def save_model(self):
        """Save model, vectorizer, and metadata"""
        os.makedirs(self.model_dir, exist_ok=True)
        
        # Save model
        model_path = os.path.join(self.model_dir, 'model.joblib')
        vectorizer_path = os.path.join(self.model_dir, 'vectorizer.joblib')
        metadata_path = os.path.join(self.model_dir, 'metadata.json')
        
        try:
            import joblib
            joblib.dump(self.model, model_path)
            joblib.dump(self.vectorizer, vectorizer_path)
            print(f"✓ Model saved to {model_path}")
            print(f"✓ Vectorizer saved to {vectorizer_path}")
        except ImportError:
            with open(model_path, 'wb') as f:
                pickle.dump(self.model, f)
            with open(vectorizer_path, 'wb') as f:
                pickle.dump(self.vectorizer, f)
            print(f"✓ Model saved (using pickle)")
        
        # Save metadata
        with open(metadata_path, 'w') as f:
            json.dump(self.metrics, f, indent=2)
        print(f"✓ Metadata saved to {metadata_path}")
        
        print(f"\n📦 Model directory: {self.model_dir}")
        
    def predict(self, text):
        """Predict toxicity class for given text"""
        if self.model is None:
            print("❌ Model not trained. Call train() first.")
            return None
        
        text = str(text).lower().strip()
        X_vec = self.vectorizer.transform([text])
        
        prediction = self.model.predict(X_vec)[0]
        probabilities = self.model.predict_proba(X_vec)[0]
        
        return {
            'text': text,
            'class': self.label_map[prediction],
            'confidence': float(max(probabilities)),
            'probabilities': {
                self.label_map[i]: float(prob) 
                for i, prob in enumerate(probabilities)
            }
        }
    
    def predict_batch(self, texts):
        """Predict for multiple texts"""
        results = []
        for text in texts:
            results.append(self.predict(text))
        return results


def main():
    print("=" * 60)
    print("🚀 TOXICITY CLASSIFIER TRAINING PIPELINE")
    print("=" * 60)
    
    # Check if data exists
    data_path = os.path.join(os.path.dirname(__file__), '../datasets/labeled_data.csv')
    if not os.path.exists(data_path):
        print(f"❌ Dataset not found at {data_path}")
        print("Please ensure labeled_data.csv is in the backend/datasets/ directory")
        return
    
    # Initialize and train
    classifier = ToxicityClassifier(data_path)
    
    if classifier.train():
        classifier.save_model()
        
        # Test predictions
        print("\n" + "=" * 60)
        print("🧪 TESTING PREDICTIONS")
        print("=" * 60)
        
        test_texts = [
            "This is a great product!",
            "You are stupid and worthless",
            "I hate you so much",
            "This is offensive language",
            "Have a nice day",
        ]
        
        results = classifier.predict_batch(test_texts)
        for result in results:
            print(f"\nText: '{result['text']}'")
            print(f"Class: {result['class']} (confidence: {result['confidence']:.2%})")
            print(f"Probabilities: {result['probabilities']}")
        
        print("\n✅ Training pipeline complete!")
        print(f"\n📊 Final Metrics:")
        for key, value in classifier.metrics.items():
            print(f"  {key}: {value}")
    else:
        print("❌ Training failed")


if __name__ == "__main__":
    main()
