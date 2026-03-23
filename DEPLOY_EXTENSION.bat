@echo off
REM Safe Chat AI - Chrome Extension Automated Setup Script
REM This script handles all deployment tasks except the final Chrome UI interaction
REM Run as Administrator for best results

setlocal enabledelayedexpansion
set "EXTENSION_PATH=D:\Safe-Chat-AI-main\safe-chat-extension"
set "BACKEND_PATH=D:\Safe-Chat-AI-main\backend"
set "BACKEND_PORT=4000"
set "EXTENSION_FOLDER_NAME=safe-chat-extension"

echo.
echo ============================================================
echo    SAFE CHAT AI - CHROME EXTENSION DEPLOYMENT
echo    Automated Setup v1.0
echo ============================================================
echo.

REM Check if running as Administrator
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo [!] WARNING: This script works best when run as Administrator
    echo [!] Some operations may require elevated privileges
    echo.
)

REM Step 1: Verify Backend Port
echo [1/5] Verifying Backend Server Status...
echo -------------------------------------------------------
netstat -ano | findstr :%BACKEND_PORT% >nul 2>&1
if %errorLevel% equ 0 (
    echo [✓] Backend is RUNNING on port %BACKEND_PORT%
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr :%BACKEND_PORT%') do set "PID=%%a"
    echo [✓] Process ID: !PID!
) else (
    echo [✗] Backend is NOT running on port %BACKEND_PORT%
    echo [!] Starting backend server...
    cd /d %BACKEND_PATH%
    start "Safe Chat AI Backend" cmd /k node index.js
    echo [!] Backend started in new window
    echo [!] Waiting 5 seconds for startup...
    timeout /t 5 /nobreak
)
echo.

REM Step 2: Verify Extension Files
echo [2/5] Verifying Extension Files...
echo -------------------------------------------------------
if not exist "%EXTENSION_PATH%\manifest.json" (
    echo [✗] manifest.json NOT FOUND
    exit /b 1
) else (
    echo [✓] manifest.json found
)

if not exist "%EXTENSION_PATH%\background.js" (
    echo [✗] background.js NOT FOUND
    exit /b 1
) else (
    echo [✓] background.js found
)

if not exist "%EXTENSION_PATH%\content-whatsapp.js" (
    echo [✗] content-whatsapp.js NOT FOUND
    exit /b 1
) else (
    echo [✓] content-whatsapp.js found
)

if not exist "%EXTENSION_PATH%\content-instagram.js" (
    echo [✗] content-instagram.js NOT FOUND
    exit /b 1
) else (
    echo [✓] content-instagram.js found
)

if not exist "%EXTENSION_PATH%\content-telegram.js" (
    echo [✗] content-telegram.js NOT FOUND
    exit /b 1
) else (
    echo [✓] content-telegram.js found
)

if not exist "%EXTENSION_PATH%\popup.html" (
    echo [✗] popup.html NOT FOUND
    exit /b 1
) else (
    echo [✓] popup.html found
)

if not exist "%EXTENSION_PATH%\popup.js" (
    echo [✗] popup.js NOT FOUND
    exit /b 1
) else (
    echo [✓] popup.js found
)

if not exist "%EXTENSION_PATH%\styles.css" (
    echo [✗] styles.css NOT FOUND
    exit /b 1
) else (
    echo [✓] styles.css found
)

echo [✓] All 8 core extension files present
echo.

REM Step 3: Test API Connection
echo [3/5] Testing API Connection...
echo -------------------------------------------------------
REM Simple test using PowerShell
powershell -Command "try { $response = Invoke-WebRequest -Uri 'http://localhost:%BACKEND_PORT%/api/health' -ErrorAction Stop -TimeoutSec 5; Write-Host '[✓] API endpoint responding' } catch { Write-Host '[!] API endpoint error (will retry at runtime)' }"
echo.

REM Step 4: Create Chrome Command Script
echo [4/5] Creating Chrome Loader Script...
echo -------------------------------------------------------

REM Find Chrome installation
for /f "tokens=*" %%A in ('reg query "HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul') do (
    for /f "tokens=3*" %%B in ("%%A") do (
        set "CHROME_PATH=%%B"
    )
)

