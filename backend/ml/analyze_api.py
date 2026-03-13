from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, BackgroundTasks
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
import aiofiles
import os
from datetime import datetime
import json
from pathlib import Path

from ..ml.preprocess import preprocess_text, extract_text_from_file
from ..ml.predict import predict_cyberbullying, predict_toxicity, predict_language_type, predict_sentiment
from ..ml.bert_features import get_bert_embeddings
from ..db.models import AnalysisResult, db_session
from ..auth.middleware import authMiddleware, requireRoles

router = APIRouter(prefix="/api/analyze", tags=["analyze"])

class TextAnalysisRequest(BaseModel):
    text: str

class AnalysisResponse(BaseModel):
    id: str
    text: str
    summary: dict
    predictions: dict
    toxic_words: List[str]
    highlighted_text: str
    timestamp: str

@router.post("/text")
async def analyze_text(
    request: TextAnalysisRequest,
    background_tasks: BackgroundTasks,
    current_user = Depends(authMiddleware)
):
    """Analyze pasted text for cyberbullying and toxicity."""
    try:
        if not current_user:
            raise HTTPException(status_code=401, detail="Unauthorized")
        
        text = request.text.strip()
        if not text:
            raise HTTPException(status_code=400, detail="Text cannot be empty")
        
        # Text preprocessing
        processed_text, toxic_words = preprocess_text(text)
        
        # Extract features
        bert_embeddings = get_bert_embeddings(text)
        
        # Get predictions
        cyberbullying = predict_cyberbullying(processed_text, bert_embeddings)
        toxicity_score = predict_toxicity(processed_text, bert_embeddings)
        language_type = predict_language_type(processed_text, bert_embeddings)
        sentiment = predict_sentiment(processed_text, bert_embeddings)
        
        # Calculate summary
        word_count = len(text.split())
        sentence_count = len(text.split('.')) - 1
        toxic_word_count = len(toxic_words)
        
        # Determine toxicity level
        if toxicity_score < 0.2:
            toxicity_level = "Safe"
        elif toxicity_score < 0.5:
            toxicity_level = "Mild Toxic"
        elif toxicity_score < 0.8:
            toxicity_level = "Toxic"
        else:
            toxicity_level = "Severe Toxic"
        
        # Highlight toxic words
        highlighted_text = text
        for word in toxic_words:
            highlighted_text = highlighted_text.replace(
                word, 
                f'<mark class="bg-red-300 font-bold">{word}</mark>',
                -1
            )
        
        # Prepare response
        result_id = str(datetime.now().timestamp())
        response = {
            "id": result_id,
            "text": text,
            "summary": {
                "word_count": word_count,
                "sentence_count": max(1, sentence_count),
                "toxic_word_count": toxic_word_count
            },
            "predictions": {
                "cyberbullying": "Bullying" if cyberbullying > 0.5 else "Non-bullying",
                "toxicity_score": float(toxicity_score),
                "toxicity_level": toxicity_level,
                "language_type": language_type,
                "sentiment": sentiment,
                "confidence": 0.85  # Placeholder
            },
            "toxic_words": toxic_words,
            "highlighted_text": highlighted_text,
            "timestamp": datetime.now().isoformat()
        }
        
        # Save to database asynchronously
        background_tasks.add_task(
            save_analysis_to_db,
            result_id,
            text,
            response,
            current_user.id if hasattr(current_user, 'id') else "anonymous"
        )
        
        return response
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/upload")
async def upload_analyze(
    file: UploadFile = File(...),
    background_tasks: BackgroundTasks = None,
    current_user = Depends(authMiddleware)
):
    """Upload and analyze text from file."""
    try:
        if not current_user:
            raise HTTPException(status_code=401, detail="Unauthorized")
        
        # Check file type
        allowed_types = {
            'text/plain': '.txt',
            'application/pdf': '.pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
            'text/csv': '.csv',
            'application/json': '.json'
        }
        
        if file.content_type not in allowed_types:
            raise HTTPException(status_code=400, detail="Unsupported file type")
        
        # Read file
        contents = await file.read()
        
        # Extract text from file
        extracted_text = extract_text_from_file(contents, file.filename)
        
        if not extracted_text.strip():
            raise HTTPException(status_code=400, detail="No text found in file")
        
        # Perform analysis on extracted text
        processed_text, toxic_words = preprocess_text(extracted_text)
        bert_embeddings = get_bert_embeddings(extracted_text)
        
        # Get predictions
        cyberbullying = predict_cyberbullying(processed_text, bert_embeddings)
        toxicity_score = predict_toxicity(processed_text, bert_embeddings)
        language_type = predict_language_type(processed_text, bert_embeddings)
        sentiment = predict_sentiment(processed_text, bert_embeddings)
        
        # Calculate summary
        word_count = len(extracted_text.split())
        sentence_count = len(extracted_text.split('.')) - 1
        toxic_word_count = len(toxic_words)
        
        # Determine toxicity level
        if toxicity_score < 0.2:
            toxicity_level = "Safe"
        elif toxicity_score < 0.5:
            toxicity_level = "Mild Toxic"
        elif toxicity_score < 0.8:
            toxicity_level = "Toxic"
        else:
            toxicity_level = "Severe Toxic"
        
        # Highlight toxic words
        highlighted_text = extracted_text
        for word in toxic_words:
            highlighted_text = highlighted_text.replace(
                word,
                f'<mark class="bg-red-300 font-bold">{word}</mark>',
                -1
            )
        
        # Prepare response
        result_id = str(datetime.now().timestamp())
        response = {
            "id": result_id,
            "text": extracted_text[:1000],  # Store first 1000 chars
            "summary": {
                "word_count": word_count,
                "sentence_count": max(1, sentence_count),
                "toxic_word_count": toxic_word_count
            },
            "predictions": {
                "cyberbullying": "Bullying" if cyberbullying > 0.5 else "Non-bullying",
                "toxicity_score": float(toxicity_score),
                "toxicity_level": toxicity_level,
                "language_type": language_type,
                "sentiment": sentiment,
                "confidence": 0.85
            },
            "toxic_words": toxic_words,
            "highlighted_text": highlighted_text[:2000],  # Store first 2000 chars of highlighted
            "timestamp": datetime.now().isoformat()
        }
        
        # Save to database asynchronously
        if background_tasks:
            background_tasks.add_task(
                save_analysis_to_db,
                result_id,
                extracted_text,
                response,
                current_user.id if hasattr(current_user, 'id') else "anonymous"
            )
        
        return response
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/history")
async def get_analysis_history(current_user = Depends(authMiddleware)):
    """Get user's analysis history."""
    try:
        if not current_user:
            raise HTTPException(status_code=401, detail="Unauthorized")
        
        # Get results from database
        results = get_user_analyses(current_user.id if hasattr(current_user, 'id') else "anonymous")
        
        return {"results": results}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/export-pdf")
