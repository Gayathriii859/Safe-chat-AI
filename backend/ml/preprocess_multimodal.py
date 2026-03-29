"""
Multi-Modal Preprocessing Pipeline
===================================
Comprehensive preprocessing for TEXT, IMAGE, AUDIO, VIDEO, and DOCUMENT modalities.
Optimized for toxicity detection models.

Usage:
    from preprocess_multimodal import *
    
    # Text
    text_processed = preprocess_text("Hey you stupid idiot!")
    
    # Image
    image_tensor = preprocess_image("image.jpg")
    
    # Audio
    audio_feats = preprocess_audio("audio.wav")
    
    # Video
    video_frames, audio = preprocess_video("video.mp4")
"""

import os
import sys
import warnings
from pathlib import Path
from typing import Union, Tuple, List, Dict, Any

import numpy as np
import pandas as pd
import torch
import torchvision.transforms as transforms
from PIL import Image
import librosa
import soundfile as sf
from scipy import signal
from scipy.fft import fft

# NLP preprocessing
import re
import string
from nltk.tokenize import sent_tokenize, word_tokenize
from nltk.corpus import stopwords
from nltk.stem import PorterStemmer, WordNetLemmatizer
import nltk

# Video processing
import cv2
from moviepy.editor import VideoFileClip

warnings.filterwarnings('ignore')

# Download required NLTK data
try:
    nltk.data.find('tokenizers/punkt')
except LookupError:
    nltk.download('punkt')

try:
    nltk.data.find('corpora/stopwords')
except LookupError:
    nltk.download('stopwords')

try:
    nltk.data.find('corpora/wordnet')
except LookupError:
    nltk.download('wordnet')


# ============================================================================
# 1. TEXT PREPROCESSING
# ============================================================================

class TextPreprocessor:
    """Advanced text preprocessing for toxicity detection."""
    
    def __init__(self, remove_stopwords=False, lemmatize=True, max_length=512):
        self.remove_stopwords = remove_stopwords
        self.lemmatize = lemmatize
        self.max_length = max_length
        self.stemmer = PorterStemmer()
        self.lemmatizer = WordNetLemmatizer()
        self.stop_words = set(stopwords.words('english')) if remove_stopwords else set()
        
    def clean_text(self, text: str) -> str:
        """
        Clean text: lowercase, remove URLs, emails, special chars, etc.
        """
        if not isinstance(text, str):
            return ""
        
        # Lowercase
        text = text.lower()
        
        # Remove URLs
        text = re.sub(r'http\S+|www\S+|https\S+', '', text, flags=re.MULTILINE)
        
        # Remove email addresses
        text = re.sub(r'\S+@\S+', '', text)
        
        # Remove HTML tags
        text = re.sub(r'<[^>]+>', '', text)
        
        # Remove extra whitespace
        text = re.sub(r'\s+', ' ', text).strip()
        
        return text
    
    def normalize_text(self, text: str) -> str:
        """
        Normalize text: expand contractions, handle repeating chars, etc.
        """
        # Expand contractions
        contractions_dict = {
            "ain't": "am not",
            "aren't": "are not",
            "can't": "cannot",
            "couldn't": "could not",
            "didn't": "did not",
            "doesn't": "does not",
            "don't": "do not",
            "hadn't": "had not",
            "hasn't": "has not",
            "haven't": "have not",
            "he'd": "he would",
            "he'll": "he will",
            "he's": "he is",
            "i'd": "i would",
            "i'll": "i will",
            "i'm": "i am",
            "i've": "i have",
            "isn't": "is not",
            "it'd": "it would",
            "it'll": "it will",
            "it's": "it is",
            "shouldn't": "should not",
            "that's": "that is",
            "they'd": "they would",
            "they'll": "they will",
            "they're": "they are",
            "they've": "they have",
            "wasn't": "was not",
            "we'd": "we would",
            "we'll": "we will",
            "we're": "we are",
            "we've": "we have",
            "weren't": "were not",
            "what's": "what is",
            "won't": "will not",
            "wouldn't": "would not",
            "you'd": "you would",
            "you'll": "you will",
            "you're": "you are",
            "you've": "you have",
        }
        
        for contraction, expansion in contractions_dict.items():
            text = re.sub(r'\b' + contraction + r'\b', expansion, text)
        
        # Reduce repeating characters (e.g., "hellooo" -> "hello")
        text = re.sub(r'(.)\1{2,}', r'\1\1', text)
        
        # Remove extra punctuation
        text = re.sub(r'[!?]{2,}', lambda x: x.group(0)[0], text)
        
        return text
    
    def tokenize_and_filter(self, text: str) -> List[str]:
        """
        Tokenize and filter text.
        """
        tokens = word_tokenize(text)
        
        # Remove punctuation-only tokens
        tokens = [t for t in tokens if any(c.isalnum() for c in t)]
        
        # Remove stopwords if enabled
        if self.remove_stopwords:
            tokens = [t for t in tokens if t not in self.stop_words]
        
        # Lemmatize or stem
        if self.lemmatize:
            tokens = [self.lemmatizer.lemmatize(t) for t in tokens]
        else:
            tokens = [self.stemmer.stem(t) for t in tokens]
        
        return tokens
    
    def preprocess(self, text: str) -> str:
        """
        Full preprocessing pipeline.
        """
        text = self.clean_text(text)
        text = self.normalize_text(text)
        
        if self.lemmatize or self.remove_stopwords:
            tokens = self.tokenize_and_filter(text)
            text = ' '.join(tokens)
        
        # Truncate to max length
        words = text.split()
        text = ' '.join(words[:self.max_length])
        
        return text


