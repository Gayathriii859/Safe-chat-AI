@echo off
REM Advanced ML Training with Precision Optimization
REM Fixes: "Normal messages getting flagged as toxic"

setlocal enabledelayedexpansion

echo.
echo ========================================
echo Safe-Chat-AI: Advanced ML Training
echo ========================================
echo.

echo [1/4] Fixing Windows console...
chcp 65001 > nul 2>&1

echo [2/4] Checking datasets...
set count=0
if exist "backend\ml\datasets\cyberbullying_detection_dataset.csv" (
    echo   OK: cyberbullying_detection_dataset.csv
    set /a count=!count!+1
)
if exist "backend\ml\datasets\labeled_data.csv" (
    echo   OK: labeled_data.csv
    set /a count=!count!+1
)
if exist "backend\ml\datasets\twitter_parsed_dataset.csv" (
    echo   OK: twitter_parsed_dataset.csv
    set /a count=!count!+1
)

echo   Found !count! datasets
echo.

echo [3/4] Training precision-optimized model...
echo   Strategy: precision_at_90
echo   Toxic ratio: 0.20 (20%% toxic, 80%% clean)
echo.

python backend\ml\train_advanced_precision.py ^
  --data-dir backend\ml\datasets ^
  --output-dir backend\ml\models\toxicity_production ^
  --toxic-ratio 0.20 ^
  --threshold-strategy precision_at_90

if !errorlevel! neq 0 (
    echo ERROR: Training failed
    exit /b 1
)

echo.
echo ========================================
echo SUCCESS! Model trained with precision optimization
echo ========================================
echo.
echo NEXT: Copy-paste this command in a NEW terminal:
echo.
echo   set TOXIC_MODEL_DIR=backend\ml\models\toxicity_production
echo   uvicorn backend.ml.inference_server_prod:app --host 0.0.0.0 --port 8001
echo.
echo Then start backend in ANOTHER terminal:
echo.
echo   cd backend
echo   npm start
echo.
echo ========================================
echo.
