#!/usr/bin/env pwsh
<#
Safe-Chat-AI: Quick Model Training & Server Startup
Run this from project root: ./setup_ml.ps1

Usage:
    PowerShell -ExecutionPolicy Bypass -File setup_ml.ps1
#>

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Safe-Chat-AI ML Model Setup" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Fix Windows console encoding
Write-Host "[1/6] Fixing Windows console for UTF-8..." -ForegroundColor Yellow
try {
    cmd /c "chcp 65001 >nul 2>&1"
    Write-Host "      UTF-8 encoding enabled" -ForegroundColor Green
} catch {
    Write-Host "      WARNING: Could not set UTF-8 encoding" -ForegroundColor Yellow
    Write-Host "      You may need to run as Administrator" -ForegroundColor Yellow
}

# Check Python
Write-Host "[2/6] Checking Python installation..." -ForegroundColor Yellow
try {
    $pythonVersion = python --version 2>&1
    Write-Host "      Found: $pythonVersion" -ForegroundColor Green
} catch {
    Write-Host "      ERROR: Python not found!" -ForegroundColor Red
    Write-Host "      Install from: https://www.python.org/" -ForegroundColor Red
    exit 1
}

# Install dependencies
Write-Host "[3/6] Installing ML dependencies..." -ForegroundColor Yellow
try {
    Push-Location "backend\ml"
    pip install -q -r requirements.txt 2>&1 | Where-Object { $_ -match "Successfully|ERROR" }
    Pop-Location
    Write-Host "      Dependencies installed" -ForegroundColor Green
} catch {
    Write-Host "      ERROR: Failed to install dependencies" -ForegroundColor Red
    Write-Host "      $_" -ForegroundColor Red
    exit 1
}

# Check datasets
Write-Host "[4/6] Checking datasets..." -ForegroundColor Yellow
if (-not (Test-Path "backend\ml\datasets\3DatasetsCombined.csv")) {
    Write-Host "      WARNING: 3DatasetsCombined.csv not found" -ForegroundColor Yellow
    Write-Host "      You can still train with other datasets" -ForegroundColor Yellow
} else {
    Write-Host "      Datasets found" -ForegroundColor Green
}

# Train model
Write-Host ""
Write-Host "[5/6] Training model (3-5 minutes on CPU)..." -ForegroundColor Yellow
try {
    python backend/ml/train_production.py `
        --data-dir backend/ml/datasets `
        --output-dir backend/ml/models/toxicity_production `
        --threshold 0.45

    Write-Host "      Training completed" -ForegroundColor Green
} catch {
    Write-Host "      ERROR: Model training failed!" -ForegroundColor Red
    Write-Host "      See output above for details" -ForegroundColor Red
    exit 1
}

# Verify model
Write-Host "[6/6] Verifying model..." -ForegroundColor Yellow
if (-not (Test-Path "backend\ml\models\toxicity_production\model.joblib")) {
    Write-Host "      ERROR: Model file not created" -ForegroundColor Red
    exit 1
}
Write-Host "      Model verified" -ForegroundColor Green

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "SUCCESS! Model trained and ready!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""

Write-Host "NEXT STEPS:" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. Open a NEW PowerShell terminal and start the inference server:" -ForegroundColor Yellow
Write-Host ""
Write-Host '   $env:TOXIC_MODEL_DIR = "backend\ml\models\toxicity_production"' -ForegroundColor White
Write-Host "   uvicorn backend.ml.inference_server_prod:app --host 0.0.0.0 --port 8001" -ForegroundColor White
Write-Host ""

Write-Host "2. Open ANOTHER terminal and start the backend:" -ForegroundColor Yellow
Write-Host ""
Write-Host "   cd backend" -ForegroundColor White
Write-Host "   npm install" -ForegroundColor White
Write-Host "   npm start" -ForegroundColor White
Write-Host ""

Write-Host "3. Chat will now use ML toxicity detection!" -ForegroundColor Green
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
