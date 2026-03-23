#!/usr/bin/env pwsh
<#
Advanced ML Model Training with Precision Optimization
Fixes: "Normal messages getting flagged as toxic"

This script trains models with DIFFERENT threshold strategies
and shows you the metrics so you can pick the best one.

Usage:
    PowerShell -ExecutionPolicy Bypass -File train_and_compare.ps1
#>

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Safe-Chat-AI: Advanced ML Training" -ForegroundColor Cyan
Write-Host "Precision-Optimized (Fix False Positives)" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Fix encoding
Write-Host "[SETUP] Fixing Windows console..." -ForegroundColor Yellow
cmd /c "chcp 65001 >nul 2>&1"

# Check datasets
Write-Host "[CHECK] Verifying datasets..." -ForegroundColor Yellow
$datasets = @(
    "backend\ml\datasets\cyberbullying_detection_dataset.csv",
    "backend\ml\datasets\labeled_data.csv",
    "backend\ml\datasets\twitter_parsed_dataset.csv",
    "backend\ml\datasets\youtube_parsed_dataset.csv",
    "backend\ml\datasets\aggression_parsed_dataset.csv"
)

$found = 0
foreach ($dataset in $datasets) {
    if (Test-Path $dataset) {
        $size = (Get-Item $dataset).Length / 1MB
        Write-Host "  [OK] $dataset (${size:.1f} MB)" -ForegroundColor Green
        $found++
    }
}

Write-Host "  Found $found / $($datasets.Count) datasets" -ForegroundColor Yellow
if ($found -lt 2) {
    Write-Host "  WARNING: Not enough datasets. Model may have poor quality." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "[TRAIN] This will train 3 different models with different strategies:" -ForegroundColor Yellow
Write-Host "  1. precision_at_95  - 95% precision (very few false positives, but might miss toxic)" -ForegroundColor White
Write-Host "  2. precision_at_90  - 90% precision (balanced: fewer false positives)" -ForegroundColor White
Write-Host "  3. f1_optimal       - Balanced F1 (standard approach)" -ForegroundColor White
Write-Host ""

# Train with different strategies
$strategies = @("precision_at_95", "precision_at_90", "f1_optimal")

foreach ($strategy in $strategies) {
    Write-Host "[TRAIN] Training with strategy: $strategy" -ForegroundColor Cyan
    
    python backend/ml/train_advanced_precision.py `
        --data-dir backend/ml/datasets `
        --output-dir backend/ml/models/toxicity_$strategy `
        --toxic-ratio 0.25 `
        --threshold-strategy $strategy
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERROR] Training failed for $strategy" -ForegroundColor Red
        exit 1
    }
    
    Write-Host ""
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "All models trained!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""

Write-Host "RECOMMENDATIONS:" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. If normal messages are being flagged as toxic:" -ForegroundColor Yellow
Write-Host "   Use: precision_at_95 or precision_at_90" -ForegroundColor White
Write-Host "   (These prioritize NOT flagging clean messages)" -ForegroundColor Gray
Write-Host ""

Write-Host "2. If toxic messages are not being caught:" -ForegroundColor Yellow
Write-Host "   Use: f1_optimal" -ForegroundColor White
Write-Host "   (This balances both toxic and clean detection)" -ForegroundColor Gray
Write-Host ""

Write-Host "SELECT MODEL:" -ForegroundColor Cyan
Write-Host ""
Write-Host "To use precision_at_90 (recommended for fewer false positives):" -ForegroundColor White
Write-Host ""
Write-Host "  Copy inference_server_prod.py settings:" -ForegroundColor Gray
Write-Host "  `$env:TOXIC_MODEL_DIR = 'backend\ml\models\toxicity_precision_at_90'" -ForegroundColor White
Write-Host "  uvicorn backend.ml.inference_server_prod:app --port 8001" -ForegroundColor White
Write-Host ""

Write-Host "NEXT STEPS:" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. Check the log files to see which strategy has:" -ForegroundColor Yellow
Write-Host "   - Lowest 'False Positive Rate' (for fewer false flags)" -ForegroundColor White
Write-Host "   - Highest 'Precision' (accuracy of toxic predictions)" -ForegroundColor White
Write-Host ""
Write-Host "2. Pick that strategy and set TOXIC_MODEL_DIR to use it" -ForegroundColor Yellow
Write-Host ""
Write-Host "3. Start inference server with chosen model" -ForegroundColor Yellow
Write-Host ""
Write-Host "4. Test in chat - normal messages should NOT be flagged!" -ForegroundColor Yellow
Write-Host ""
