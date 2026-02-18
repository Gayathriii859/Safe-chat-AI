#!/bin/bash

# Deployment Preparation Script for Safe Chat AI

echo "🚀 Safe Chat AI - Deployment Preparation"
echo "========================================="
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Check if we're in the right directory
if [ ! -f "package.json" ] && [ ! -d "backend" ] && [ ! -d "frontend" ]; then
    echo -e "${RED}Error: Please run this script from the project root directory${NC}"
    exit 1
fi

echo -e "${YELLOW}Step 1: Installing backend dependencies...${NC}"
cd backend
npm install
if [ $? -eq 0 ]; then
    echo -e "${GREEN}✓ Backend dependencies installed${NC}"
else
    echo -e "${RED}✗ Failed to install backend dependencies${NC}"
    exit 1
fi
cd ..

echo ""
echo -e "${YELLOW}Step 2: Installing frontend dependencies...${NC}"
cd frontend
npm install
if [ $? -eq 0 ]; then
    echo -e "${GREEN}✓ Frontend dependencies installed${NC}"
else
    echo -e "${RED}✗ Failed to install frontend dependencies${NC}"
    exit 1
fi

echo ""
echo -e "${YELLOW}Step 3: Testing frontend build...${NC}"
npm run build
if [ $? -eq 0 ]; then
    echo -e "${GREEN}✓ Frontend build successful${NC}"
else
    echo -e "${RED}✗ Frontend build failed${NC}"
    exit 1
fi
cd ..

echo ""
echo -e "${GREEN}=========================================${NC}"
echo -e "${GREEN}✓ All checks passed!${NC}"
echo ""
echo -e "${YELLOW}Next Steps:${NC}"
echo "1. Commit and push changes to GitHub:"
echo "   git add ."
echo "   git commit -m 'Prepare for deployment'"
echo "   git push origin main"
echo ""
echo "2. Deploy Backend to Render:"
echo "   - Visit: https://render.com"
echo "   - Create new Web Service"
echo "   - Connect GitHub repository"
echo "   - Set environment variables"
echo ""
echo "3. Deploy Frontend to Netlify:"
echo "   - Visit: https://netlify.com"
echo "   - Create new site from Git"
echo "   - Configure build settings"
echo "   - Set environment variables"
echo ""
echo "For detailed instructions, see DEPLOYMENT.md"
