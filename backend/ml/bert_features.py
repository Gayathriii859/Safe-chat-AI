import numpy as np

def get_bert_embeddings(text: str) -> np.ndarray:
    """
    Generate BERT embeddings for text.
    
    In production, this would use the transformers library:
    from transformers import AutoTokenizer, AutoModel
    import torch
    
    For now, returns a placeholder array.
    """
    try:
        from transformers import AutoTokenizer, AutoModel
        import torch
        
        # Load pre-trained BERT model
        model_name = "bert-base-uncased"
        tokenizer = AutoTokenizer.from_pretrained(model_name)
        model = AutoModel.from_pretrained(model_name)
        
        # Tokenize and encode
        inputs = tokenizer(
            text,
            return_tensors="pt",
            truncation=True,
            max_length=512,
            padding=True
        )
        
        # Get embeddings
        with torch.no_grad():
            outputs = model(**inputs)
        
        # Use mean of token embeddings as sentence embedding
        embeddings = outputs.last_hidden_state.mean(dim=1).numpy()
        
        return embeddings
    
    except ImportError:
        # Fallback: return placeholder embeddings if transformers not installed
        # This is a simple 768-dimensional vector (BERT dimension)
        return np.random.randn(1, 768).astype(np.float32)
    except Exception as e:
        print(f"Error generating BERT embeddings: {e}")
        # Return placeholder
        return np.random.randn(1, 768).astype(np.float32)

def get_tfidf_features(text: str, vectorizer=None) -> np.ndarray:
    """
    Generate TF-IDF features for text.
    """
    try:
        from sklearn.feature_extraction.text import TfidfVectorizer
        
        if vectorizer is None:
            vectorizer = TfidfVectorizer(max_features=5000)
        
        features = vectorizer.fit_transform([text])
        return features.toarray()
    
    except Exception as e:
        print(f"Error generating TF-IDF features: {e}")
        return np.zeros((1, 5000))

def extract_statistical_features(text: str) -> dict:
    """
    Extract statistical features from text.
    """
    import statistics
    from collections import Counter
    
    words = text.split()
    sentences = text.split('.')
    
    word_lengths = [len(word) for word in words]
    sentence_lengths = [len(s.split()) for s in sentences if s.strip()]
    
    features = {
        "text_length": len(text),
        "word_count": len(words),
        "sentence_count": len(sentences),
        "avg_word_length": statistics.mean(word_lengths) if word_lengths else 0,
        "avg_sentence_length": statistics.mean(sentence_lengths) if sentence_lengths else 0,
        "max_word_length": max(word_lengths) if word_lengths else 0,
        "unique_words": len(set(words)),
    }
    
    return features

def combine_features(text: str, bert_embeddings: np.ndarray = None) -> dict:
    """
    Combine multiple feature types for prediction.
    """
    features = {
        "bert_embeddings": bert_embeddings,
        "tfidf_features": get_tfidf_features(text),
        "statistical_features": extract_statistical_features(text)
    }
    
    return features
