"""
Toxicity Prediction Module - Uses Trained ML Model
Provides the ToxicityPredictor class for loading and using the trained ensemble model
"""

import joblib
import json
import os
from pathlib import Path
from sklearn.feature_extraction.text import TfidfVectorizer
import numpy as np


class ToxicityPredictor:
    """
    ToxicityPredictor loads and uses the trained ensemble toxicity classification model.
    
    Attributes:
        model_dir: Path to the model directory containing model.joblib and vectorizer.joblib
        model: The trained sklearn VotingClassifier
        vectorizer: The trained TfidfVectorizer for text preprocessing
        metadata: Model metadata (class names, feature info, etc.)
        is_loaded: Whether the model was successfully loaded
    """
    
    def __init__(self, model_dir='backend/ml/models/toxicity_comprehensive_10'):
        """
        Initialize the predictor and load the model.
        
        Args:
            model_dir: Path to directory containing model artifacts
                      Defaults to 'backend/ml/models/toxicity_comprehensive_10' (trained on 8 datasets with 140K+ samples)
                      Falls back to toxicity_advanced (138K samples), then comprehensive, then v4
        """
        self.model_dir = model_dir
        self.model = None
        self.vectorizer = None
        self.metadata = None
        self.is_loaded = False
        self.error = None
        
        # Try multiple possible paths for the model (10-dataset first, advanced, comprehensive, v4 fallback)
        possible_paths = [
            model_dir,
            # Production Model (high accuracy)
            'backend/ml/models/toxicity_production/toxicity_v3_production',
            'ml/models/toxicity_production/toxicity_v3_production',
            './models/toxicity_production/toxicity_v3_production',
            str(Path(__file__).parent / 'models' / 'toxicity_production' / 'toxicity_v3_production'),
            # First priority: 10-dataset comprehensive model
            'ml/models/toxicity_comprehensive_10/toxicity_10datasets',
            './ml/models/toxicity_comprehensive_10/toxicity_10datasets',
            'backend/ml/models/toxicity_comprehensive_10/toxicity_10datasets',
            '../backend/ml/models/toxicity_comprehensive_10/toxicity_10datasets',
            str(Path(__file__).parent / 'models' / 'toxicity_comprehensive_10' / 'toxicity_10datasets'),
            # Second priority: Advanced integrated model
            'ml/models/toxicity_advanced/toxicity_advanced',  # When running from backend/
            './ml/models/toxicity_advanced/toxicity_advanced',
            'backend/ml/models/toxicity_advanced/toxicity_advanced',
            '../backend/ml/models/toxicity_advanced/toxicity_advanced',
            str(Path(__file__).parent / 'models' / 'toxicity_advanced' / 'toxicity_advanced'),  # Relative to this script
            # Third priority: Comprehensive dataset model
            'ml/models/toxicity_comprehensive',
            './ml/models/toxicity_comprehensive',
            'backend/ml/models/toxicity_comprehensive',
            # Fallback to v4
            'ml/models/toxicity_v4',
            './ml/models/toxicity_v4',
            'backend/ml/models/toxicity_v4',
            # Fallback to v3 if neither available
            'ml/models/toxicity_v3',
            './ml/models/toxicity_v3',
            'backend/ml/models/toxicity_v3',
        ]
        
        for path in possible_paths:
            if Path(path).exists():
                self.model_dir = str(Path(path).resolve())
                break
        
        self._load_model()
    
    def _load_model(self):
        """Load model, vectorizer, and metadata from disk."""
        try:
            # Use Path for cross-platform compatibility
            model_path = Path(self.model_dir)
            model_file = model_path / 'model.joblib'
            vectorizer_file = model_path / 'vectorizer.joblib'
            metadata_file = model_path / 'metadata.json'
            # Check if files exist
            if not model_file.exists():
                self.error = f"Model file not found: {model_file}"
                print(f"[WARN] {self.error}")
                return False
            
            if not vectorizer_file.exists():
                self.error = f"Vectorizer not found: {vectorizer_file}"
                print(f"[WARN] {self.error}")
                return False
            
            # Load model and vectorizer
            self.model = joblib.load(str(model_file))
            self.vectorizer = joblib.load(str(vectorizer_file))
            
            # Load metadata if available
            if metadata_file.exists():
                with open(str(metadata_file), 'r') as f:
                    self.metadata = json.load(f)
            else:
                self.metadata = {
                    'classes': ['hate_speech', 'neutral', 'offensive_language'],
                    'accuracy': 0.9009,
                    'f1_weighted': 0.892
                }
            
            self.is_loaded = True
            print(f"[INFO] Model loaded successfully from {self.model_dir}")
            return True
            
        except Exception as e:
            self.error = str(e)
            print(f"[ERROR] Error loading model: {e}")
            return False
    
    def predict(self, text, return_probabilities=True):
        """
        Predict toxicity class for the given text.
        
        Args:
            text: Input text string to classify
            return_probabilities: If True, return class probabilities
        
        Returns:
            Dictionary with:
                - 'class': Predicted class (hate_speech/offensive_language/neutral)
                - 'confidence': Confidence score (0-100)
                - 'probabilities': Dict of class probabilities (if return_probabilities=True)
                - 'is_toxic': Boolean (True if offensive_language or hate_speech)
                - 'toxic_keywords': List of toxic words found (empty for new model)
        """
        if not self.is_loaded:
            return {
                'class': 'neutral',
                'confidence': 0,
                'is_toxic': False,
                'error': self.error or 'Model not loaded',
                'toxic_keywords': []
            }
        
        try:
            # Preprocess and vectorize
            X = self.vectorizer.transform([text])
            
            # Get prediction and probabilities
            prediction = self.model.predict(X)[0]
            probabilities = self.model.predict_proba(X)[0]
            
            # Get class names from metadata or model
            if self.metadata and 'classes' in self.metadata:
                class_names = self.metadata['classes']
            else:
                class_names = list(self.model.classes_)
            
            # Convert prediction index to class name
            if isinstance(prediction, (int, np.integer)):
                predicted_class = class_names[int(prediction)]
            else:
                predicted_class = str(prediction)
            
            # Calculate confidence (highest probability)
            confidence_score = float(np.max(probabilities))
            
            # Determine if toxic (not neutral)
            is_toxic = predicted_class != 'neutral'
            
            # Build probabilities dict with proper class names
            if return_probabilities:
                prob_dict = {}
                for i, class_name in enumerate(class_names):
                    if i < len(probabilities):
                        prob_dict[class_name] = float(probabilities[i])
            else:
                prob_dict = None
            
            result = {
                'class': predicted_class,
                'confidence': round(confidence_score * 100, 2),
                'is_toxic': is_toxic,
                'toxic_keywords': [],  # Old models had keywords; new model relies on features
                'raw_probabilities': prob_dict
            }
            
            return result
            
        except Exception as e:
            print(f"[ERROR] Prediction error: {e}")
            return {
                'class': 'neutral',
                'confidence': 0,
                'is_toxic': False,
                'error': str(e),
                'toxic_keywords': []
            }
    
    def predict_batch(self, texts):
        """
        Predict toxicity for multiple texts.
        
        Args:
            texts: List of text strings
        
        Returns:
            List of prediction dictionaries
        """
        return [self.predict(text) for text in texts]
    
    def get_model_info(self):
        """Get information about the loaded model."""
        if not self.is_loaded:
            return {'loaded': False, 'error': self.error}
        
        # Get vectorizer feature count
        vectorizer_features = None
        if self.vectorizer:
            try:
                vectorizer_features = len(self.vectorizer.get_feature_names_out())
            except:
                try:
                    vectorizer_features = self.vectorizer.n_features_in_
                except:
                    vectorizer_features = None
        
        return {
            'loaded': True,
            'model_dir': self.model_dir,
            'metadata': self.metadata,
            'model_type': str(type(self.model).__name__) if self.model else None,
            'vectorizer_features': vectorizer_features,
            'classes': list(self.model.classes_) if self.model else None
        }


# Fallback function if import fails in Node.js
def ensure_model_loaded():
    """Ensure model is available for predictions."""
    return ToxicityPredictor()