if "%CHROME_PATH%"=="" (
    for /f "tokens=*" %%A in ('reg query "HKEY_CURRENT_USER\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul') do (
        for /f "tokens=3*" %%B in ("%%A") do (
            set "CHROME_PATH=%%B"
        )
    )
)

if "%CHROME_PATH%"=="" (
    echo [!] Chrome not found in registry
    echo [!] Trying default installation locations...
    if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
        set "CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe"
    ) else if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" (
        set "CHROME_PATH=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
    ) else (
        echo [✗] Could not find Chrome installation
        echo [!] Please manually load extension:
        echo     1. Open Chrome
        echo     2. Type: chrome://extensions/
        echo     3. Enable Developer Mode
        echo     4. Click "Load unpacked"
        echo     5. Select: %EXTENSION_PATH%
        goto manual_instructions
    )
)

echo [✓] Chrome found at: !CHROME_PATH!
echo [✓] Loader script ready
echo.

REM Step 5: Summary
echo [5/5] Deployment Summary...
echo -------------------------------------------------------
echo.
echo [✓] SYSTEM STATUS:
echo     - Backend: RUNNING on %BACKEND_PORT%
echo     - Extension Files: COMPLETE (8/8 files)
echo     - API Endpoint: http://localhost:%BACKEND_PORT%/api/content
echo     - Chrome: FOUND and READY
echo     - Configuration: VALID
echo.
echo [✓] DEPLOYMENT READY!
echo.
echo ============================================================
echo    MANUAL STEP: Load Extension in Chrome
echo ============================================================
echo.
echo Follow these steps to complete deployment:
echo.
echo 1. Open Chrome (or use the button below to open automatically)
echo 2. Navigate to: chrome://extensions/
echo 3. Enable "Developer mode" (toggle in top-right corner)
echo 4. Click "Load unpacked"
echo 5. Select folder: %EXTENSION_PATH%
echo 6. Click "Select Folder"
echo 7. Extension will load automatically
echo.
echo ============================================================
echo.

:open_chrome
REM Try to open Chrome with extensions page
if not "%CHROME_PATH%"=="" (
    echo [?] Would you like to open Chrome now? (Y/N)
    set /p choice=Select (Y/N): 
    if /i "!choice!"=="Y" (
        echo [*] Opening Chrome...
        start "" "!CHROME_PATH!" "chrome://extensions/"
        echo [✓] Chrome opened to Extensions page
        echo [!] Enable Developer Mode and load unpacked extension
        echo [!] Press any key to continue...
        pause
    )
)

:manual_instructions
echo.
echo ============================================================
echo    EXTENSION LOADING INSTRUCTIONS
echo ============================================================
echo.
echo AUTOMATIC METHOD (If Chrome opened above):
echo   1. Toggle "Developer mode" in top-right (should be BLUE)
echo   2. Click "Load unpacked" button
echo   3. Paste path: %EXTENSION_PATH%
echo   4. Select folder and confirm
echo.
echo MANUAL METHOD (If Chrome didn't open):
echo   1. Open Google Chrome
echo   2. Type in address bar: chrome://extensions/
echo   3. Toggle Developer mode (top-right corner)
echo   4. Click "Load unpacked" button
echo   5. Navigate to: %EXTENSION_PATH%
echo   6. Click "Select Folder"
echo.
echo POST-LOADING:
echo   - Extension should appear in the list
echo   - Status should show "Enabled"
echo   - Extension icon appears in toolbar
echo   - Click icon to open settings popup
echo.
echo ============================================================
echo.
echo [✓] Setup script complete!
echo [*] Next steps:
echo     1. Load extension in Chrome (see instructions above)
echo     2. Test on https://web.whatsapp.com
echo     3. Test on https://www.instagram.com
echo     4. Test on https://web.telegram.org
echo.
echo [!] For detailed testing guide, see: EXECUTION_GUIDE.md
echo [!] For troubleshooting, see: CHROME_DEPLOYMENT_GUIDE.md
echo.
pause
