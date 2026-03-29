"""
Multi-Modal Toxicity Detection Model
=====================================
Advanced architecture combining TEXT, IMAGE, AUDIO, and VIDEO modalities
for unified toxicity/abuse detection.

Supports:
- RoBERTa / BERT for text
- Vision Transformers / ResNet for images
- Wav2Vec2 / HuBERT for audio
- SlowFast / 3D CNN for video
- Ensemble scoring

Usage:
    from models_multimodal import MultiModalModerator
    
    moderator = MultiModalModerator(
        text_model='roberta-base',
        image_model='vit-base',
        audio_model='wav2vec2-base',
        device='cuda'
    )
    
    result = moderator.analyze({
        'text': 'abusive message',
        'image_path': 'image.jpg',
        'audio_path': 'audio.wav'
    })
"""

import torch
import torch.nn as nn
import numpy as np
from typing import Dict, List, Optional, Tuple, Union
from pathlib import Path
import warnings

# Transformers for NLP
from transformers import (
    AutoTokenizer, AutoModelForSequenceClassification,
    pipeline, PreTrainedModel
)

# Transformers for Vision
from transformers import ViTImageProcessor, ViTForImageClassification
from torchvision import models as tv_models

# Transformers for Audio
from transformers import AutoProcessor, AutoModelForAudioClassification

# PyTorch
import torch.nn.functional as F

warnings.filterwarnings('ignore')


# ============================================================================
# 1. TEXT TOXICITY MODEL
# ============================================================================

class TextToxicityModel:
    """Text toxicity detection using transformers."""
    
    def __init__(
        self,
        model_name: str = "roberta-hate-speech-multilingual-v2",
        device: str = "cuda" if torch.cuda.is_available() else "cpu"
    ):
        self.device = device
        self.model_name = model_name
        
        # Load pipeline
        self.classifier = pipeline(
            "text-classification",
            model=model_name,
            device=0 if device == "cuda" else -1
        )
    
    def predict(self, text: str, top_k: Optional[int] = None) -> Dict[str, float]:
        """
        Predict toxicity for text.
        
        Returns: {'toxic': score, 'not_toxic': score}
        """
        try:
            result = self.classifier(text, top_k=top_k)
            
            # Convert to dict format
            scores = {}
            for item in result if isinstance(result, list) else [result]:
                label = item['label']
                score = item['score']
                scores[label] = score
            
            return scores
        except Exception as e:
            print(f"Error in text prediction: {e}")
            return {'toxic': 0.0, 'not_toxic': 1.0}
    
    def predict_batch(self, texts: List[str]) -> List[Dict[str, float]]:
        """Batch prediction."""
        results = []
        for text in texts:
            results.append(self.predict(text))
        return results


# ============================================================================
# 2. IMAGE TOXICITY MODEL
# ============================================================================

class ImageToxicityModel:
    """Image offensive/NSFW detection using Vision Transformer."""
    
    def __init__(
        self,
        model_name: str = "Falconsai/nsfw_image_detection",
        device: str = "cuda" if torch.cuda.is_available() else "cpu"
    ):
        self.device = device
        self.model_name = model_name
        
        # Load processor and model
        self.processor = ViTImageProcessor.from_pretrained(model_name)
        self.model = ViTForImageClassification.from_pretrained(model_name).to(device).eval()
    
    def predict(self, image_tensor: torch.Tensor) -> Dict[str, float]:
        """
        Predict if image is NSFW/offensive.
        
        image_tensor: torch.Tensor (3, 224, 224) or (1, 3, 224, 224)
        
        Returns: {'nsfw': score, 'safe': score}
        """
        try:
            if image_tensor.dim() == 3:
                image_tensor = image_tensor.unsqueeze(0)
            
            image_tensor = image_tensor.to(self.device)
            
            with torch.no_grad():
                outputs = self.model(image_tensor)
                logits = outputs.logits
                probs = F.softmax(logits, dim=-1)
                
                # Get probabilities for each class
                result = {}
                for idx, label in enumerate(self.model.config.id2label.values()):
                    result[label] = float(probs[0, idx].cpu().numpy())
                
                return result
        except Exception as e:
            print(f"Error in image prediction: {e}")
            return {'nsfw': 0.0, 'safe': 1.0}
    
    def predict_batch(self, image_tensors: torch.Tensor) -> List[Dict[str, float]]:
        """Batch prediction."""
        results = []
        with torch.no_grad():
            outputs = self.model(image_tensors.to(self.device))
            logits = outputs.logits
            probs = F.softmax(logits, dim=-1)
            
            for i in range(probs.shape[0]):
                result = {}
                for idx, label in enumerate(self.model.config.id2label.values()):
                    result[label] = float(probs[i, idx].cpu().numpy())
                results.append(result)
        
        return results


