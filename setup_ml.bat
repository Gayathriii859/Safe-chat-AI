@echo off
REM Safe-Chat-AI: Quick Model Training & Server Startup
REM Run this from project root: setup_ml.bat

setlocal enabledelayedexpansion

echo.
echo ========================================
echo Safe-Chat-AI ML Model Setup
echo ========================================
echo.

REM Fix Windows console encoding
echo [1/6] Fixing Windows console for UTF-8...
chcp 65001 > nul 2>&1
if !errorlevel! neq 0 (
    echo WARNING: Could not set UTF-8 encoding. Training may fail.
    echo SOLUTION: Run PowerShell as Admin and execute: chcp 65001
)

REM Check Python
echo [2/6] Checking Python installation...
python --version > nul 2>&1
if !errorlevel! neq 0 (
    echo ERROR: Python not found. Install Python 3.9+ from https://www.python.org/
    exit /b 1
)

REM Install dependencies
echo [3/6] Installing ML dependencies...
cd backend\ml
pip install -q -r requirements.txt
if !errorlevel! neq 0 (
    echo ERROR: Failed to install dependencies
    exit /b 1
)
cd ..\..

REM Check datasets
echo [4/6] Checking datasets...
if not exist "backend\ml\datasets\3DatasetsCombined.csv" (
    echo WARNING: 3DatasetsCombined.csv not found
    echo SOLUTION: Download from: https://github.com/Chanikyachowdarysamineni/Safe-Chat-AI/tree/main/backend/ml/datasets
)

REM Train model
echo.
echo [5/6] Training model (this takes 3-5 minutes)...
python backend\ml\train_production.py ^
    --data-dir backend\ml\datasets ^
    --output-dir backend\ml\models\toxicity_production ^
    --threshold 0.45

if !errorlevel! neq 0 (
    echo ERROR: Model training failed. Check logs above.
    exit /b 1
)

REM Verify model
echo.
echo [6/6] Verifying model...
if not exist "backend\ml\models\toxicity_production\model.joblib" (
    echo ERROR: Model file not created
    exit /b 1
)

echo.
echo ========================================
echo SUCCESS! Model trained and ready!
echo ========================================
echo.
echo Next steps:
echo.
echo 1. Open a NEW terminal and start the inference server:
echo.
echo    PowerShell: $env:TOXIC_MODEL_DIR = "backend\ml\models\toxicity_production"
echo               uvicorn backend.ml.inference_server_prod:app --host 0.0.0.0 --port 8001
echo.
echo    CMD: set TOXIC_MODEL_DIR=backend\ml\models\toxicity_production
echo         uvicorn backend.ml.inference_server_prod:app --host 0.0.0.0 --port 8001
echo.
echo 2. Open ANOTHER terminal and start the backend:
echo.
echo    cd backend
echo    npm install
echo    npm start
echo.
echo 3. Chat frontend should now use ML toxicity detection!
echo.
echo ========================================
echo.