def preprocess_text(
    text: str,
    remove_stopwords: bool = False,
    lemmatize: bool = True,
    max_length: int = 512
) -> str:
    """
    Quick text preprocessing function.
    """
    processor = TextPreprocessor(
        remove_stopwords=remove_stopwords,
        lemmatize=lemmatize,
        max_length=max_length
    )
    return processor.preprocess(text)


# ============================================================================
# 2. IMAGE PREPROCESSING
# ============================================================================

class ImagePreprocessor:
    """Image preprocessing for offensive/NSFW detection."""
    
    def __init__(self, target_size: Tuple[int, int] = (224, 224), model_type: str = "vit"):
        self.target_size = target_size
        self.model_type = model_type
        
        # Standard ImageNet normalization
        self.normalize = transforms.Normalize(
            mean=[0.485, 0.456, 0.406],
            std=[0.229, 0.224, 0.225]
        )
        
    def load_image(self, image_path: Union[str, Path]) -> Image.Image:
        """Load image from file."""
        return Image.open(image_path).convert('RGB')
    
    def resize_image(self, image: Image.Image) -> Image.Image:
        """Resize image to target size, preserving aspect ratio."""
        image.thumbnail(self.target_size, Image.Resampling.LANCZOS)
        # Create white background and paste center
        bg = Image.new('RGB', self.target_size, (255, 255, 255))
        offset = ((self.target_size[0] - image.size[0]) // 2,
                  (self.target_size[1] - image.size[1]) // 2)
        bg.paste(image, offset)
        return bg
    
    def apply_augmentation(self, image: Image.Image) -> Image.Image:
        """Light augmentation for robustness."""
        transform = transforms.Compose([
            transforms.ColorJitter(brightness=0.1, contrast=0.1, saturation=0.1),
            transforms.RandomRotation(degrees=5),
            transforms.GaussianBlur(kernel_size=3, sigma=(0.1, 0.2)),
        ])
        return transform(image)
    
    def image_to_tensor(self, image: Image.Image) -> torch.Tensor:
        """Convert PIL image to normalized tensor."""
        transform = transforms.Compose([
            transforms.ToTensor(),
            self.normalize
        ])
        return transform(image)
    
    def preprocess(
        self,
        image_path: Union[str, Path],
        augment: bool = False
    ) -> torch.Tensor:
        """Full image preprocessing pipeline."""
        image = self.load_image(image_path)
        image = self.resize_image(image)
        
        if augment:
            image = self.apply_augmentation(image)
        
        tensor = self.image_to_tensor(image)
        return tensor
    
    def batch_preprocess(
        self,
        image_paths: List[Union[str, Path]],
        augment: bool = False
    ) -> torch.Tensor:
        """Preprocess batch of images."""
        tensors = []
        for path in image_paths:
            tensor = self.preprocess(path, augment=augment)
            tensors.append(tensor)
        return torch.stack(tensors)


def preprocess_image(
    image_path: Union[str, Path],
    target_size: Tuple[int, int] = (224, 224),
    augment: bool = False
) -> torch.Tensor:
    """Quick image preprocessing function."""
    processor = ImagePreprocessor(target_size=target_size)
    return processor.preprocess(image_path, augment=augment)


# ============================================================================
# 3. AUDIO PREPROCESSING
# ============================================================================

class AudioPreprocessor:
    """Audio preprocessing for abuse/aggression detection."""
    
    def __init__(self, sr: int = 16000, n_mels: int = 64, n_fft: int = 2048):
        self.sr = sr  # Sample rate
        self.n_mels = n_mels
        self.n_fft = n_fft
        
    def load_audio(self, audio_path: Union[str, Path]) -> Tuple[np.ndarray, int]:
        """Load audio file."""
        y, sr = librosa.load(audio_path, sr=self.sr)
        return y, sr
    
    def extract_mfcc(self, y: np.ndarray, sr: int, n_mfcc: int = 13) -> np.ndarray:
        """Extract MFCC features."""
        mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=n_mfcc, n_fft=self.n_fft)
        return mfcc.T  # Transpose to (time, features)
    
    def extract_mel_spectrogram(self, y: np.ndarray, sr: int) -> np.ndarray:
        """Extract Mel-spectrogram."""
        mel_spec = librosa.feature.melspectrogram(y=y, sr=sr, n_fft=self.n_fft, n_mels=self.n_mels)
        mel_spec_db = librosa.power_to_db(mel_spec, ref=np.max)
        return mel_spec_db.T  # (time, mels)
    
    def extract_chroma(self, y: np.ndarray, sr: int) -> np.ndarray:
        """Extract chroma features (emotional content)."""
        chroma = librosa.feature.chroma_stft(y=y, sr=sr, n_fft=self.n_fft)
        return chroma.T  # (time, 12)
    
    def extract_zero_crossing_rate(self, y: np.ndarray) -> float:
        """Extract zero-crossing rate (indicates fricative/harsh sounds)."""
        zcr = np.mean(librosa.feature.zero_crossing_rate(y))
        return zcr
    
    def extract_rms_energy(self, y: np.ndarray) -> np.ndarray:
        """Extract RMS energy (loudness)."""
        rms = librosa.feature.rms(y=y)[0]
        return rms
    
    def extract_spectral_centroid(self, y: np.ndarray, sr: int) -> np.ndarray:
        """Extract spectral centroid (brightness)."""
        centroid = librosa.feature.spectral_centroid(y=y, sr=sr)[0]
        return centroid
    
    def detect_silence(
        self,
        y: np.ndarray,
        sr: int,
        threshold_db: float = -40
    ) -> Tuple[List[float], List[float]]:
        """Detect silence intervals."""
        S = librosa.feature.melspectrogram(y=y, sr=sr)
        S_db = librosa.power_to_db(S, ref=np.max)
        
        # Aggregate across frequency bins
        power = np.mean(S_db, axis=0)
        
        # Find silence
        is_silent = power < threshold_db
        
        # Get timestamps
        times = librosa.frames_to_time(np.arange(len(power)), sr=sr)
        silence_timestamps = times[is_silent]
        
        return silence_timestamps, power
    
    def extract_all_features(self, y: np.ndarray, sr: int) -> Dict[str, np.ndarray]:
        """Extract all audio features in one go."""
        features = {
            'mfcc': self.extract_mfcc(y, sr),
            'mel_spectrogram': self.extract_mel_spectrogram(y, sr),
            'chroma': self.extract_chroma(y, sr),
            'zero_crossing_rate': self.extract_zero_crossing_rate(y),
            'rms_energy': self.extract_rms_energy(y),
            'spectral_centroid': self.extract_spectral_centroid(y, sr),
        }
        return features
    
    def preprocess(
        self,
        audio_path: Union[str, Path],
        feature_type: str = 'mel_spectrogram'
    ) -> np.ndarray:
        """
        Preprocess audio to features.
        feature_type: 'mfcc', 'mel_spectrogram', 'chroma', or 'all'
        """
        y, sr = self.load_audio(audio_path)
        
        if feature_type == 'mfcc':
            features = self.extract_mfcc(y, sr)
        elif feature_type == 'mel_spectrogram':
            features = self.extract_mel_spectrogram(y, sr)
        elif feature_type == 'chroma':
            features = self.extract_chroma(y, sr)
        elif feature_type == 'all':
            features = self.extract_all_features(y, sr)
        else:
            raise ValueError(f"Unknown feature type: {feature_type}")
        
        return features


