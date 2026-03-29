#!/usr/bin/env python3
"""
Quick start script for multi-modal moderation system.
Handles setup, downloads, and API startup.

Usage:
    python quickstart_multimodal.py --setup       # Initial setup
    python quickstart_multimodal.py --start-api   # Start API server
    python quickstart_multimodal.py --test        # Run tests
"""

import os
import sys
import subprocess
import argparse
from pathlib import Path
from typing import Optional

def print_banner():
    """Print welcome banner."""
    print("""
╔══════════════════════════════════════════════════════════════╗
║   🚀 Safe-Chat AI: Multi-Modal Moderation System            ║
║   Advanced Toxicity Detection (Text, Image, Audio, Video)   ║
╚══════════════════════════════════════════════════════════════╝
    """)

def check_python():
    """Check Python version."""
    version = sys.version_info
    if version.major < 3 or version.minor < 9:
        print("❌ Python 3.9+ required")
        sys.exit(1)
    print(f"✓ Python {version.major}.{version.minor}.{version.micro}")

def check_pytorch():
    """Check PyTorch installation."""
    try:
        import torch
        cuda_available = torch.cuda.is_available()
        device = f"CUDA: {torch.cuda.get_device_name(0)}" if cuda_available else "CPU"
        print(f"✓ PyTorch {torch.__version__} ({device})")
        return cuda_available
    except ImportError:
        print("❌ PyTorch not installed")
        return False

def install_dependencies():
    """Install Python dependencies."""
    print("\n📦 Installing dependencies...")
    
    requirements_file = Path(__file__).parent / "requirements_multimodal.txt"
    
    if requirements_file.exists():
        cmd = [sys.executable, "-m", "pip", "install", "-r", str(requirements_file)]
        result = subprocess.run(cmd, capture_output=True, text=True)
        
        if result.returncode == 0:
            print("✓ Dependencies installed")
        else:
            print(f"❌ Installation failed: {result.stderr}")
            return False
    else:
        print(f"❌ Requirements file not found: {requirements_file}")
        return False
    
    return True

def download_nltk_data():
    """Download required NLTK data."""
    print("\n📚 Downloading NLTK data...")
    
    try:
        import nltk
        
        packages = ['punkt', 'stopwords', 'wordnet']
        for package in packages:
            try:
                nltk.data.find(f'tokenizers/{package}' if package == 'punkt' else f'corpora/{package}')
            except LookupError:
                print(f"  - Downloading {package}...")
                nltk.download(package, quiet=True)
        
        print("✓ NLTK data ready")
        return True
    except Exception as e:
        print(f"⚠ NLTK setup warning: {e}")
        return True  # Non-critical

def setup_directories():
    """Create necessary directories."""
    print("\n📁 Creating directories...")
    
    dirs = [
        "datasets",
        "datasets/text",
        "datasets/image",
        "datasets/audio",
        "datasets/video",
        "datasets/documents",
        "models",
        "logs"
    ]
    
    for d in dirs:
        Path(d).mkdir(parents=True, exist_ok=True)
    
    print(f"✓ {len(dirs)} directories created")

def create_env_file():
    """Create .env file if it doesn't exist."""
    print("\n⚙️ Setting up environment...")
    
    env_file = Path(".env")
    
    if not env_file.exists():
        env_content = """# Multi-Modal ML API Configuration
ML_API_HOST=0.0.0.0
ML_API_PORT=8001
ML_API_WORKERS=4

# Model Configuration
TEXT_MODEL_NAME=roberta-hate-speech-multilingual-v2
IMAGE_MODEL_NAME=Falconsai/nsfw_image_detection
AUDIO_MODEL_NAME=superb/wav2vec2-large-xlsr-53-gender

# GPU Configuration
USE_CUDA=true
GPU_MEMORY_FRACTION=0.8

# API Limits
MAX_TEXT_LENGTH=5000
MAX_IMAGE_SIZE=10485760
MAX_AUDIO_SIZE=52428800
MAX_VIDEO_SIZE=524288000

# Backend Integration
BACKEND_URL=http://localhost:4000
ML_API_URL=http://localhost:8001
"""
        env_file.write_text(env_content)
        print(f"✓ Created .env file")
    else:
        print(f"✓ .env file already exists")

