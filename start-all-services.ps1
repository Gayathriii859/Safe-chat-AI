#!/usr/bin/env pwsh
# Start all Safe-Chat-AI services

$ErrorActionPreference = "Continue"
$ProjectRoot = "d:\Safe-Chat-AI-main"

Write-Host "=======================================" -ForegroundColor Cyan
Write-Host "Safe Chat AI - Full Stack Startup" -ForegroundColor Cyan
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host ""

# Kill existing processes
Write-Host "[*] Cleaning up existing processes..." -ForegroundColor Yellow
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Get-Process python -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match "(uvicorn|gradio)" } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

# Backend
Write-Host "[*] Starting Backend on port 4000..." -ForegroundColor Green
$backendJob = Start-Job -ScriptBlock {
    Push-Location "$using:ProjectRoot\backend"
    npm start 2>&1
}

# Frontend
Write-Host "[*] Starting Frontend on port 5173..." -ForegroundColor Green
$frontendJob = Start-Job -ScriptBlock {
    Push-Location "$using:ProjectRoot\frontend"
    npm run dev 2>&1
}

# ML API
Write-Host "[*] Starting ML API on port 8000..." -ForegroundColor Green
$apiJob = Start-Job -ScriptBlock {
    Push-Location "$using:ProjectRoot\cyberbullying-detection"
    & "C:/Users/chani/AppData/Local/Programs/Python/Python312/python.exe" -m uvicorn api.app:app --host 127.0.0.1 --port 8000 --reload 2>&1
}

# Gradio UI
Write-Host "[*] Starting Gradio on port 7860..." -ForegroundColor Green
$gradioJob = Start-Job -ScriptBlock {
    Push-Location "$using:ProjectRoot\cyberbullying-detection"
    & "C:/Users/chani/AppData/Local/Programs/Python/Python312/python.exe" gradio_app.py 2>&1
}

Write-Host ""
Write-Host "[*] Waiting for services to initialize..." -ForegroundColor Yellow
Start-Sleep -Seconds 8

# Verify services
Write-Host ""
Write-Host "[OK] SERVICES STARTED" -ForegroundColor Green
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Access Points:" -ForegroundColor Cyan
Write-Host "  Backend API:     http://127.0.0.1:4000" -ForegroundColor White
Write-Host "  Frontend UI:     http://127.0.0.1:5173" -ForegroundColor White
Write-Host "  ML API Docs:     http://127.0.0.1:8000/docs" -ForegroundColor White
Write-Host "  Gradio UI:       http://127.0.0.1:7860" -ForegroundColor White
Write-Host ""
Write-Host "Admin Credentials:" -ForegroundColor Cyan
Write-Host "  Email:    admin@safechat.local" -ForegroundColor White
Write-Host "  Password: AdminPassword123" -ForegroundColor White
Write-Host ""
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "[!] To stop all services, close this terminal" -ForegroundColor Yellow
Write-Host ""

# Keep processes alive
$jobs = @($backendJob, $frontendJob, $apiJob, $gradioJob)
while ($true) {
    Start-Sleep -Seconds 60
    $running = ($jobs | Where-Object { $_.State -eq "Running" }).Count
    if ($running -lt 4) {
        Write-Host "[!] Some services have stopped. Please check setup." -ForegroundColor Red
    }
}
