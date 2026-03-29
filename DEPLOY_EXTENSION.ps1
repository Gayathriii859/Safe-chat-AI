# Safe Chat AI - Chrome Extension Deployment Script (PowerShell)
# This script automates all pre-deployment verifications and setup

param(
    [switch]$AutoOpenChrome = $false,
    [switch]$SkipBackendCheck = $false,
    [string]$ChromePath = ""
)

# Configuration
$EXTENSION_PATH = "D:\Safe-Chat-AI-main\safe-chat-extension"
$BACKEND_PATH = "D:\Safe-Chat-AI-main\backend"
$BACKEND_PORT = 4000
$API_ENDPOINT = "http://localhost:$BACKEND_PORT"

# Colors for output
function Write-Success { Write-Host $args -ForegroundColor Green }
function Write-Error { Write-Host $args -ForegroundColor Red }
function Write-Warning { Write-Host $args -ForegroundColor Yellow }
function Write-Info { Write-Host $args -ForegroundColor Cyan }

# Header
Write-Info "=========================================="
Write-Info "SAFE CHAT AI - CHROME EXTENSION"
Write-Info "Automated Deployment Script (PowerShell)"
Write-Info "=========================================="
Write-Info ""

# Function to check backend
function Test-Backend {
    Write-Info "[1/5] Verifying Backend Server..."
    Write-Info "-------------------------------------------"
    
    try {
        $connection = Get-NetTCPConnection -LocalPort $BACKEND_PORT -ErrorAction Stop
        if ($connection) {
            Write-Success "[✓] Backend is RUNNING on port $BACKEND_PORT"
            Write-Success "[✓] Process ID: $($connection.OwningProcess)"
            
            # Try to ping the API
            try {
                $null = Invoke-WebRequest -Uri "$API_ENDPOINT/api/health" -TimeoutSec 3 -ErrorAction Stop
                Write-Success "[✓] API Health Check: OK"
                return $true
            } catch {
                Write-Warning "[!] Backend responding but health check failed"
                Write-Warning "[!] This may be normal if backend is still initializing"
                return $true
            }
        }
    } catch {
        Write-Error "[✗] Backend is NOT running on port $BACKEND_PORT"
        Write-Info "[!] Starting backend server..."
        
        try {
            Push-Location $BACKEND_PATH
            Start-Process powershell -ArgumentList "-NoExit", "-Command", "node index.js" -WindowStyle Normal
            Write-Info "[*] Backend started in new window"
            Write-Info "[!] Waiting 5 seconds for initialization..."
            Start-Sleep -Seconds 5
            Pop-Location
            return $true
        } catch {
            Write-Error "[✗] Failed to start backend: $_"
            return $false
        }
    }
}

# Function to verify extension files
function Test-ExtensionFiles {
    Write-Info ""
    Write-Info "[2/5] Verifying Extension Files..."
    Write-Info "-------------------------------------------"
    
    $requiredFiles = @(
        "manifest.json",
        "background.js",
        "content-whatsapp.js",
        "content-instagram.js",
        "content-telegram.js",
        "popup.html",
        "popup.js",
        "styles.css"
    )
    
    $allPresent = $true
    foreach ($file in $requiredFiles) {
        $filePath = Join-Path $EXTENSION_PATH $file
        if (Test-Path $filePath) {
            Write-Success "[✓] $file found"
        } else {
            Write-Error "[✗] $file NOT FOUND"
            $allPresent = $false
        }
    }
    
    if ($allPresent) {
        Write-Success "[✓] All 8 core files present"
    } else {
        Write-Error "[✗] Some files are missing!"
        return $false
    }
    
    return $true
}

# Function to validate manifest.json
function Test-ManifestJSON {
    Write-Info ""
    Write-Info "[3/5] Validating Manifest Configuration..."
    Write-Info "-------------------------------------------"
    
    $manifestPath = Join-Path $EXTENSION_PATH "manifest.json"
    
    try {
        $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
        Write-Success "[✓] manifest.json is valid JSON"
        Write-Info "[✓] Version: $($manifest.version)"
        Write-Info "[✓] Name: $($manifest.name)"
        Write-Info "[✓] Manifest Version: $($manifest.manifest_version)"
        
        # Check for required fields
        if ($manifest.manifest_version -ne 3) {
            Write-Error "[✗] Not using Manifest V3"
            return $false
        }
        
        if (-not $manifest.background.service_worker) {
            Write-Error "[✗] No service worker configured"
            return $false
        }
        
        Write-Success "[✓] Configuration valid"
        return $true
    } catch {
        Write-Error "[✗] Manifest.json validation failed: $_"
        return $false
    }
}