def start_api_server(host: str = "0.0.0.0", port: int = 8001, workers: int = 4):
    """Start the API server."""
    print(f"\n🚀 Starting API server on {host}:{port}...")
    
    try:
        import uvicorn
        from multimodal_api_server import app
        
        print(f"\n{'='*60}")
        print(f"API Documentation: http://localhost:{port}/docs")
        print(f"Health Check: http://localhost:{port}/health")
        print(f"{'='*60}\n")
        
        uvicorn.run(
            app,
            host=host,
            port=port,
            log_level="info",
            workers=workers
        )
    except Exception as e:
        print(f"❌ Error starting server: {e}")
        sys.exit(1)

def run_tests():
    """Run basic tests."""
    print("\n🧪 Running tests...\n")
    
    try:
        import requests
        import json
        import time
        
        BASE_URL = "http://localhost:8001"
        
        # Wait for server
        print("Waiting for API server...")
        for i in range(10):
            try:
                response = requests.get(f"{BASE_URL}/health")
                if response.status_code == 200:
                    break
            except:
                time.sleep(1)
        
        # Test 1: Health check
        print("\n📋 Test 1: Health Check")
        response = requests.get(f"{BASE_URL}/health")
        assert response.status_code == 200
        print("✓ API is healthy")
        
        # Test 2: Text analysis
        print("\n📝 Test 2: Text Analysis")
        response = requests.post(
            f"{BASE_URL}/analyze/text",
            json={"text": "This is a test message"}
        )
        result = response.json()
        assert 'final_score' in result
        print(f"✓ Score: {result['final_score']:.3f}, Severity: {result['severity']}")
        
        # Test 3: Metrics
        print("\n📊 Test 3: Metrics")
        response = requests.get(f"{BASE_URL}/metrics")
        metrics = response.json()
        print(f"✓ Texts analyzed: {metrics['text_analyzed']}")
        
        print("\n✅ All tests passed!\n")
        
    except Exception as e:
        print(f"❌ Test failed: {e}")
        sys.exit(1)

def show_usage():
    """Show usage information."""
    print("""
📚 QUICK START GUIDE
════════════════════════════════════════════════════════════

1️⃣  SETUP (First time only):
    python quickstart_multimodal.py --setup

2️⃣  DOWNLOAD DATASETS (Optional):
    - Text: Install Kaggle API and download manually
    - Audio: Download RAVDESS from Zenodo
    - See DATASETS_COMPREHENSIVE.md for links

3️⃣  FINE-TUNE MODELS (Optional):
    python train_multimodal.py

4️⃣  START API SERVER:
    python quickstart_multimodal.py --start-api

5️⃣  RUN TESTS:
    python quickstart_multimodal.py --test

6️⃣  VIEW API DOCS:
    Open: http://localhost:8001/docs

════════════════════════════════════════════════════════════

📖 DOCUMENTATION:
    - DATASETS_COMPREHENSIVE.md - Dataset sources & setup
    - MULTIMODAL_IMPLEMENTATION_GUIDE.md - Full implementation
    - models_multimodal.py - Model architecture
    - preprocess_multimodal.py - Preprocessing pipelines

🔗 BACKEND INTEGRATION:
    - See MULTIMODAL_IMPLEMENTATION_GUIDE.md (Part 5)
    - Routes ready in backend/index.js
    - API endpoint: /api/moderate

════════════════════════════════════════════════════════════
    """)

def main():
    """Main entry point."""
    print_banner()
    
    parser = argparse.ArgumentParser(description="Safe-Chat AI Multi-Modal Setup")
    parser.add_argument("--setup", action="store_true", help="Run setup")
    parser.add_argument("--start-api", action="store_true", help="Start API server")
    parser.add_argument("--test", action="store_true", help="Run tests")
    parser.add_argument("--host", default="0.0.0.0", help="API host")
    parser.add_argument("--port", type=int, default=8001, help="API port")
    parser.add_argument("--workers", type=int, default=4, help="API workers")
    parser.add_argument("--help-interactive", action="store_true", help="Show extended help")
    
    args = parser.parse_args()
    
    # Check environment
    print("\n✅ Environment Check:")
    check_python()
    cuda_available = check_pytorch()
    
    if args.help_interactive:
        show_usage()
    elif args.setup:
        print("\n🔧 Running Setup...\n")
        check_python()
        install_dependencies()
        download_nltk_data()
        setup_directories()
        create_env_file()
        show_usage()
        print("✅ Setup complete!\n")
    elif args.start_api:
        start_api_server(host=args.host, port=args.port, workers=args.workers)
    elif args.test:
        run_tests()
    else:
        show_usage()

if __name__ == "__main__":
    main()