def preprocess_audio(
    audio_path: Union[str, Path],
    sr: int = 16000,
    feature_type: str = 'mel_spectrogram'
) -> np.ndarray:
    """Quick audio preprocessing function."""
    processor = AudioPreprocessor(sr=sr)
    return processor.preprocess(audio_path, feature_type=feature_type)


# ============================================================================
# 4. VIDEO PREPROCESSING
# ============================================================================

class VideoPreprocessor:
    """Video preprocessing for violence/harassment detection."""
    
    def __init__(self, target_size: Tuple[int, int] = (224, 224), fps: int = 10):
        self.target_size = target_size
        self.fps = fps
        self.image_processor = ImagePreprocessor(target_size=target_size)
        self.audio_processor = AudioPreprocessor()
        
    def load_video(self, video_path: Union[str, Path]) -> cv2.VideoCapture:
        """Load video file."""
        return cv2.VideoCapture(str(video_path))
    
    def extract_frames(
        self,
        video_path: Union[str, Path],
        sample_every_n_frames: int = 1,
        max_frames: int = None
    ) -> Tuple[List[np.ndarray], float, int]:
        """Extract frames from video."""
        cap = self.load_video(video_path)
        fps_original = cap.get(cv2.CAP_PROP_FPS)
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        
        frames = []
        frame_idx = 0
        
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            
            if frame_idx % sample_every_n_frames == 0:
                frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                frame_resized = cv2.resize(frame_rgb, self.target_size)
                frames.append(frame_resized)
                
                if max_frames and len(frames) >= max_frames:
                    break
            
            frame_idx += 1
        
        cap.release()
        return frames, fps_original, frame_count
    
    def extract_optical_flow(
        self,
        frames: List[np.ndarray]
    ) -> List[np.ndarray]:
        """Extract optical flow (motion) between frames."""
        flow_frames = []
        
        for i in range(len(frames) - 1):
            frame1_gray = cv2.cvtColor(frames[i], cv2.COLOR_RGB2GRAY)
            frame2_gray = cv2.cvtColor(frames[i + 1], cv2.COLOR_RGB2GRAY)
            
            # Calculate optical flow
            flow = cv2.calcOpticalFlowFarneback(
                frame1_gray, frame2_gray,
                None, 0.5, 3, 15, 3, 5, 1.2, 0
            )
            flow_frames.append(flow)
        
        return flow_frames
    
    def frames_to_tensor_batch(self, frames: List[np.ndarray]) -> torch.Tensor:
        """Convert frames to tensor batch."""
        tensors = []
        for frame in frames:
            # Convert to PIL and preprocess
            pil_frame = Image.fromarray(frame.astype('uint8'))
            tensor = self.image_processor.image_to_tensor(pil_frame)
            tensors.append(tensor)
        
        return torch.stack(tensors)
    
    def extract_audio(self, video_path: Union[str, Path]) -> Tuple[np.ndarray, int]:
        """Extract audio from video."""
        try:
            video = VideoFileClip(str(video_path))
            if video.audio is None:
                return np.array([]), 0
            
            audio_array = video.audio.to_soundarray(fps=self.audio_processor.sr)
            # Convert stereo to mono if needed
            if len(audio_array.shape) > 1:
                audio_array = np.mean(audio_array, axis=1)
            
            video.close()
            return audio_array, self.audio_processor.sr
        except Exception as e:
            print(f"Error extracting audio: {e}")
            return np.array([]), 0
    
    def preprocess(
        self,
        video_path: Union[str, Path],
        sample_every_n_frames: int = 3,
        max_frames: int = 30,
        extract_audio: bool = True
    ) -> Dict[str, Any]:
        """
        Full video preprocessing pipeline.
        
        Returns:
        {
            'frames': torch.Tensor (frames, 3, H, W),
            'optical_flow': List of flow matrices,
            'audio': np.ndarray or None,
            'audio_sr': int,
            'fps': float,
            'metadata': {...}
        }
        """
        frames, fps, frame_count = self.extract_frames(
            video_path,
            sample_every_n_frames=sample_every_n_frames,
            max_frames=max_frames
        )
        
        optical_flow = self.extract_optical_flow(frames)
        frames_tensor = self.frames_to_tensor_batch(frames)
        
        audio, audio_sr = (None, 0)
        if extract_audio:
            audio, audio_sr = self.extract_audio(video_path)
        
        return {
            'frames': frames_tensor,
            'optical_flow': optical_flow,
            'audio': audio,
            'audio_sr': audio_sr,
            'fps': fps,
            'num_frames': len(frames),
            'frame_count': frame_count,
            'metadata': {
                'sample_every_n': sample_every_n_frames,
                'max_frames': max_frames,
            }
        }


