import re
import nltk
from nltk.corpus import stopwords
from nltk.tokenize import sent_tokenize, word_tokenize
import PyPDF2
import json
import io

# Download required NLTK data
try:
    nltk.data.find('tokenizers/punkt')
except LookupError:
    nltk.download('punkt')

try:
    nltk.data.find('corpora/stopwords')
except LookupError:
    nltk.download('stopwords')

# Toxic words database
TOXIC_KEYWORDS = {
    "useless", "idiot", "stupid", "ugly", "worthless", "pathetic",
    "loser", "dumbass", "moron", "scum", "trash", "hate", "kill",
    "die", "suicide", "bullying", "harassment", "racist", "sexist",
    "homophobic", "transphobic", "retard", "fat", "ugly", "disgusting"
}

def preprocess_text(text: str) -> tuple[str, list]:
    """
    Preprocess text and extract toxic words.
    
    Returns:
        tuple: (preprocessed_text, toxic_words_list)
    """
    # Convert to lowercase
    text = text.lower()
    
    # Remove URLs
    text = re.sub(r'http\S+|www\S+|https\S+', '', text, flags=re.MULTILINE)
    
    # Remove emails
    text = re.sub(r'\S+@\S+', '', text)
    
    # Remove special characters but keep spaces and basic punctuation
    text = re.sub(r'[^a-z0-9\s\.\!\?\,\']', '', text)
    
    # Tokenize
    words = word_tokenize(text)
    
    # Find toxic words
    toxic_words = [word for word in words if word in TOXIC_KEYWORDS]
    
    # Remove stopwords
    stop_words = set(stopwords.words('english'))
    filtered_words = [word for word in words if word not in stop_words and len(word) > 2]
    
    # Rejoin text
    preprocessed_text = ' '.join(filtered_words)
    
    return preprocessed_text, list(set(toxic_words))

def extract_text_from_file(file_content: bytes, filename: str) -> str:
    """
    Extract text from various file formats.
    
    Supports: .txt, .pdf, .csv, .json, .docx
    """
    file_ext = filename.split('.')[-1].lower()
    
    try:
        if file_ext == 'txt':
            return file_content.decode('utf-8', errors='ignore')
        
        elif file_ext == 'pdf':
            pdf_reader = PyPDF2.PdfReader(io.BytesIO(file_content))
            text = ""
            for page in pdf_reader.pages:
                text += page.extract_text() + "\n"
            return text
        
        elif file_ext == 'csv':
            import csv
            text_content = file_content.decode('utf-8', errors='ignore')
            reader = csv.reader(io.StringIO(text_content))
            text = ""
            for row in reader:
                text += ' '.join(row) + " "
            return text
        
        elif file_ext == 'json':
            import json
            data = json.loads(file_content.decode('utf-8'))
            
            def extract_strings(obj):
                if isinstance(obj, str):
                    return [obj]
                elif isinstance(obj, dict):
                    result = []
                    for v in obj.values():
                        result.extend(extract_strings(v))
                    return result
                elif isinstance(obj, list):
                    result = []
                    for item in obj:
                        result.extend(extract_strings(item))
                    return result
                return []
            
            strings = extract_strings(data)
            return ' '.join(strings)
        
        elif file_ext == 'docx':
            from docx import Document
            doc = Document(io.BytesIO(file_content))
            text = ""
            for para in doc.paragraphs:
                text += para.text + "\n"
            return text
        
        else:
            # Try to decode as text
            return file_content.decode('utf-8', errors='ignore')
    
    except Exception as e:
        raise ValueError(f"Error extracting text from {file_ext}: {str(e)}")

def tokenize_text(text: str) -> list:
    """Tokenize text into sentences."""
    return sent_tokenize(text)

def get_word_frequency(text: str) -> dict:
    """Get word frequency distribution."""
    words = word_tokenize(text.lower())
    stop_words = set(stopwords.words('english'))
    
    freq_dist = {}
    for word in words:
        if word.isalnum() and word not in stop_words:
            freq_dist[word] = freq_dist.get(word, 0) + 1
    
    return dict(sorted(freq_dist.items(), key=lambda x: x[1], reverse=True)[:20])

def clean_text(text: str) -> str:
    """Clean text by removing noise."""
    # Remove multiple spaces
    text = re.sub(r'\s+', ' ', text)
    
    # Remove leading/trailing spaces
    text = text.strip()
    
    return text