async def export_pdf(
    data: dict,
    current_user = Depends(authMiddleware)
):
    """Export analysis result as PDF."""
    try:
        if not current_user:
            raise HTTPException(status_code=401, detail="Unauthorized")
        
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak
        from io import BytesIO
        
        result = data.get("result", {})
        
        # Create PDF
        buffer = BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=letter)
        styles = getSampleStyleSheet()
        story = []
        
        # Add title
        story.append(Paragraph("Cyberbullying Analysis Report", styles['Heading1']))
        story.append(Spacer(1, 12))
        
        # Add analysis summary
        story.append(Paragraph("Analysis Summary", styles['Heading2']))
        story.append(Paragraph(f"Words: {result.get('summary', {}).get('word_count', 0)}", styles['Normal']))
        story.append(Paragraph(f"Sentences: {result.get('summary', {}).get('sentence_count', 0)}", styles['Normal']))
        story.append(Paragraph(f"Toxic Words: {result.get('summary', {}).get('toxic_word_count', 0)}", styles['Normal']))
        story.append(Spacer(1, 12))
        
        # Add predictions
        preds = result.get('predictions', {})
        story.append(Paragraph("Prediction Results", styles['Heading2']))
        story.append(Paragraph(f"Cyberbullying: {preds.get('cyberbullying', 'N/A')}", styles['Normal']))
        story.append(Paragraph(f"Toxicity Score: {preds.get('toxicity_score', 0):.2%}", styles['Normal']))
        story.append(Paragraph(f"Language Type: {preds.get('language_type', 'N/A')}", styles['Normal']))
        story.append(Paragraph(f"Sentiment: {preds.get('sentiment', 'N/A')}", styles['Normal']))
        story.append(Spacer(1, 12))
        
        # Add timestamp
        story.append(Paragraph(f"Generated: {result.get('timestamp', 'N/A')}", styles['Normal']))
        
        # Build PDF
        doc.build(story)
        buffer.seek(0)
        
        return FileResponse(
            buffer,
            media_type="application/pdf",
            filename=f"analysis-{datetime.now().timestamp()}.pdf"
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Helper functions
async def save_analysis_to_db(result_id: str, text: str, analysis: dict, user_id: str):
    """Save analysis to database."""
    try:
        # Save to JSON file for now (replace with database)
        analyses_dir = Path("data/analyses")
        analyses_dir.mkdir(parents=True, exist_ok=True)
        
        with open(analyses_dir / f"{result_id}.json", "w") as f:
            json.dump({
                "result_id": result_id,
                "user_id": user_id,
                "text": text,
                "analysis": analysis,
                "created_at": datetime.now().isoformat()
            }, f, indent=2)
    except Exception as e:
        print(f"Error saving analysis: {e}")

def get_user_analyses(user_id: str) -> List[dict]:
    """Get user's analysis history."""
    try:
        analyses_dir = Path("data/analyses")
        if not analyses_dir.exists():
            return []
        
        results = []
        for file in sorted(analyses_dir.glob("*.json"), reverse=True)[:10]:  # Last 10
            with open(file) as f:
                data = json.load(f)
                if data.get("user_id") == user_id:
                    results.append(data.get("analysis"))
        
        return results
    except Exception as e:
        print(f"Error getting analyses: {e}")
        return []