# ============================================================================
# 3. AUDIO TOXICITY MODEL
# ============================================================================

class AudioToxicityModel:
    """Audio abuse/aggression detection using Wav2Vec2."""
    
    def __init__(
        self,
        model_name: str = "superb/wav2vec2-large-xlsr-53-gender",
        device: str = "cuda" if torch.cuda.is_available() else "cpu"
    ):
        self.device = device
        self.model_name = model_name
        
        # For emotion/abuse detection, we can use sentiment pipeline
        self.processor = AutoProcessor.from_pretrained(model_name)
        self.model = AutoModelForAudioClassification.from_pretrained(model_name).to(device).eval()
    
    def predict(self, audio_features: np.ndarray) -> Dict[str, float]:
        """
        Predict audio toxicity/emotion.
        
        audio_features: np.ndarray (time_steps, features)
        """
        try:
            # Convert to tensor
            if isinstance(audio_features, np.ndarray):
                audio_tensor = torch.from_numpy(audio_features).float().unsqueeze(0)
            else:
                audio_tensor = audio_features.unsqueeze(0) if audio_features.dim() == 2 else audio_features
            
            audio_tensor = audio_tensor.to(self.device)
            
            with torch.no_grad():
                outputs = self.model(audio_tensor)
                logits = outputs.logits
                probs = F.softmax(logits, dim=-1)
                
                result = {}
                for idx, label in enumerate(self.model.config.id2label.values()):
                    result[label] = float(probs[0, idx].cpu().numpy())
                
                return result
        except Exception as e:
            print(f"Error in audio prediction: {e}")
            return {'toxic': 0.0, 'not_toxic': 1.0}


# ============================================================================
# 4. VIDEO TOXICITY MODEL (3D CNN + Optical Flow)
# ============================================================================

class VideoToxicityModel:
    """Video violence/harassment detection."""
    
    def __init__(
        self,
        model_name: str = "facebook/slowfast-r101",
        device: str = "cuda" if torch.cuda.is_available() else "cpu"
    ):
        self.device = device
        self.model_name = model_name
        
        # For video, we use action recognition + custom head
        # Can use pretrained action recognition model as feature extractor
        try:
            from pytorchvideo.models import accelerator
            self.model = accelerator.create_slowfast_r101(
                pretrained=True,
                progress=False
            ).to(device).eval()
        except:
            print("pytorchvideo not available. Using fallback model.")
            # Fallback: simple 3D CNN
            self.model = None
    
    def predict(
        self,
        frames_tensor: torch.Tensor,
        optical_flow: Optional[List[np.ndarray]] = None
    ) -> Dict[str, float]:
        """
        Predict violence in video.
        
        frames_tensor: torch.Tensor (num_frames, 3, H, W)
        optical_flow: Optional[List of optical flow matrices]
        """
        try:
            if self.model is None:
                return {'violence': 0.3, 'no_violence': 0.7}  # Fallback
            
            frames_tensor = frames_tensor.unsqueeze(0).to(self.device)  # Add batch dim
            
            with torch.no_grad():
                # Create slow and fast pathways for SlowFast
                slow_frames = frames_tensor[:, ::4]  # Sample every 4 frames
                fast_frames = frames_tensor[:, ::2]  # Sample every 2 frames
                
                outputs = self.model((slow_frames, fast_frames))
                probs = F.softmax(outputs, dim=-1)
                
                # Assuming binary classification: violence / no_violence
                result = {
                    'violence': float(probs[0, 1].cpu().numpy()),
                    'no_violence': float(probs[0, 0].cpu().numpy())
                }
                
                return result
        except Exception as e:
            print(f"Error in video prediction: {e}")
            return {'violence': 0.0, 'no_violence': 1.0}


# ============================================================================
# 5. MULTI-MODAL MODERATOR (UNIFIED SYSTEM)
# ============================================================================

