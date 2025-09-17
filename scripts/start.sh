#!/bin/bash

# Solana Bundler Service Startup Script

set -e

echo "🚀 Starting Solana Bundler Service..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 18+ and try again."
    exit 1
fi

# Check Node.js version
NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo "❌ Node.js version 18+ is required. Current version: $(node -v)"
    exit 1
fi

# Check if .env file exists
if [ ! -f .env ]; then
    echo "⚠️  .env file not found. Creating from template..."
    if [ -f env.example ]; then
        cp env.example .env
        echo "✅ Created .env file from template. Please edit it with your configuration."
        echo "   Don't forget to set your BUNDLER_PRIVATE_KEY!"
        exit 1
    else
        echo "❌ env.example file not found. Please create a .env file manually."
        exit 1
    fi
fi

# Check if BUNDLER_PRIVATE_KEY is set
if ! grep -q "BUNDLER_PRIVATE_KEY=" .env || grep -q "BUNDLER_PRIVATE_KEY=your_bundler_private_key_here" .env; then
    echo "❌ BUNDLER_PRIVATE_KEY is not set in .env file."
    echo "   Please set your bundler wallet private key in the .env file."
    exit 1
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Build the project
echo "🔨 Building project..."
npm run build

# Create logs directory
mkdir -p logs

# Start the service
echo "🎯 Starting Solana Bundler Service..."
echo "   API Server: http://localhost:3000"
echo "   WebSocket: ws://localhost:3001"
echo "   Metrics: http://localhost:9090/metrics"
echo ""
echo "Press Ctrl+C to stop the service"
echo ""

npm start

