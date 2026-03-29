"""
Multi-Modal Moderation API Server
==================================
FastAPI service for real-time toxicity detection across TEXT, IMAGE, AUDIO, and VIDEO.

Endpoints:
- POST /analyze/text - Analyze text for toxicity
- POST /analyze/image - Analyze image for NSFW/offensive content
- POST /analyze/audio - Analyze audio for abusive/aggressive speech
- POST /analyze/video - Analyze video for violence/harassment
- POST /analyze/multimodal - Unified multi-modal analysis
- GET /health - Health check
- GET /metrics - Model performance metrics

Usage:
    uvicorn multimodal_api_server:app --host 0.0.0.0 --port 8001 --reload
"""

import os
import sys
from pathlib import Path
from typing import Optional, List
from datetime import datetime
import json
import logging

# FastAPI
from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn

# ML models
import torch
import numpy as np
from models_multimodal import MultiModalModerator, initialize_moderator, get_moderator
from preprocess_multimodal import (
    preprocess_text, preprocess_image, preprocess_audio, preprocess_video
)

# ============================================================================
# SETUP
# ============================================================================

# Logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Create FastAPI app
app = FastAPI(
    title="Safe-Chat AI: Multi-Modal Moderation API",
    description="Real-time AI moderation for text, images, audio, and video",
    version="1.0.0"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global state
moderator: Optional[MultiModalModerator] = None
stats = {
    'text_analyzed': 0,
    'image_analyzed': 0,
    'audio_analyzed': 0,
    'video_analyzed': 0,
    'total_toxic_detected': 0,
    'api_start_time': datetime.utcnow().isoformat()
}


# ============================================================================
# DATA MODELS
# ============================================================================

class TextRequest(BaseModel):
    """Text analysis request."""
    text: str
    language: Optional[str] = "en"

class TextResponse(BaseModel):
    """Text analysis response."""
    final_score: float
    severity: str
    action: str
    breakdown: dict
    timestamp: str

class ImageRequest(BaseModel):
    """Image analysis request metadata."""
    description: Optional[str] = None

class AudioRequest(BaseModel):
    """Audio analysis request metadata."""
    duration_seconds: Optional[float] = None

class MultiModalRequest(BaseModel):
    """Multi-modal analysis request."""
    text: Optional[str] = None
    image_url: Optional[str] = None
    audio_url: Optional[str] = None
    video_url: Optional[str] = None
    user_id: Optional[str] = None
    conversation_id: Optional[str] = None

class AnalysisResponse(BaseModel):
    """Generic analysis response."""
    final_score: float
    severity: str
    action: str
    breakdown: dict
    scores_by_modality: dict
    timestamp: str


# ============================================================================
# INITIALIZATION
# ============================================================================

@app.on_event("startup")
async def startup_event():
    """Initialize models on startup."""
    global moderator
    logger.info("Initializing Multi-Modal Moderator...")
    
    try:
        device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info(f"Using device: {device}")
        
        moderator = initialize_moderator(device=device)
        logger.info("✓ All models initialized successfully")
        
    except Exception as e:
        logger.error(f"✗ Error initializing models: {e}")
        logger.warning("Continuing with degraded mode...")

@app.on_event("shutdown")
async def shutdown_event():
    """Cleanup on shutdown."""
    logger.info("Shutting down...")
    # GPU cleanup
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


# ============================================================================
# HEALTH & METRICS
# ============================================================================

@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "models_loaded": moderator is not None,
        "device": str(torch.cuda.get_device_name(0)) if torch.cuda.is_available() else "CPU",
        "timestamp": datetime.utcnow().isoformat()
    }

@app.get("/metrics")
async def get_metrics():
    """Get API metrics."""
    return {
        **stats,
        "current_time": datetime.utcnow().isoformat()
    }

@app.post("/reset-metrics")
async def reset_metrics():
    """Reset metrics."""
    global stats
    stats = {
        'text_analyzed': 0,
        'image_analyzed': 0,
        'audio_analyzed': 0,
        'video_analyzed': 0,
        'total_toxic_detected': 0,
        'api_start_time': datetime.utcnow().isoformat()
    }
    return {"status": "metrics reset"}


# ============================================================================
# TEXT ANALYSIS
# ============================================================================

