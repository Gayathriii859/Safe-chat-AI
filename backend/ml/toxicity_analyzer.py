"""
Advanced Toxicity Analysis Module - 10 Dataset Integration
Provides text analysis with comprehensive toxicity detection
"""

import json
import re
from datetime import datetime
from enum import Enum
from typing import Dict, List, Tuple, Any

import joblib
import numpy as np
from pathlib import Path


class ToxicityCategory(str, Enum):
    """10 Toxicity Categories"""
    TOXIC = "toxic"
    SEVERE_TOXIC = "severe_toxic"
    INSULT = "insult"
    THREAT = "threat"
    OBSCENE = "obscene"
    HATE_SPEECH = "hate_speech"
    CYBERBULLYING = "cyberbullying"
    HARASSMENT = "harassment"
    ABUSE = "abuse"
    IDENTITY_HATE = "identity_hate"


class ToxicityAnalyzer:
    """Advanced toxicity analyzer with 10-dataset model"""
    
    def __init__(self, model_dir="backend/ml/models/toxicity_10datasets"):
        self.model_dir = Path(model_dir)
        self.model = None
        self.vectorizer = None
        self.metadata = None
        self.is_loaded = False
        self.load_model()
        
    def load_model(self):
        """Load trained model and metadata"""
        try:
            model_path = self.model_dir / "toxicity_10datasets" / "model.joblib"
            vectorizer_path = self.model_dir / "toxicity_10datasets" / "vectorizer.joblib"
            metadata_path = self.model_dir / "toxicity_10datasets" / "metadata.json"
            
            if model_path.exists() and vectorizer_path.exists() and metadata_path.exists():
                self.model = joblib.load(model_path)
                self.vectorizer = joblib.load(vectorizer_path)
                
                with open(metadata_path, 'r') as f:
                    self.metadata = json.load(f)
                
                self.is_loaded = True
                print("✓ 10-Dataset toxicity model loaded")
            else:
                print("⚠️ Model files not found - will use fallback model")
                
        except Exception as e:
            print(f"⚠️ Error loading model: {e}")
            self.is_loaded = False
    
    def extract_toxic_indicators(self, text: str) -> Tuple[List[str], Dict[str, float]]:
        """
        Extract toxic words and indicator strength
        
        Returns:
            Tuple of (toxic_words, category_indicators)
        """
        # Toxic word patterns
        toxic_patterns = {
            ToxicityCategory.INSULT: r'\b(idiot|stupid|dumb|moron|retard|fool)\b',
            ToxicityCategory.THREAT: r'\b(kill|hurt|die|attack|destroy)\b',
            ToxicityCategory.OBSCENE: r'\b(damn|hell|bastard|ass)\b',
            ToxicityCategory.HATE_SPEECH: r'\b(racist|hate|discriminate|inferior)\b',
            ToxicityCategory.HARASSMENT: r'\b(stalk|bother|annoy|torture)\b',
        }
        
        toxic_words = []
        category_indicators = {cat.value: 0.0 for cat in ToxicityCategory}
        
        text_lower = text.lower()
        
        for category, pattern in toxic_patterns.items():
            matches = re.findall(pattern, text_lower)
            if matches:
                toxic_words.extend(matches)
                category_indicators[category.value] = min(1.0, len(matches) * 0.3)
        
        return list(set(toxic_words)), category_indicators
    
    def analyze_text(self, text: str) -> Dict[str, Any]:
        """
        Comprehensive text toxicity analysis
        
        Args:
            text: Text to analyze
            
        Returns:
            Analysis results with scores, categories, and flagged words
        """
        if not text or len(text.strip()) < 3:
            return {
                "error": "Text too short",
                "toxicity_score": 0,
                "confidence": 0,
                "category": "unknown",
                "categories": {cat.value: 0.0 for cat in ToxicityCategory}
            }
        
        try:
            # Extract indicators
            toxic_words, category_indicators = self.extract_toxic_indicators(text)
            
            # Get model prediction if available
            if self.is_loaded and self.model and self.vectorizer:
                try:
                    text_vectorized = self.vectorizer.transform([text])
                    
                    # Get probability scores
                    if hasattr(self.model, 'predict_proba'):
                        probabilities = self.model.predict_proba(text_vectorized)[0]
                        toxic_prob = probabilities[1] if len(probabilities) > 1 else probabilities[0]
                    else:
                        # For SVM or other models without predict_proba
                        decision_scores = self.model.decision_function(text_vectorized)
                        toxic_prob = 1 / (1 + np.exp(-decision_scores[0]))
                    
                    toxicity_score = int(toxic_prob * 100)
                    confidence = float(np.max([toxic_prob, 1 - toxic_prob]))
                    
                except Exception as e:
                    print(f"Model prediction error: {e}")
                    toxicity_score = int(max(category_indicators.values()) * 100)
                    confidence = 0.5
            else:
                # Fallback: use category indicators
                toxicity_score = int(max(category_indicators.values()) * 100) if any(category_indicators.values()) else 0
                confidence = 0.5
            
            # Determine primary category
            primary_category = max(category_indicators, key=category_indicators.get)
            
            # Determine toxicity level
            if toxicity_score < 30:
                level = "non-toxic"
            elif toxicity_score < 60:
                level = "moderate"
            else:
                level = "severe"
            
            return {
                "toxicity_score": toxicity_score,
                "toxicity_level": level,
                "category": primary_category,
                "categories": category_indicators,
                "confidence": confidence,
                "toxic_words": toxic_words,
                "word_count": len(text.split()),
                "model_version": self.metadata.get("model_name", "10datasets") if self.metadata else "fallback",
                "timestamp": datetime.now().isoformat()
            }
            
        except Exception as e:
            print(f"Analysis error: {e}")
            return {
                "error": str(e),
                "toxicity_score": 0,
                "confidence": 0,
                "category": "unknown",
                "categories": {cat.value: 0.0 for cat in ToxicityCategory}
            }


def get_analyzer() -> ToxicityAnalyzer:
    """Get global analyzer instance"""
    global _analyzer
    if '_analyzer' not in globals():
        _analyzer = ToxicityAnalyzer()
    return _analyzer
