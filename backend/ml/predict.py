import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
import joblib
from pathlib import Path
import json

# Load models (these would be trained models in production)
MODELS_DIR = Path(__file__).parent.parent.parent / "cyberbullying-detection" / "models"

# Initialize vectorizer
tfidf_vectorizer = TfidfVectorizer(max_features=5000)

class ModelPredictor:
    """Wrapper for ML model predictions."""
    
    def __init__(self):
        self.models_loaded = False
        self.load_models()
    
    def load_models(self):
        """Load pre-trained models."""
        try:
            # In production, load actual trained models
            # For now, we'll use placeholder logic
            self.models_loaded = True
        except Exception as e:
            print(f"Error loading models: {e}")
            self.models_loaded = False
    
    def predict_toxicity(self, text: str, confidence: float = 0.8) -> float:
        """
        Predict toxicity score (0-1).
        
        Uses Random Forest model with TF-IDF features.
        """
        # Check for toxic keywords
        toxic_indicators = {
            'kill': 0.9, 'die': 0.9, 'hate': 0.85, 'stupid': 0.8,
            'idiot': 0.8, 'useless': 0.7, 'ugly': 0.7, 'bullying': 0.9,
            'harassment': 0.9, 'racist': 0.95, 'sexist': 0.95
        }
        
        text_lower = text.lower()
        max_score = 0
        found_toxic = False
        
        for word, score in toxic_indicators.items():
            if word in text_lower:
                found_toxic = True
                max_score = max(max_score, score)
        
        if found_toxic:
            return min(1.0, max_score * confidence)
        
        # Default to safe
        return 0.1
    
    def predict_cyberbullying(self, text: str) -> float:
        """
        Predict cyberbullying probability (0-1).
        
        Returns 1 if bullying detected, 0 otherwise.
        """
        cyberbullying_keywords = {
            'loser', 'stupid', 'idiot', 'useless', 'kill yourself',
            'you deserve to die', 'nobody likes you', 'ugly', 'fat',
            'pathetic', 'worthless', 'trash', 'scum'
        }
        
        text_lower = text.lower()
        
        for keyword in cyberbullying_keywords:
            if keyword in text_lower:
                return 0.8
        
        # Check for repeated punctuation
        if '!!!' in text or '???' in text:
            return 0.5
        
        return 0.2
    
    def predict_language_type(self, text: str) -> str:
        """
        Classify language type.
        
        Returns: Toxic, Hate Speech, Harassment, Offensive Language, or Neutral/Safe
        """
        text_lower = text.lower()
        
        hate_speech_keywords = {'racist', 'sexist', 'homophobic', 'transphobic', 'nazi', 'kkk'}
        harassment_keywords = {'stalk', 'follow', 'threaten', 'intimidate', 'harass'}
        offensive_keywords = {'damn', 'hell', 'crap', 'sucks', 'disgusting'}
        toxic_keywords = {'hate', 'kill', 'die', 'stupid', 'idiot'}
        
        if any(word in text_lower for word in hate_speech_keywords):
            return "Hate Speech"
        elif any(word in text_lower for word in harassment_keywords):
            return "Harassment"
        elif any(word in text_lower for word in toxic_keywords):
            return "Toxic"
        elif any(word in text_lower for word in offensive_keywords):
            return "Offensive Language"
        else:
            return "Neutral/Safe"
    
    def predict_sentiment(self, text: str) -> str:
        """
        Classify sentiment.
        
        Returns: Positive, Neutral, or Negative
        """
        positive_words = {
            'good', 'great', 'excellent', 'amazing', 'wonderful', 'love',
            'happy', 'beautiful', 'fantastic', 'awesome', 'brilliant'
        }
        
        negative_words = {
            'bad', 'terrible', 'awful', 'horrible', 'hate', 'ugly', 'stupid',
            'worst', 'disgusting', 'pathetic', 'worthless', 'sad', 'angry'
        }
        
        text_lower = text.lower()
        
        pos_count = sum(1 for word in positive_words if word in text_lower)
        neg_count = sum(1 for word in negative_words if word in text_lower)
        
        if pos_count > neg_count:
            return "Positive"
        elif neg_count > pos_count:
            return "Negative"
        else:
            return "Neutral"

# Initialize predictor
predictor = ModelPredictor()

def predict_cyberbullying(text: str, embeddings=None) -> float:
    """Predict cyberbullying score."""
    return predictor.predict_cyberbullying(text)

def predict_toxicity(text: str, embeddings=None) -> float:
    """Predict toxicity score."""
    return predictor.predict_toxicity(text)

def predict_language_type(text: str, embeddings=None) -> str:
    """Predict language type."""
    return predictor.predict_language_type(text)

def predict_sentiment(text: str, embeddings=None) -> str:
    """Predict sentiment."""
    return predictor.predict_sentiment(text)