def preprocess_video(
    video_path: Union[str, Path],
    target_size: Tuple[int, int] = (224, 224),
    sample_every_n_frames: int = 3,
    max_frames: int = 30
) -> Dict[str, Any]:
    """Quick video preprocessing function."""
    processor = VideoPreprocessor(target_size=target_size)
    return processor.preprocess(
        video_path,
        sample_every_n_frames=sample_every_n_frames,
        max_frames=max_frames
    )


# ============================================================================
# 5. DOCUMENT PREPROCESSING
# ============================================================================

class DocumentPreprocessor:
    """Document preprocessing for chat logs, PDFs, emails."""
    
    def __init__(self):
        self.text_processor = TextPreprocessor()
        
    def extract_text_from_pdf(self, pdf_path: Union[str, Path]) -> str:
        """Extract text from PDF."""
        try:
            import PyPDF2
            with open(pdf_path, 'rb') as f:
                reader = PyPDF2.PdfReader(f)
                text = ''.join([page.extract_text() for page in reader.pages])
            return text
        except ImportError:
            print("PyPDF2 not installed. Install with: pip install PyPDF2")
            return ""
    
    def extract_text_from_docx(self, docx_path: Union[str, Path]) -> str:
        """Extract text from DOCX."""
        try:
            from docx import Document
            doc = Document(docx_path)
            text = '\n'.join([para.text for para in doc.paragraphs])
            return text
        except ImportError:
            print("python-docx not installed. Install with: pip install python-docx")
            return ""
    
    def parse_email(self, eml_path: Union[str, Path]) -> Dict[str, str]:
        """Parse email file."""
        import email
        
        with open(eml_path, 'r', encoding='utf-8', errors='ignore') as f:
            msg = email.message_from_file(f)
        
        return {
            'from': msg.get('From', ''),
            'to': msg.get('To', ''),
            'subject': msg.get('Subject', ''),
            'body': msg.get_payload(decode=True).decode('utf-8', errors='ignore') if msg.get_payload() else '',
        }
    
    def parse_chat_log(self, txt_path: Union[str, Path]) -> List[Dict[str, str]]:
        """Parse simple chat log (one message per line)."""
        messages = []
        with open(txt_path, 'r', encoding='utf-8', errors='ignore') as f:
            for line in f:
                line = line.strip()
                if line:
                    # Basic format: "User: message"
                    if ':' in line:
                        user, msg = line.split(':', 1)
                        messages.append({
                            'user': user.strip(),
                            'message': msg.strip()
                        })
        return messages
    
    def preprocess(self, doc_path: Union[str, Path]) -> str:
        """
        Load and preprocess document based on file type.
        """
        doc_path = Path(doc_path)
        suffix = doc_path.suffix.lower()
        
        if suffix == '.pdf':
            text = self.extract_text_from_pdf(doc_path)
        elif suffix == '.docx':
            text = self.extract_text_from_docx(doc_path)
        elif suffix == '.eml':
            email_data = self.parse_email(doc_path)
            text = f"{email_data['subject']} {email_data['body']}"
        elif suffix == '.txt':
            with open(doc_path, 'r', encoding='utf-8', errors='ignore') as f:
                text = f.read()
        else:
            raise ValueError(f"Unsupported document format: {suffix}")
        
        # Apply text preprocessing
        return self.text_processor.preprocess(text)