@app.post("/analyze/text", response_model=AnalysisResponse)
async def analyze_text(request: TextRequest):
    """
    Analyze text for toxicity.
    
    Example:
    ```json
    {
        "text": "This is an abusive message"
    }
    ```
    """
    if not moderator:
        raise HTTPException(status_code=503, detail="Text model not available")
    
    if not request.text or len(request.text) == 0:
        raise HTTPException(status_code=400, detail="Text cannot be empty")
    
    if len(request.text) > 5000:
        raise HTTPException(status_code=400, detail="Text too long (max 5000 characters)")
    
    try:
        # Preprocess text
        processed_text = preprocess_text(request.text)
        
        # Analyze
        result = moderator.moderate(text=processed_text)
        
        # Update stats
        stats['text_analyzed'] += 1
        if result['final_score'] > 0.5:
            stats['total_toxic_detected'] += 1
        
        logger.info(f"Text analyzed: score={result['final_score']}, severity={result['severity']}")
        
        return AnalysisResponse(**result)
    
    except Exception as e:
        logger.error(f"Error analyzing text: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# IMAGE ANALYSIS
# ============================================================================

@app.post("/analyze/image", response_model=AnalysisResponse)
async def analyze_image(
    file: UploadFile = File(...),
    metadata: Optional[str] = Form(None)
):
    """
    Analyze image for NSFW/offensive content.
    
    Accepts: JPG, PNG, WebP
    Max size: 10MB
    """
    if not moderator:
        raise HTTPException(status_code=503, detail="Image model not available")
    
    # Validate file
    if file.size > 10 * 1024 * 1024:  # 10MB
        raise HTTPException(status_code=413, detail="File too large (max 10MB)")
    
    if file.content_type not in ["image/jpeg", "image/png", "image/webp"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid image format (must be JPG, PNG, or WebP)"
        )
    
    try:
        # Save temporary file
        temp_path = Path(f"/tmp/{file.filename}")
        contents = await file.read()
        with open(temp_path, 'wb') as f:
            f.write(contents)
        
        # Preprocess and analyze
        image_tensor = preprocess_image(str(temp_path))
        result = moderator.moderate(image_tensor=image_tensor)
        
        # Cleanup
        temp_path.unlink()
        
        # Update stats
        stats['image_analyzed'] += 1
        if result['final_score'] > 0.5:
            stats['total_toxic_detected'] += 1
        
        logger.info(f"Image analyzed: score={result['final_score']}, severity={result['severity']}")
        
        return AnalysisResponse(**result)
    
    except Exception as e:
        logger.error(f"Error analyzing image: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# AUDIO ANALYSIS
# ============================================================================

@app.post("/analyze/audio", response_model=AnalysisResponse)
async def analyze_audio(
    file: UploadFile = File(...),
    metadata: Optional[str] = Form(None)
):
    """
    Analyze audio for abusive/aggressive speech.
    
    Accepts: WAV, MP3, OGG
    Max size: 50MB
    """
    if not moderator:
        raise HTTPException(status_code=503, detail="Audio model not available")
    
    # Validate file
    if file.size > 50 * 1024 * 1024:  # 50MB
        raise HTTPException(status_code=413, detail="File too large (max 50MB)")
    
    valid_audio_types = ["audio/wav", "audio/mpeg", "audio/ogg", "audio/webm"]
    if file.content_type not in valid_audio_types:
        raise HTTPException(
            status_code=400,
            detail="Invalid audio format (must be WAV, MP3, OGG, or WebM)"
        )
    
    try:
        # Save temporary file
        temp_path = Path(f"/tmp/{file.filename}")
        contents = await file.read()
        with open(temp_path, 'wb') as f:
            f.write(contents)
        
        # Preprocess and analyze
        audio_features = preprocess_audio(str(temp_path))
        result = moderator.moderate(audio_features=audio_features)
        
        # Cleanup
        temp_path.unlink()
        
        # Update stats
        stats['audio_analyzed'] += 1
        if result['final_score'] > 0.5:
            stats['total_toxic_detected'] += 1
        
        logger.info(f"Audio analyzed: score={result['final_score']}, severity={result['severity']}")
        
        return AnalysisResponse(**result)
    
    except Exception as e:
        logger.error(f"Error analyzing audio: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# VIDEO ANALYSIS
# ============================================================================

@app.post("/analyze/video", response_model=AnalysisResponse)
async def analyze_video(
    file: UploadFile = File(...),
    max_frames: int = Form(30),
    metadata: Optional[str] = Form(None)
):
    """
    Analyze video for violence/harassment.
    
    Accepts: MP4, WebM, MOV
    Max size: 500MB
    """
    if not moderator:
        raise HTTPException(status_code=503, detail="Video model not available")
    
    # Validate file
    if file.size > 500 * 1024 * 1024:  # 500MB
        raise HTTPException(status_code=413, detail="File too large (max 500MB)")
    
    valid_video_types = ["video/mp4", "video/webm", "video/quicktime"]
    if file.content_type not in valid_video_types:
        raise HTTPException(
            status_code=400,
            detail="Invalid video format (must be MP4, WebM, or MOV)"
        )
    
    try:
        # Save temporary file
        temp_path = Path(f"/tmp/{file.filename}")
        contents = await file.read()
        with open(temp_path, 'wb') as f:
            f.write(contents)
        
        # Preprocess and analyze
        video_data = preprocess_video(str(temp_path), max_frames=max_frames)
        result = moderator.moderate(frames_tensor=video_data['frames'])
        
        # Add video metadata
        result['metadata'] = {
            'num_frames': video_data['num_frames'],
            'fps': video_data['fps'],
            'duration_estimated': video_data['num_frames'] / video_data['fps']
        }
        
        # Cleanup
        temp_path.unlink()
        
        # Update stats
        stats['video_analyzed'] += 1
        if result['final_score'] > 0.5:
            stats['total_toxic_detected'] += 1
        
        logger.info(f"Video analyzed: score={result['final_score']}, severity={result['severity']}")
        
        return AnalysisResponse(**result)
    
    except Exception as e:
        logger.error(f"Error analyzing video: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# MULTI-MODAL ANALYSIS
# ============================================================================

@app.post("/analyze/multimodal", response_model=AnalysisResponse)
async def analyze_multimodal(
    text: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
    audio: Optional[UploadFile] = File(None),
    video: Optional[UploadFile] = File(None),
    user_id: Optional[str] = Form(None),
    conversation_id: Optional[str] = Form(None)
):
    """
    Comprehensive multi-modal analysis.
    
    Can accept any combination of text, image, audio, and video.
    """
    if not moderator:
        raise HTTPException(status_code=503, detail="Moderator not available")
    
    if not any([text, image, audio, video]):
        raise HTTPException(
            status_code=400,
            detail="At least one modality (text, image, audio, video) is required"
        )
    
    try:
        image_tensor = None
        audio_features = None
        frames_tensor = None
        
        # Process text
        if text:
            text = preprocess_text(text)
        
        # Process image
        if image:
            temp_path = Path(f"/tmp/{image.filename}")
            with open(temp_path, 'wb') as f:
                f.write(await image.read())
            image_tensor = preprocess_image(str(temp_path))
            temp_path.unlink()
        
        # Process audio
        if audio:
            temp_path = Path(f"/tmp/{audio.filename}")
            with open(temp_path, 'wb') as f:
                f.write(await audio.read())
            audio_features = preprocess_audio(str(temp_path))
            temp_path.unlink()
        
        # Process video
        if video:
            temp_path = Path(f"/tmp/{video.filename}")
            with open(temp_path, 'wb') as f:
                f.write(await video.read())
            video_data = preprocess_video(str(temp_path), max_frames=30)
            frames_tensor = video_data['frames']
            temp_path.unlink()
        
        # Multi-modal analysis
        result = moderator.moderate(
            text=text,
            image_tensor=image_tensor,
            audio_features=audio_features,
            frames_tensor=frames_tensor
        )
        
        # Add context
        result['context'] = {
            'user_id': user_id,
            'conversation_id': conversation_id,
            'modalities_analyzed': [
                m for m in ['text', 'image', 'audio', 'video']
                if m in result['breakdown']
            ]
        }
        
        # Update stats
        if result['final_score'] > 0.5:
            stats['total_toxic_detected'] += 1
        
        logger.info(
            f"Multi-modal analyzed: score={result['final_score']}, "
            f"severity={result['severity']}, user={user_id}"
        )
        
        return AnalysisResponse(**result)
    
    except Exception as e:
        logger.error(f"Error in multi-modal analysis: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# BATCH ANALYSIS
# ============================================================================

@app.post("/analyze/batch-text")
async def analyze_batch_text(request: List[TextRequest]):
    """Batch analyze multiple texts."""
    if not moderator:
        raise HTTPException(status_code=503, detail="Text model not available")
    
    if len(request) > 100:
        raise HTTPException(status_code=400, detail="Max 100 texts per batch")
    
    try:
        results = []
        for item in request:
            processed_text = preprocess_text(item.text)
            result = moderator.moderate(text=processed_text)
            results.append(result)
        
        stats['text_analyzed'] += len(results)
        
        return {"results": results, "count": len(results)}
    
    except Exception as e:
        logger.error(f"Error in batch analysis: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# CONFIGURATION & INFO
# ============================================================================

@app.get("/info")
async def get_info():
    """Get API and model information."""
    return {
        "api_name": "Safe-Chat AI: Multi-Modal Moderation API",
        "version": "1.0.0",
        "models": {
            "text": "roberta-hate-speech-multilingual-v2",
            "image": "Falconsai/nsfw_image_detection",
            "audio": "superb/wav2vec2-large-xlsr-53-gender",
            "video": "Facebook SlowFast R101"
        },
        "supported_modalities": ["text", "image", "audio", "video", "multimodal"],
        "endpoints": [
            "/analyze/text",
            "/analyze/image",
            "/analyze/audio",
            "/analyze/video",
            "/analyze/multimodal",
            "/analyze/batch-text",
            "/health",
            "/metrics"
        ],
        "device": str(torch.cuda.get_device_name(0)) if torch.cuda.is_available() else "CPU",
        "cuda_available": torch.cuda.is_available()
    }

@app.get("/")
async def root():
    """Root endpoint."""
    return {
        "message": "Safe-Chat AI Multi-Modal Moderation API",
        "docs": "/docs",
        "openapi": "/openapi.json"
    }


# ============================================================================
# MAIN
# ============================================================================

if __name__ == "__main__":
    port = int(os.getenv("ML_API_PORT", 8001))
    host = os.getenv("ML_API_HOST", "0.0.0.0")
    
    logger.info(f"Starting API server on {host}:{port}")
    logger.info("Visit http://localhost:{port}/docs for API documentation")
    
    uvicorn.run(
        app,
        host=host,
        port=port,
        log_level="info"
    )
