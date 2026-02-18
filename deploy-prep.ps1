# Safe Chat AI - Deployment Preparation Script
# PowerShell version

Write-Host "🚀 Safe Chat AI - Deployment Preparation" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""

# Check if we're in the right directory
if (-not (Test-Path "backend") -or -not (Test-Path "frontend")) {
    Write-Host "Error: Please run this script from the project root directory" -ForegroundColor Red
    exit 1
}

Write-Host "Step 1: Installing backend dependencies..." -ForegroundColor Yellow
Set-Location backend
npm install
if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ Backend dependencies installed" -ForegroundColor Green
} else {
    Write-Host "✗ Failed to install backend dependencies" -ForegroundColor Red
    exit 1
}
Set-Location ..

Write-Host ""
Write-Host "Step 2: Installing frontend dependencies..." -ForegroundColor Yellow
Set-Location frontend
npm install
if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ Frontend dependencies installed" -ForegroundColor Green
} else {
    Write-Host "✗ Failed to install frontend dependencies" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Step 3: Testing frontend build..." -ForegroundColor Yellow
npm run build
if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ Frontend build successful" -ForegroundColor Green
} else {
    Write-Host "✗ Frontend build failed" -ForegroundColor Red
    exit 1
}
Set-Location ..

Write-Host ""
Write-Host "=========================================" -ForegroundColor Green
Write-Host "✓ All checks passed!" -ForegroundColor Green
Write-Host ""
Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "1. Commit and push changes to GitHub:"
Write-Host "   git add ."
Write-Host "   git commit -m 'Prepare for deployment'"
Write-Host "   git push origin main"
Write-Host ""
Write-Host "2. Deploy Backend to Render:"
Write-Host "   - Visit: https://render.com"
Write-Host "   - Create new Web Service"
Write-Host "   - Connect GitHub repository"
Write-Host "   - Set environment variables"
Write-Host ""
Write-Host "3. Deploy Frontend to Netlify:"
Write-Host "   - Visit: https://netlify.com"
Write-Host "   - Create new site from Git"
Write-Host "   - Configure build settings"
Write-Host "   - Set environment variables"
Write-Host ""
Write-Host "For detailed instructions, see DEPLOYMENT.md"