def preprocess_document(doc_path: Union[str, Path]) -> str:
    """Quick document preprocessing function."""
    processor = DocumentPreprocessor()
    return processor.preprocess(doc_path)


# ============================================================================
# BATCH PROCESSING UTILITIES
# ============================================================================

class BatchPreprocessor:
    """Batch processing for multiple files."""
    
    def __init__(self, num_workers: int = 4):
        self.num_workers = num_workers
        self.text_proc = TextPreprocessor()
        self.image_proc = ImagePreprocessor()
        self.audio_proc = AudioPreprocessor()
        self.video_proc = VideoPreprocessor()
        self.doc_proc = DocumentPreprocessor()
    
    def process_text_batch(self, texts: List[str]) -> List[str]:
        """Preprocess batch of texts."""
        return [self.text_proc.preprocess(t) for t in texts]
    
    def process_image_batch(self, image_paths: List[str]) -> torch.Tensor:
        """Preprocess batch of images."""
        return self.image_proc.batch_preprocess(image_paths)
    
    def process_audio_batch(self, audio_paths: List[str]) -> List[np.ndarray]:
        """Preprocess batch of audios."""
        return [self.audio_proc.preprocess(p) for p in audio_paths]
    
    def process_mixed_batch(self, data: List[Dict]) -> Dict[str, Any]:
        """
        Process batch with mixed modalities.
        
        data: [
            {'type': 'text', 'content': '...'},
            {'type': 'image', 'content': 'path/to/image.jpg'},
            {'type': 'audio', 'content': 'path/to/audio.wav'},
        ]
        """
        results = {
            'text': [],
            'image': [],
            'audio': [],
            'metadata': []
        }
        
        for item in data:
            item_type = item.get('type')
            content = item.get('content')
            
            try:
                if item_type == 'text':
                    results['text'].append(self.text_proc.preprocess(content))
                elif item_type == 'image':
                    results['image'].append(self.image_proc.preprocess(content))
                elif item_type == 'audio':
                    results['audio'].append(self.audio_proc.preprocess(content))
                
                results['metadata'].append({'type': item_type, 'status': 'success'})
            except Exception as e:
                results['metadata'].append({'type': item_type, 'status': 'error', 'error': str(e)})
        
        return results


# ============================================================================
# EXAMPLE USAGE
# ============================================================================

if __name__ == "__main__":
    print("Multi-Modal Preprocessing Module")
    print("=" * 50)
    
    # Example 1: Text preprocessing
    text = "Hey you stupid idiot!!! What the f*** is wrong with you??? 🤬"
    processed_text = preprocess_text(text)
    print(f"\nOriginal: {text}")
    print(f"Processed: {processed_text}")
    
    # Example 2: Create sample audio for testing
    print("\n✓ Audio preprocessing ready")
    print("✓ Image preprocessing ready")
    print("✓ Video preprocessing ready")
    print("✓ Document preprocessing ready")
