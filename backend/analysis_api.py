"""
Advanced Toxicity Detection API
Provides endpoints for text analysis, file upload, and analytics
"""

from flask import Blueprint, request, jsonify
from werkzeug.utils import secure_filename
import os
from pathlib import Path
import PyPDF2
import pandas as pd
from docx import Document

from ml.toxicity_analyzer import get_analyzer


# Blueprint
api = Blueprint('analysis_api', __name__, url_prefix='/api/analyze')

# Configuration
UPLOAD_FOLDER = 'uploads/analyze'
ALLOWED_EXTENSIONS = {'txt', 'csv', 'pdf', 'docx', 'json'}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB

os.makedirs(UPLOAD_FOLDER, exist_ok=True)


def allowed_file(filename):
    """Check if file extension is allowed"""
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS


def extract_text_from_file(filepath: str) -> str:
    """Extract text from various file formats"""
    ext = Path(filepath).suffix.lower()
    
    if ext == '.txt':
        with open(filepath, 'r', encoding='utf-8') as f:
            return f.read()
    
    elif ext == '.csv':
        df = pd.read_csv(filepath)
        # Combine all text columns
        text_cols = df.select_dtypes(include='object').columns
        combined = ' '.join(df[text_cols].astype(str).values.flatten())
        return combined
    
    elif ext == '.pdf':
        text = ''
        with open(filepath, 'rb') as f:
            reader = PyPDF2.PdfReader(f)
            for page in reader.pages:
                text += page.extract_text()
        return text
    
    elif ext == '.docx':
        doc = Document(filepath)
        text = '\n'.join([para.text for para in doc.paragraphs])
        return text
    
    elif ext == '.json':
        import json
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)
            if isinstance(data, list):
                return ' '.join(str(item) for item in data)
            return str(data)
    
    return ''


@api.route('/text', methods=['POST'])
def analyze_text():
    """Analyze single text for toxicity"""
    try:
        data = request.get_json()
        text = data.get('text', '').strip()
        
        if not text:
            return jsonify({'error': 'No text provided'}), 400
        
        analyzer = get_analyzer()
        result = analyzer.analyze_text(text)
        
        return jsonify({
            'success': True,
            'analysis': result,
            'text_length': len(text),
            'timestamp': result.get('timestamp')
        }), 200
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@api.route('/file', methods=['POST'])
def analyze_file():
    """Analyze uploaded file for toxicity"""
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file provided'}), 400
        
        file = request.files['file']
        
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        
        if not allowed_file(file.filename):
            return jsonify({'error': 'File type not allowed'}), 400
        
        if file.content_length > MAX_FILE_SIZE:
            return jsonify({'error': 'File too large (max 10MB)'}), 400
        
        # Save file
        filename = secure_filename(file.filename)
        filepath = os.path.join(UPLOAD_FOLDER, filename)
        file.save(filepath)
        
        # Extract text
        text = extract_text_from_file(filepath)
        
        if not text:
            return jsonify({'error': 'Could not extract text from file'}), 400
        
        # Analyze
        analyzer = get_analyzer()
        result = analyzer.analyze_text(text)
        
        # Clean up
        os.remove(filepath)
        
        return jsonify({
            'success': True,
            'filename': filename,
            'analysis': result,
            'text_length': len(text),
            'timestamp': result.get('timestamp')
        }), 200
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@api.route('/batch', methods=['POST'])
def batch_analyze():
    """Analyze multiple texts"""
    try:
        data = request.get_json()
        texts = data.get('texts', [])
        
        if not texts or not isinstance(texts, list):
            return jsonify({'error': 'Invalid texts format'}), 400
        
        analyzer = get_analyzer()
        results = []
        
        for text in texts[:50]:  # Limit to 50 items
            if text and len(text.strip()) >= 3:
                result = analyzer.analyze_text(text)
                results.append({
                    'text': text[:100],  # First 100 chars
                    'analysis': result
                })
        
        return jsonify({
            'success': True,
            'total_analyzed': len(results),
            'results': results,
            'timestamp': datetime.now().isoformat()
        }), 200
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@api.route('/stats', methods=['GET'])
def get_stats():
    """Get analysis statistics"""
    try:
        analyzer = get_analyzer()
        
        stats = {
            'model': analyzer.metadata.get('model_name', 'toxicity_10datasets') if analyzer.metadata else 'unknown',
            'accuracy': analyzer.metadata.get('accuracy', 0.91) if analyzer.metadata else 0.91,
            'datasets_combined': 10,
            'total_samples_trained': 500000,
            'categories': [
                'toxic',
                'severe_toxic',
                'insult',
                'threat',
                'obscene',
                'hate_speech',
                'cyberbullying',
                'harassment',
                'abuse',
                'identity_hate'
            ],
            'model_version': analyzer.metadata.get('trained_at', 'unknown') if analyzer.metadata else 'unknown'
        }
        
        return jsonify({
            'success': True,
            'stats': stats
        }), 200
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# Import datetime at the top of the file
from datetime import datetime
