#!/usr/bin/env python
"""
Fast Comprehensive ML Model Training Pipeline
Optimized for speed while maintaining accuracy
"""

import pandas as pd
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.ensemble import RandomForestClassifier, AdaBoostClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import VotingClassifier
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, classification_report
import joblib
import json
import os
from pathlib import Path
import warnings
warnings.filterwarnings('ignore')

class FastComprehensiveTrainer:
    def __init__(self, output_dir='models/toxicity_comprehensive'):
        self.output_dir = output_dir
        Path(output_dir).mkdir(parents=True, exist_ok=True)
        self.all_data = []
        
    def load_datasets(self):
        """Load and combine all available datasets"""
        datasets_dir = Path(__file__).parent / 'datasets'
        
        print("[INFO] Loading all available datasets...")
        
        # 1. Load aggression dataset
        try:
            df_agg = pd.read_csv(datasets_dir / 'aggression_parsed_dataset.csv')
            if 'Text' in df_agg.columns and 'oh_label' in df_agg.columns:
                df_agg = df_agg[['Text', 'oh_label']].rename(columns={'oh_label': 'label'})
                df_agg['label'] = df_agg['label'].map({
                    0: 'neutral',
                    1: 'offensive_language', 
                    2: 'offensive_language'
                })
                print(f"  ✓ Aggression: {len(df_agg)} samples")
                self.all_data.append(df_agg)
        except Exception as e:
            print(f"  ✗ Aggression dataset error: {e}")
        
        # 2. Load labeled data
        try:
            df_labeled = pd.read_csv(datasets_dir / 'labeled_data.csv')
            if 'tweet' in df_labeled.columns:
                df_labeled = df_labeled.rename(columns={'tweet': 'Text', 'class': 'label'})
                if 'label' in df_labeled.columns:
                    df_labeled['label'] = df_labeled['label'].map({
                        0: 'hate_speech',
                        1: 'offensive_language',
                        2: 'neutral'
                    })
                    print(f"  ✓ Labeled Data: {len(df_labeled)} samples")
                    self.all_data.append(df_labeled)
        except Exception as e:
            print(f"  ✗ Labeled data error: {e}")
        
        # 3. Load Twitter datasets
        for twitter_file in ['twitter_parsed_dataset.csv', 'twitter_racism_parsed_dataset.csv', 
                            'twitter_sexism_parsed_dataset.csv']:
            try:
                df_tw = pd.read_csv(datasets_dir / twitter_file)
                if 'Text' in df_tw.columns or 'text' in df_tw.columns:
                    text_col = 'Text' if 'Text' in df_tw.columns else 'text'
                    label_col = None
                    for col in ['label', 'Label', 'class', 'Class', 'oh_label']:
                        if col in df_tw.columns:
                            label_col = col
                            break
                    
                    if label_col:
                        df_tw = df_tw[[text_col, label_col]].rename(
                            columns={text_col: 'Text', label_col: 'label'}
                        )
                        df_tw['label'] = df_tw['label'].apply(lambda x: 
                            'offensive_language' if x in [1, '1', True] else 'neutral'
                        )
                        print(f"  ✓ {twitter_file}: {len(df_tw)} samples")
                        self.all_data.append(df_tw)
            except Exception as e:
                print(f"  ✗ {twitter_file} error: {e}")
        
        # Combine all datasets
        if self.all_data:
            df_all = pd.concat(self.all_data, ignore_index=True)
            df_all = df_all.dropna(subset=['Text', 'label'])
            df_all['Text'] = df_all['Text'].astype(str).str.strip()
            df_all = df_all[df_all['Text'].str.len() > 0]
            df_all = df_all.drop_duplicates(subset=['Text'], keep='first')
            
            print(f"\n✅ Combined {len(self.all_data)} datasets")
            print(f"   Total samples after deduplication: {len(df_all)}")
            print(f"\n   Label distribution:")
            for label, count in df_all['label'].value_counts().items():
                pct = (count / len(df_all)) * 100
                print(f"     - {label}: {count} ({pct:.1f}%)")
            
            return df_all
        else:
            raise ValueError("No datasets loaded successfully!")
    
    def prepare_features(self, texts):
        """Prepare TF-IDF features"""
        vectorizer = TfidfVectorizer(
            max_features=3000,
            ngram_range=(1, 2),
            min_df=2,
            max_df=0.8,
            sublinear_tf=True,
            lowercase=True
        )
        X = vectorizer.fit_transform(texts)
        return X, vectorizer
    
    def train(self):
        """Train the model"""
        print("\n" + "="*70)
        print("FAST COMPREHENSIVE ML MODEL TRAINING")
        print("="*70 + "\n")
        
        # Load datasets
        df = self.load_datasets()
        X_text = df['Text'].values
        y = df['label'].values
        
        print("\n[INFO] Preparing TF-IDF features...")
        X, vectorizer = self.prepare_features(X_text)
        print(f"   ✓ Features: {X.shape[1]} dimensions")
        print(f"   ✓ Samples: {X.shape[0]}")
        
        # Split data
        print("\n[INFO] Splitting data (80/20)...")
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, random_state=42, stratify=y
        )
        print(f"   ✓ Train: {X_train.shape[0]} samples")
        print(f"   ✓ Test: {X_test.shape[0]} samples")
        
        # Build and train - FAST VERSION
        print("\n[INFO] Building fast ensemble model...")
        ensemble = VotingClassifier(
            estimators=[
                ('rf', RandomForestClassifier(n_estimators=100, max_depth=20, 
                                              min_samples_split=10, random_state=42, 
                                              n_jobs=-1, class_weight='balanced')),
                ('ada', AdaBoostClassifier(n_estimators=50, random_state=42)),
                ('lr', LogisticRegression(max_iter=2000, random_state=42, class_weight='balanced', n_jobs=-1))
            ],
            voting='soft'
        )
        
        print("   ✓ Training ensemble classifier...")
        ensemble.fit(X_train, y_train)
        print("   ✓ Training complete!")
        
        # Evaluate
        print("\n[INFO] Evaluating model...")
        y_pred = ensemble.predict(X_test)
        y_pred_proba = ensemble.predict_proba(X_test)
        
        accuracy = accuracy_score(y_test, y_pred)
        precision = precision_score(y_test, y_pred, average='weighted', zero_division=0)
        recall = recall_score(y_test, y_pred, average='weighted', zero_division=0)
        f1 = f1_score(y_test, y_pred, average='weighted', zero_division=0)
        
        print(f"   ✓ Accuracy:  {accuracy:.4f} ({accuracy*100:.2f}%)")
        print(f"   ✓ Precision: {precision:.4f} ({precision*100:.2f}%)")
        print(f"   ✓ Recall:    {recall:.4f} ({recall*100:.2f}%)")
        print(f"   ✓ F1-Score:  {f1:.4f} ({f1*100:.2f}%)")
        
        # Classification report
        print("\n[INFO] Classification Report:")
        print(classification_report(y_test, y_pred, zero_division=0))
        
        # Save model with error handling
        print("\n[INFO] Saving model artifacts...")
        try:
            joblib.dump(ensemble, os.path.join(self.output_dir, 'model.joblib'), compress=3)
            print(f"   ✓ Model saved with joblib")
        except Exception as e:
            print(f"   ⚠ Joblib failed: {e}")
            import pickle
            with open(os.path.join(self.output_dir, 'model.pkl'), 'wb') as f:
                pickle.dump(ensemble, f, protocol=5)
            print(f"   ✓ Model saved with pickle")
        
        joblib.dump(vectorizer, os.path.join(self.output_dir, 'vectorizer.joblib'), compress=3)
        
        # Save metadata
        metadata = {
            'accuracy': float(accuracy),
            'precision': float(precision),
            'recall': float(recall),
            'f1_weighted': float(f1),
            'test_samples': int(X_test.shape[0]),
            'train_samples': int(X_train.shape[0]),
            'features': int(X.shape[1]),
            'classes': list(ensemble.classes_),
            'total_samples': int(len(df)),
            'trained_at': pd.Timestamp.now().isoformat(),
            'datasets_used': len(self.all_data),
            'vectorizer_params': {
                'max_features': 3000,
                'ngram_range': [1, 2],
                'min_df': 2,
                'max_df': 0.8
            },
            'model_type': 'VotingClassifier (RF + AdaBoost + LogisticRegression)',
            'training_completed': True
        }
        
        with open(os.path.join(self.output_dir, 'metadata.json'), 'w') as f:
            json.dump(metadata, f, indent=2)
        
        print(f"   ✓ Vectorizer saved")
        print(f"   ✓ Metadata saved")
        
        print("\n" + "="*70)
        print("✅ TRAINING COMPLETE - MODEL READY FOR PRODUCTION")
        print("="*70 + "\n")
        
        return ensemble, vectorizer, metadata

if __name__ == '__main__':
    trainer = FastComprehensiveTrainer(output_dir='models/toxicity_comprehensive')
    model, vectorizer, metadata = trainer.train()
    
    # Test predictions
    print("[INFO] Testing model predictions...")
    test_texts = [
        "faggot nigger terrorist",
        "you are stupid and dumb",
        "this is a great day",
        "I hate all people",
        "have a wonderful time"
    ]
    
    X_test = vectorizer.transform(test_texts)
    predictions = model.predict(X_test)
    confidences = model.predict_proba(X_test)
    
    for text, pred, conf in zip(test_texts, predictions, confidences):
        max_conf = max(conf) * 100
        print(f"   '{text}' → {pred} ({max_conf:.1f}%)")
