# Cyberbullying Detection Chatbot

Production-ready cyberbullying detection system with:
- Real-time text predictions
- Multi-format file analysis: .txt, .eml, .pdf, .docx, .csv, .xlsx
- Two ML approaches (Random Forest TF-IDF and BERT embeddings + Logistic Regression)
- Full evaluation metrics and cross-validation
- Upload-and-retrain workflow for CSV/Excel/JSON
- Analytics dashboard with Plotly charts
- FastAPI backend endpoints
- Model versioning and prediction logging

## Project Structure

cyberbullying-detection/
- data/
- models/
- ml/
- analytics/
- api/
- gradio_app.py
- requirements.txt

## Setup

1. Create and activate environment
2. Install dependencies

Windows PowerShell:

python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

## Train Initial Model

python -m ml.train_bootstrap

Or train from API:

uvicorn api.app:app --reload --port 8000
POST /train-default

## Run Gradio App

python gradio_app.py

## API Endpoints

- GET /health
- POST /predict
- POST /batch-predict
- POST /analyze-file
- POST /train-upload
- POST /train-default
- GET /metrics/latest
- GET /analytics

## NLP Pipeline

The preprocessing pipeline includes:
- text cleaning
- lowercasing
- tokenization
- stopword removal
- lemmatization
- special character filtering

## Gradio Tabs

- Tab 1: Text Checker (single + multi-line batch)
- Tab 2: File Upload (chat logs, emails, documents, csv)
- Tab 3: Analytics Dashboard
- Tab 4: Model Evaluation
- Tab 5: Admin Dataset Upload

## Input Dataset Format

Supported upload types:
- CSV
- Excel (.xlsx/.xls)
- JSON / JSONL

Minimum required fields:
- text
- label

Label values can be:
- binary 0/1
- boolean true/false
- strings like non-bullying, bullying, toxic, clean

## Example Prediction

Input:
You are useless and stupid

Output:
- Prediction: Cyberbullying
- Toxicity Level: High (if score is high)
- Confidence Score: xx%