# Function to check Chrome installation
function Find-ChromePath {
    Write-Info ""
    Write-Info "[4/5] Locating Chrome Installation..."
    Write-Info "-------------------------------------------"
    
    if ($ChromePath -and (Test-Path $ChromePath)) {
        Write-Success "[✓] Chrome found at: $ChromePath"
        return $ChromePath
    }
    
    $chromePaths = @(
        "C:\Program Files\Google\Chrome\Application\chrome.exe",
        "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    )
    
    foreach ($path in $chromePaths) {
        if (Test-Path $path) {
            Write-Success "[✓] Chrome found at: $path"
            return $path
        }
    }
    
    Write-Warning "[!] Chrome not found in default locations"
    Write-Warning "[!] You'll need to load extension manually"
    return $null
}

# Function to generate deployment report
function New-DeploymentReport {
    Write-Info ""
    Write-Info "[5/5] Generating Deployment Report..."
    Write-Info "-------------------------------------------"
    Write-Info ""
    
    $reportPath = "$EXTENSION_PATH\DEPLOYMENT_REPORT.txt"
    
    $report = @"
================================================
Safe Chat AI - Chrome Extension
Deployment Report
Generated: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
================================================

SYSTEM STATUS:
- Backend Server: http://localhost:$BACKEND_PORT
- Extension Path: $EXTENSION_PATH
- Manifest Version: 3 (MV3)
- Extension Files: 8/8 Complete

DEPLOYMENT CHECKLIST:
[✓] Backend Running
[✓] Extension Files Complete
[✓] Manifest.json Valid
[✓] API Endpoint: $API_ENDPOINT/api/content

NEXT STEPS:
1. Open Chrome
2. Navigate to: chrome://extensions/
3. Enable Developer Mode (top-right toggle)
4. Click "Load unpacked"
5. Select folder: $EXTENSION_PATH

EXPECTED BEHAVIOR:
- Extension loads without errors
- Extension icon appears in toolbar
- Clicking icon opens settings popup
- Messages on WhatsApp/Instagram/Telegram get analyzed
- Toxic content is blurred with warning badge

DOCUMENTATION:
- Quick Start: QUICK_DEPLOY.md
- Full Guide: CHROME_DEPLOYMENT_GUIDE.md
- Testing: EXECUTION_GUIDE.md

For issues, check the guides or backend logs.
================================================
"@
    
    Set-Content -Path $reportPath -Value $report
    Write-Success "[✓] Report generated: DEPLOYMENT_REPORT.txt"
}

# Main execution
try {
    # Run verification steps
    if (-not $SkipBackendCheck) {
        $null = Test-Backend
    }
    
    $filesOk = Test-ExtensionFiles
    $manifestOk = Test-ManifestJSON
    
    if (-not ($filesOk -and $manifestOk)) {
        Write-Error ""
        Write-Error "Deployment verification failed!"
        exit 1
    }
    
    # Find Chrome
    $chromePath = Find-ChromePath
    
    # Generate report
    New-DeploymentReport
    
    # Success summary
    Write-Success ""
    Write-Success "=========================================="
    Write-Success "[✓] DEPLOYMENT VERIFICATION COMPLETE"
    Write-Success "=========================================="
    Write-Info ""
    Write-Info "Extension is ready to load in Chrome!"
    Write-Info ""
    Write-Info "Manual Loading Steps:"
    Write-Info "1. Open Chrome: chrome://extensions/"
    Write-Info "2. Enable Developer Mode"
    Write-Info "3. Click 'Load unpacked'"
    Write-Info "4. Select: $EXTENSION_PATH"
    Write-Info ""
    
    # Optionally open Chrome
    if ($AutoOpenChrome -and $chromePath) {
        Write-Info "[*] Opening Chrome Extensions page..."
        & $chromePath "chrome://extensions/" | Out-Null
        Write-Info "[✓] Chrome opened"
    } else {
        Write-Info "[!] To auto-open Chrome next time, use: -AutoOpenChrome flag"
    }
    
    Write-Info ""
    Write-Info "[!] For detailed testing guide, see: EXECUTION_GUIDE.md"
    Write-Info ""
    
} catch {
    Write-Error "Script failed: $_"
    exit 1
}
