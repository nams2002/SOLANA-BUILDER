#!/bin/bash

# Production Deployment Script for Solana Bundler

set -e

echo "🚀 Deploying Solana Bundler to Production..."

# Check if running as root
if [ "$EUID" -eq 0 ]; then
    echo "❌ Please do not run this script as root"
    exit 1
fi

# Check if production.env exists
if [ ! -f "production.env" ]; then
    echo "❌ production.env file not found. Please create it first."
    exit 1
fi

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed. Please install Docker first."
    exit 1
fi

# Check if Docker Compose is installed
if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

echo "✅ Prerequisites check passed"

# Create production directories
echo "📁 Creating production directories..."
sudo mkdir -p /var/log/solana-bundler
sudo mkdir -p /opt/solana-bundler
sudo mkdir -p /etc/solana-bundler

# Set permissions
sudo chown -R $USER:$USER /var/log/solana-bundler
sudo chown -R $USER:$USER /opt/solana-bundler
sudo chown -R $USER:$USER /etc/solana-bundler

# Copy configuration
echo "📝 Setting up configuration..."
cp production.env /etc/solana-bundler/.env
cp docker-compose.yml /opt/solana-bundler/
cp Dockerfile /opt/solana-bundler/

# Create systemd service
echo "🔧 Creating systemd service..."
sudo tee /etc/systemd/system/solana-bundler.service > /dev/null <<EOF
[Unit]
Description=Solana Bundler Service
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/solana-bundler
ExecStart=/usr/bin/docker-compose up -d
ExecStop=/usr/bin/docker-compose down
TimeoutStartSec=0
User=$USER
Group=$USER

[Install]
WantedBy=multi-user.target
EOF

# Reload systemd
sudo systemctl daemon-reload

# Enable service
sudo systemctl enable solana-bundler

echo "✅ Production deployment setup complete!"
echo ""
echo "🎯 Next Steps:"
echo "1. Edit /etc/solana-bundler/.env with your production settings:"
echo "   - Set your BUNDLER_PRIVATE_KEY"
echo "   - Configure your domain in CORS_ORIGIN"
echo "   - Set a secure JWT_SECRET"
echo "   - Configure SSL certificates if using HTTPS"
echo ""
echo "2. Start the service:"
echo "   sudo systemctl start solana-bundler"
echo ""
echo "3. Check status:"
echo "   sudo systemctl status solana-bundler"
echo ""
echo "4. View logs:"
echo "   sudo journalctl -u solana-bundler -f"
echo ""
echo "5. Set up monitoring (optional):"
echo "   sudo systemctl start solana-bundler-prometheus"
echo "   sudo systemctl start solana-bundler-grafana"
echo ""
echo "⚠️  IMPORTANT: Make sure to:"
echo "   - Fund your production wallet with SOL"
echo "   - Set up proper SSL certificates"
echo "   - Configure firewall rules"
echo "   - Set up monitoring and alerting"
echo "   - Test thoroughly before going live"
