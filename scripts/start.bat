@echo off
REM Solana Bundler Service Startup Script for Windows

echo 🚀 Starting Solana Bundler Service...

REM Check if Node.js is installed
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ Node.js is not installed. Please install Node.js 18+ and try again.
    pause
    exit /b 1
)

REM Check if .env file exists
if not exist .env (
    echo ⚠️  .env file not found. Creating from template...
    if exist env.example (
        copy env.example .env >nul
        echo ✅ Created .env file from template. Please edit it with your configuration.
        echo    Don't forget to set your BUNDLER_PRIVATE_KEY!
        pause
        exit /b 1
    ) else (
        echo ❌ env.example file not found. Please create a .env file manually.
        pause
        exit /b 1
    )
)

REM Install dependencies if node_modules doesn't exist
if not exist node_modules (
    echo 📦 Installing dependencies...
    npm install
)

REM Build the project
echo 🔨 Building project...
npm run build

REM Create logs directory
if not exist logs mkdir logs

REM Start the service
echo 🎯 Starting Solana Bundler Service...
echo    API Server: http://localhost:3000
echo    WebSocket: ws://localhost:3001
echo    Metrics: http://localhost:9090/metrics
echo.
echo Press Ctrl+C to stop the service
echo.

npm start

