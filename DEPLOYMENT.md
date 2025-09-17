# 🚀 Production Deployment Guide

This guide will help you deploy your Solana Bundler to production and start earning fees from clients.

## 📋 Prerequisites

- Linux server (Ubuntu 20.04+ recommended)
- Docker and Docker Compose installed
- Domain name with SSL certificate
- Solana wallet with SOL for fees
- Basic knowledge of server administration

## 🛠️ Step 1: Server Setup

### Install Docker and Docker Compose
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/download/v2.20.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Logout and login again to apply group changes
```

### Configure Firewall
```bash
# Allow necessary ports
sudo ufw allow 22    # SSH
sudo ufw allow 80    # HTTP
sudo ufw allow 443   # HTTPS
sudo ufw allow 3000  # API (if direct access needed)
sudo ufw enable
```

## 🔧 Step 2: Configuration

### 1. Create Production Wallet
```bash
# Generate a new wallet for production
solana-keygen new --outfile production-wallet.json --no-bip39-passphrase

# Fund the wallet with SOL
solana transfer <your-production-public-key> 10 --from <your-funding-wallet>
```

### 2. Configure Environment
```bash
# Copy production configuration
cp production.env .env

# Edit the configuration
nano .env
```

**Important settings to configure:**
- `BUNDLER_PRIVATE_KEY`: Your production wallet private key
- `SOLANA_RPC_URL`: Use a reliable RPC provider (e.g., QuickNode, Alchemy)
- `CORS_ORIGIN`: Your domain name
- `JWT_SECRET`: Generate a secure random string
- `GRAFANA_PASSWORD`: Set a strong password for monitoring

### 3. Set up SSL Certificates
```bash
# Using Let's Encrypt (recommended)
sudo apt install certbot
sudo certbot certonly --standalone -d your-domain.com -d monitoring.your-domain.com

# Copy certificates to nginx directory
sudo mkdir -p nginx/ssl
sudo cp /etc/letsencrypt/live/your-domain.com/fullchain.pem nginx/ssl/cert.pem
sudo cp /etc/letsencrypt/live/your-domain.com/privkey.pem nginx/ssl/private.key
sudo chown -R $USER:$USER nginx/ssl/
```

## 🚀 Step 3: Deployment

### 1. Deploy the Service
```bash
# Make deployment script executable
chmod +x scripts/deploy-production.sh

# Run deployment
./scripts/deploy-production.sh
```

### 2. Start the Service
```bash
# Start the bundler service
sudo systemctl start solana-bundler

# Check status
sudo systemctl status solana-bundler

# View logs
sudo journalctl -u solana-bundler -f
```

### 3. Verify Deployment
```bash
# Check health
curl https://your-domain.com/health

# Check API
curl https://your-domain.com/api/stats

# Check WebSocket (test in browser console)
const ws = new WebSocket('wss://your-domain.com/ws');
```

## 💰 Step 4: Fee Configuration

### Default Fee Structure
- **Client Fee**: 0.5% (50 basis points)
- **Minimum Fee**: 0.000001 SOL (1000 lamports)
- **Priority Fee Multiplier**: 1.2x

### Customize Fees
You can adjust fees by modifying the environment variables:
```bash
# Edit fee settings in .env
CLIENT_FEE_BPS=100        # 1% fee
MINIMUM_FEE_LAMPORTS=5000 # 0.000005 SOL minimum
PRIORITY_FEE_MULTIPLIER=1.5 # 1.5x priority fee multiplier
```

## 📊 Step 5: Monitoring Setup

### Access Monitoring
- **Grafana**: https://monitoring.your-domain.com
- **Prometheus**: https://monitoring.your-domain.com/prometheus

### Key Metrics to Monitor
- Transaction processing rate
- Queue size
- Success rate
- Fee collection
- System resources

## 🔒 Step 6: Security Hardening

### 1. API Key Authentication
```bash
# Generate API keys for clients
openssl rand -hex 32
```

### 2. Rate Limiting
The default rate limits are:
- API: 10 requests/second
- WebSocket: 5 connections/second

### 3. SSL/TLS
Ensure HTTPS is properly configured and HTTP redirects to HTTPS.

## 📱 Step 7: Client Integration

### JavaScript SDK
```javascript
const bundler = new SolanaBundlerClient({
  apiUrl: 'https://your-domain.com',
  wsUrl: 'wss://your-domain.com/ws',
  apiKey: 'your-api-key'
});

// Submit transaction
const result = await bundler.submitTransaction(transaction, {
  priorityFee: 1000,
  userAddress: userPublicKey
});
```

### REST API
```bash
# Submit transaction
curl -X POST https://your-domain.com/api/submitTransaction \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-api-key" \
  -d '{
    "transaction": "base64_encoded_transaction",
    "priorityFee": 1000
  }'
```

## 💡 Step 8: Business Model

### Revenue Streams
1. **Transaction Fees**: Charge clients a percentage of transaction value
2. **Priority Fees**: Charge extra for faster processing
3. **API Access**: Monthly subscription for API access
4. **White-label**: License the bundler to other projects

### Pricing Strategy
- Start with competitive rates (0.5-1% fee)
- Offer volume discounts for large clients
- Premium support for enterprise customers

## 🔧 Maintenance

### Regular Tasks
- Monitor system resources
- Update dependencies
- Backup configuration and data
- Review and adjust fee structure
- Monitor Solana network changes

### Scaling
- Add more bundler instances behind load balancer
- Use Redis cluster for high availability
- Implement database for transaction history
- Add more RPC endpoints for redundancy

## 📞 Support

### Common Issues
1. **High queue size**: Increase bundle timeout or add more instances
2. **Failed transactions**: Check RPC endpoint reliability
3. **High fees**: Adjust fee structure or optimize bundling logic

### Getting Help
- Check logs: `sudo journalctl -u solana-bundler -f`
- Monitor metrics in Grafana
- Review Solana network status

## 🎯 Success Metrics

Track these KPIs:
- **Transaction Volume**: Number of transactions processed
- **Revenue**: Total fees collected
- **Success Rate**: Percentage of successful transactions
- **Latency**: Average time from submission to confirmation
- **Uptime**: Service availability percentage

---

**Congratulations!** You now have a production-ready Solana Bundler that can earn fees from clients. Start with a small fee structure and gradually optimize based on usage patterns and market conditions.