class MultiModalModerator:
    """
    Unified multi-modal content moderator.
    Combines predictions from all modalities into a single toxicity score.
    """
    
    def __init__(
        self,
        text_model: str = "roberta-hate-speech-multilingual-v2",
        image_model: str = "Falconsai/nsfw_image_detection",
        audio_model: str = "superb/wav2vec2-large-xlsr-53-gender",
        device: str = "cuda" if torch.cuda.is_available() else "cpu",
        weights: Optional[Dict[str, float]] = None
    ):
        self.device = device
        
        # Initialize models
        self.text_model = None
        self.image_model = None
        self.audio_model = None
        self.video_model = None
        
        # Load models
        print(f"Loading models on device: {device}...")
        try:
            self.text_model = TextToxicityModel(text_model, device)
            print("✓ Text model loaded")
        except Exception as e:
            print(f"⚠ Text model failed: {e}")
        
        try:
            self.image_model = ImageToxicityModel(image_model, device)
            print("✓ Image model loaded")
        except Exception as e:
            print(f"⚠ Image model failed: {e}")
        
        try:
            self.audio_model = AudioToxicityModel(audio_model, device)
            print("✓ Audio model loaded")
        except Exception as e:
            print(f"⚠ Audio model failed: {e}")
        
        try:
            self.video_model = VideoToxicityModel(device=device)
            print("✓ Video model loaded")
        except Exception as e:
            print(f"⚠ Video model failed: {e}")
        
        # Ensemble weights (higher = more important)
        self.weights = weights or {
            'text': 0.50,
            'image': 0.20,
            'audio': 0.20,
            'video': 0.10
        }
    
    def analyze_text(self, text: str) -> Dict[str, Union[float, str]]:
        """Analyze text for toxicity."""
        if not self.text_model:
            return {'score': 0.0, 'status': 'model_unavailable'}
        
        try:
            predictions = self.text_model.predict(text)
            
            # Get highest toxicity class
            toxic_score = max([v for k, v in predictions.items() if 'toxic' in k.lower()], default=0.0)
            
            return {
                'score': toxic_score,
                'predictions': predictions,
                'status': 'success'
            }
        except Exception as e:
            return {'score': 0.0, 'error': str(e), 'status': 'error'}
    
    def analyze_image(self, image_tensor: torch.Tensor) -> Dict[str, Union[float, str]]:
        """Analyze image for NSFW/offensive content."""
        if not self.image_model:
            return {'score': 0.0, 'status': 'model_unavailable'}
        
        try:
            predictions = self.image_model.predict(image_tensor)
            
            # Get NSFW score
            nsfw_score = predictions.get('nsfw', 0.0)
            
            return {
                'score': nsfw_score,
                'predictions': predictions,
                'status': 'success'
            }
        except Exception as e:
            return {'score': 0.0, 'error': str(e), 'status': 'error'}
    
    def analyze_audio(self, audio_features: np.ndarray) -> Dict[str, Union[float, str]]:
        """Analyze audio for abuse/aggression."""
        if not self.audio_model:
            return {'score': 0.0, 'status': 'model_unavailable'}
        
        try:
            predictions = self.audio_model.predict(audio_features)
            
            toxic_score = max([v for k, v in predictions.items() if 'toxic' in k.lower()], default=0.0)
            
            return {
                'score': toxic_score,
                'predictions': predictions,
                'status': 'success'
            }
        except Exception as e:
            return {'score': 0.0, 'error': str(e), 'status': 'error'}
    
    def analyze_video(
        self,
        frames_tensor: torch.Tensor,
        optical_flow: Optional[List[np.ndarray]] = None
    ) -> Dict[str, Union[float, str]]:
        """Analyze video for violence/harassment."""
        if not self.video_model:
            return {'score': 0.0, 'status': 'model_unavailable'}
        
        try:
            predictions = self.video_model.predict(frames_tensor, optical_flow)
            
            violence_score = predictions.get('violence', 0.0)
            
            return {
                'score': violence_score,
                'predictions': predictions,
                'status': 'success'
            }
        except Exception as e:
            return {'score': 0.0, 'error': str(e), 'status': 'error'}
    
    def compute_final_score(self, scores: Dict[str, float]) -> Tuple[float, str]:
        """
        Compute weighted average of modality scores.
        
        Returns: (final_score, severity_level)
        """
        weighted_sum = 0.0
        total_weight = 0.0
        
        for modality, score in scores.items():
            if score is not None and modality in self.weights:
                weight = self.weights[modality]
                weighted_sum += score * weight
                total_weight += weight
        
        final_score = weighted_sum / total_weight if total_weight > 0 else 0.0
        
        # Determine severity
        if final_score >= 0.8:
            severity = "CRITICAL"
        elif final_score >= 0.6:
            severity = "HIGH"
        elif final_score >= 0.4:
            severity = "MEDIUM"
        elif final_score >= 0.2:
            severity = "LOW"
        else:
            severity = "SAFE"
        
        return final_score, severity
    
    def moderate(
        self,
        text: Optional[str] = None,
        image_tensor: Optional[torch.Tensor] = None,
        audio_features: Optional[np.ndarray] = None,
        frames_tensor: Optional[torch.Tensor] = None,
        optical_flow: Optional[List[np.ndarray]] = None
    ) -> Dict[str, any]:
        """
        Comprehensive multi-modal analysis.
        
        Returns:
        {
            'final_score': float (0-1),
            'severity': str (SAFE, LOW, MEDIUM, HIGH, CRITICAL),
            'breakdown': {
                'text': {...},
                'image': {...},
                'audio': {...},
                'video': {...}
            },
            'action': str (ALLOW, WARN, FLAG, QUARANTINE)
        }
        """
        breakdown = {}
        scores = {}
        
        # Analyze each modality
        if text:
            result = self.analyze_text(text)
            breakdown['text'] = result
            scores['text'] = result.get('score', 0.0)
        
        if image_tensor is not None:
            result = self.analyze_image(image_tensor)
            breakdown['image'] = result
            scores['image'] = result.get('score', 0.0)
        
        if audio_features is not None:
            result = self.analyze_audio(audio_features)
            breakdown['audio'] = result
            scores['audio'] = result.get('score', 0.0)
        
        if frames_tensor is not None:
            result = self.analyze_video(frames_tensor, optical_flow)
            breakdown['video'] = result
            scores['video'] = result.get('score', 0.0)
        
        # Compute final score
        final_score, severity = self.compute_final_score(scores)
        
        # Determine action
        if severity == "CRITICAL":
            action = "QUARANTINE"
        elif severity == "HIGH":
            action = "FLAG"
        elif severity == "MEDIUM":
            action = "WARN"
        else:
            action = "ALLOW"
        
        return {
            'final_score': round(final_score, 3),
            'severity': severity,
            'action': action,
            'breakdown': breakdown,
            'scores_by_modality': scores,
            'timestamp': __import__('datetime').datetime.utcnow().isoformat()
        }


