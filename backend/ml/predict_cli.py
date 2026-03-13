#!/usr/bin/env python3
"""
Command-line interface for the ToxicityPredictor model.
Usage: python predict_cli.py "text to predict"
Outputs JSON prediction result to stdout.
"""

import sys
import json
import os

# Suppress print output from predict.py
import io
import contextlib

# Redirect stdout during import
f = io.StringIO()
with contextlib.redirect_stdout(f):
    from predict import ToxicityPredictor


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No text provided"}))
        sys.exit(1)

    text = " ".join(sys.argv[1:])

    try:
        # Suppress output from predictor init and prediction
        f = io.StringIO()
        with contextlib.redirect_stdout(f), contextlib.redirect_stderr(io.StringIO()):
            predictor = ToxicityPredictor()
            
            if not predictor.is_loaded:
                print(json.dumps({"error": f"Model not loaded"}))
                sys.exit(1)

            prediction = predictor.predict(text)
        
        # Convert numpy types to Python native types for JSON serialization
        clean_prediction = {
            "class": str(prediction["class"]),
            "confidence": float(prediction["confidence"]),
            "is_toxic": bool(prediction["is_toxic"]),
            "toxic_keywords": list(prediction["toxic_keywords"]),
            "raw_probabilities": (
                {k: float(v) for k, v in prediction["raw_probabilities"].items()}
                if prediction.get("raw_probabilities")
                else {}
            ),
        }
        print(json.dumps(clean_prediction))

    except Exception as e:
        print(json.dumps({"error": str(e)}))
        sys.exit(1)


if __name__ == "__main__":
    main()

