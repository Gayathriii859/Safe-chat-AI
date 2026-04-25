#!/bin/bash

# =====================================================================
# SafeChat Production Deployment Script
# =====================================================================
# This script prepares SafeChat for production deployment
# Usage: ./deploy.sh [backend|frontend|all]

set -e  # Exit on error

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Functions
log_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

log_step() {
    echo -e "\n${GREEN}==>${NC} $1\n"
}

# Check if Docker is installed
check_docker() {
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed"
        exit 1
    fi
    log_info "Docker found: $(docker --version)"
}

# Check if Docker Compose is installed
check_docker_compose() {
    if ! command -v docker-compose &> /dev/null; then
        log_error "Docker Compose is not installed"
        exit 1
    fi
    log_info "Docker Compose found: $(docker-compose --version)"
}

# Validate environment variables
validate_env() {
    log_step "Validating environment variables"
    
    local required_vars=(
        "JWT_SECRET"
        "SESSION_SECRET"
        "MONGODB_URI"
        "FRONTEND_URL"
        "CORS_ORIGIN"
    )
    
    for var in "${required_vars[@]}"; do
        if [ -z "${!var}" ]; then
            log_error "Required environment variable not set: $var"
            exit 1
        fi
    done
    
    log_info "All required environment variables are set"
}

# Build backend
build_backend() {
    log_step "Building backend Docker image"
    
    if [ ! -f "backend/Dockerfile.production" ]; then
        log_error "backend/Dockerfile.production not found"
        exit 1
    fi
    
    docker build -f backend/Dockerfile.production -t safechat-backend:latest ./backend
    log_info "Backend image built successfully"
}

# Build frontend
build_frontend() {
    log_step "Building frontend Docker image"
    
    if [ ! -f "frontend/Dockerfile.production" ]; then
        log_error "frontend/Dockerfile.production not found"
        exit 1
    fi
    
    docker build -f frontend/Dockerfile.production -t safechat-frontend:latest ./frontend
    log_info "Frontend image built successfully"
}

# Push to registry (optional)
push_images() {
    log_step "Pushing images to registry"
    
    if [ -z "$DOCKER_REGISTRY" ]; then
        log_warn "DOCKER_REGISTRY not set, skipping push"
        return
    fi
    
    docker tag safechat-backend:latest "$DOCKER_REGISTRY/safechat-backend:latest"
    docker tag safechat-frontend:latest "$DOCKER_REGISTRY/safechat-frontend:latest"
    
    docker push "$DOCKER_REGISTRY/safechat-backend:latest"
    docker push "$DOCKER_REGISTRY/safechat-frontend:latest"
    
    log_info "Images pushed successfully"
}

# Deploy using Docker Compose
deploy_compose() {
    log_step "Deploying with Docker Compose"
    
    if [ ! -f "docker-compose.production.yml" ]; then
        log_error "docker-compose.production.yml not found"
        exit 1
    fi
    
    docker-compose -f docker-compose.production.yml up -d
    log_info "Containers started successfully"
    
    # Wait for services to be healthy
    log_step "Waiting for services to be healthy"
    sleep 10
    
    docker-compose -f docker-compose.production.yml ps
}

# Health check
health_check() {
    log_step "Running health checks"
    
    local max_retries=5
    local retry=0
    
    while [ $retry -lt $max_retries ]; do
        if curl -f http://localhost:4000/health 2>/dev/null; then
            log_info "Backend is healthy"
            break
        fi
        retry=$((retry + 1))
        if [ $retry -lt $max_retries ]; then
            log_warn "Backend not ready, retrying... ($retry/$max_retries)"
            sleep 5
        fi
    done
    
    if [ $retry -eq $max_retries ]; then
        log_error "Backend health check failed"
        exit 1
    fi
    
    log_info "All health checks passed"
}

# Main deployment
main() {
    local deploy_type="${1:-all}"
    
    log_info "SafeChat Production Deployment Script"
    log_info "Deployment Type: $deploy_type"
    
    # Pre-deployment checks
    check_docker
    check_docker_compose
    validate_env
    
    case $deploy_type in
        backend)
            build_backend
            push_images
            ;;
        frontend)
            build_frontend
            push_images
            ;;
        all)
            build_backend
            build_frontend
            push_images
            deploy_compose
            health_check
            ;;
        *)
            log_error "Invalid deployment type. Use: backend, frontend, or all"
            exit 1
            ;;
    esac
    
    log_step "Deployment completed successfully!"
    echo -e "${GREEN}SafeChat is ready for production${NC}"
}

# Run main function
main "$@"