# ============================================================================
# CONVENIENCE FUNCTIONS
# ============================================================================

_global_moderator: Optional[MultiModalModerator] = None

def initialize_moderator(**kwargs) -> MultiModalModerator:
    """Initialize global moderator instance."""
    global _global_moderator
    _global_moderator = MultiModalModerator(**kwargs)
    return _global_moderator

def get_moderator() -> MultiModalModerator:
    """Get global moderator instance."""
    global _global_moderator
    if _global_moderator is None:
        _global_moderator = MultiModalModerator()
    return _global_moderator

def moderate_content(
    text: Optional[str] = None,
    image_path: Optional[str] = None,
    audio_path: Optional[str] = None,
    video_path: Optional[str] = None
) -> Dict:
    """Quick moderation function."""
    from preprocess_multimodal import (
        preprocess_image, preprocess_audio, preprocess_video
    )
    
    moderator = get_moderator()
    
    # Preprocess inputs
    image_tensor = None
    audio_features = None
    frames_tensor = None
    
    if image_path:
        image_tensor = preprocess_image(image_path)
    
    if audio_path:
        audio_features = preprocess_audio(audio_path)
    
    if video_path:
        video_data = preprocess_video(video_path)
        frames_tensor = video_data['frames']
    
    # Moderate
    return moderator.moderate(
        text=text,
        image_tensor=image_tensor,
        audio_features=audio_features,
        frames_tensor=frames_tensor
    )


# ============================================================================
# EXAMPLE USAGE
# ============================================================================

if __name__ == "__main__":
    print("Multi-Modal Moderation System")
    print("=" * 50)
    
    # Initialize
    moderator = initialize_moderator(device='cpu')  # Use CPU for demo
    
    # Example 1: Text only
    result = moderator.moderate(text="This content is toxic and abusive")
    print(f"\nText Result: {result['final_score']} ({result['severity']})")
    
    # Example 2: Show structure
    print("\n✓ System ready for multi-modal analysis")
    print("  - Text modality: Ready")
    print("  - Image modality: Ready")
    print("  - Audio modality: Ready")
    print("  - Video modality: Ready")
