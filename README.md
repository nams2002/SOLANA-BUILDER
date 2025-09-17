# Solana Bundler Service

A production-ready Solana transaction bundler service that aggregates, simulates, and submits transactions efficiently. Similar to Ethereum ERC-4337 bundlers, this service optimizes transaction processing for the Solana blockchain.

## 🚀 Features

### Core Functionality
- **Transaction Aggregation**: Collect and queue transactions from multiple users
- **Transaction Simulation**: Validate transactions before bundling to prevent failures
- **Conflict Resolution**: Detect account overlaps and group non-conflicting transactions
- **Bundling & Submission**: Create optimized transaction bundles and submit to Solana
- **Priority Fees**: Support for priority fees to incentivize faster inclusion
- **Relayer Mode**: Act as fee payer for user transactions

### API & Communication
- **REST API**: Submit transactions and check status
- **WebSocket API**: Real-time transaction status updates
- **Health Checks**: Built-in health monitoring endpoints

### Monitoring & Observability
- **Prometheus Metrics**: Comprehensive metrics collection
- **Grafana Dashboards**: Pre-built monitoring dashboards
- **Structured Logging**: Winston-based logging with multiple levels
- **Performance Tracking**: Transaction processing rates and latency metrics

### Security & Reliability
- **Rate Limiting**: Protect against abuse
- **Input Validation**: Comprehensive transaction validation
- **Error Handling**: Graceful error handling and retry logic
- **Graceful Shutdown**: Clean shutdown procedures

## 📋 Prerequisites

- Node.js 18+ 
- Docker & Docker Compose (for containerized deployment)
- Solana RPC endpoint access
- Bundler wallet with SOL for fees

## 🛠️ Installation

### Local Development

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd solana-bundler
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment**
   ```bash
   cp env.example .env
   # Edit .env with your configuration
   ```

4. **Build the project**
   ```bash
   npm run build
   ```

5. **Start the service**
   ```bash
   npm start
   ```

### Docker Deployment

1. **Configure environment**
   ```bash
   cp env.example .env
   # Edit .env with your configuration
   ```

2. **Start with Docker Compose**
   ```bash
   docker-compose up -d
   ```

3. **Start with monitoring stack**
   ```bash
   docker-compose --profile monitoring up -d
   ```

## ⚙️ Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `SOLANA_RPC_URL` | Solana RPC endpoint | `https://api.mainnet-beta.solana.com` |
| `SOLANA_WS_URL` | Solana WebSocket endpoint | `wss://api.mainnet-beta.solana.com` |
| `SOLANA_COMMITMENT` | Transaction commitment level | `confirmed` |
| `BUNDLER_PRIVATE_KEY` | Bundler wallet private key (base58 or JSON array) | **Required** |
| `BUNDLER_FEE_BPS` | Bundler fee in basis points | `50` |
| `MAX_TRANSACTIONS_PER_BUNDLE` | Maximum transactions per bundle | `10` |
| `BUNDLE_TIMEOUT_MS` | Bundle processing timeout | `5000` |
| `PORT` | API server port | `3000` |
| `HOST` | Server host | `0.0.0.0` |
| `REDIS_ENABLED` | Enable Redis for queue persistence | `false` |
| `LOG_LEVEL` | Logging level | `info` |
| `METRICS_ENABLED` | Enable Prometheus metrics | `true` |

### Bundler Wallet Setup

1. **Generate a new keypair** (for development)
   ```bash
   solana-keygen new --outfile bundler-keypair.json
   ```

2. **Fund the wallet** with SOL for transaction fees
   ```bash
   solana transfer <bundler-public-key> 1 --from <funding-wallet>
   ```

3. **Set the private key** in your `.env` file
   ```bash
   # Option 1: Base58 format
   BUNDLER_PRIVATE_KEY=your_base58_private_key_here
   
   # Option 2: JSON array format
   BUNDLER_PRIVATE_KEY=[1,2,3,...]
   ```

## 📡 API Reference

### REST Endpoints

#### Submit Transaction
```http
POST /api/submitTransaction
Content-Type: application/json

{
  "transaction": "base64_encoded_transaction",
  "priorityFee": 1000,
  "userAddress": "user_public_key",
  "metadata": {
    "source": "dapp_name"
  }
}
```

**Response:**
```json
{
  "id": "tx_1234567890_abc123",
  "status": "queued",
  "message": "Transaction queued successfully"
}
```

#### Get Transaction Status
```http
GET /api/status/{transactionId}
```

**Response:**
```json
{
  "id": "tx_1234567890_abc123",
  "status": "confirmed",
  "signature": "transaction_signature",
  "bundleId": "bundle_1234567890_def456",
  "submittedAt": "2024-01-01T00:00:00Z",
  "confirmedAt": "2024-01-01T00:00:05Z"
}
```

#### Get Statistics
```http
GET /api/stats
```

**Response:**
```json
{
  "queueSize": 5,
  "processingRate": 2.5,
  "successRate": 0.95,
  "averageLatency": 3.2,
  "uptime": 3600000
}
```

#### Health Check
```http
GET /health
```

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2024-01-01T00:00:00Z",
  "uptime": 3600
}
```

### WebSocket API

Connect to `ws://localhost:3001` for real-time updates.

#### Subscribe to Transaction
```json
{
  "type": "subscribe_transaction",
  "transactionId": "tx_1234567890_abc123"
}
```

#### Subscribe to Bundle
```json
{
  "type": "subscribe_bundle",
  "bundleId": "bundle_1234567890_def456"
}
```

#### Message Types
- `transaction_update`: Transaction status changes
- `bundle_update`: Bundle status changes
- `error`: Error notifications

## 📊 Monitoring

### Prometheus Metrics

Access metrics at `http://localhost:9090/metrics`

Key metrics:
- `solana_bundler_transactions_queued_total`
- `solana_bundler_transactions_processed_total`
- `solana_bundler_bundles_created_total`
- `solana_bundler_bundles_confirmed_total`
- `solana_bundler_queue_size`
- `solana_bundler_websocket_connections`

### Grafana Dashboard

Access Grafana at `http://localhost:3001` (admin/admin)

Pre-built dashboard includes:
- Transaction queue size
- Processing rates
- Bundle success rates
- WebSocket connections
- Confirmation times

## 🔧 Development

### Project Structure
```
src/
├── api/                 # REST API server
├── bundler/            # Core bundler service
├── conflict/           # Conflict resolution logic
├── monitoring/         # Metrics and monitoring
├── queue/              # Transaction queue management
├── simulator/          # Transaction simulation
├── types.ts            # TypeScript type definitions
├── utils/              # Utility functions
├── config.ts           # Configuration management
└── index.ts            # Application entry point
```

### Available Scripts

```bash
npm run build          # Build TypeScript
npm run start          # Start production server
npm run dev            # Start development server
npm run test           # Run tests
npm run lint           # Run ESLint
npm run docker:build   # Build Docker image
npm run docker:run     # Run with Docker Compose
```

### Adding New Features

1. **Transaction Types**: Extend `types.ts` with new transaction types
2. **API Endpoints**: Add new routes in `src/api/ApiServer.ts`
3. **Metrics**: Add new metrics in `src/monitoring/MetricsCollector.ts`
4. **Validation**: Extend validation logic in `src/simulator/TransactionSimulator.ts`

## 🚀 Deployment

### Production Deployment

1. **Use a production RPC endpoint**
   ```bash
   SOLANA_RPC_URL=https://your-production-rpc.com
   ```

2. **Set up proper logging**
   ```bash
   LOG_LEVEL=warn
   LOG_FILE=/var/log/solana-bundler/bundler.log
   ```

3. **Enable monitoring**
   ```bash
   METRICS_ENABLED=true
   ```

4. **Configure rate limiting**
   ```bash
   RATE_LIMIT_MAX_REQUESTS=1000
   ```

### Scaling Considerations

- **Horizontal Scaling**: Run multiple instances behind a load balancer
- **Redis**: Enable Redis for shared queue state across instances
- **Database**: Consider adding persistent storage for transaction history
- **Monitoring**: Set up alerting for key metrics

### Security Best Practices

1. **Private Key Management**: Use secure key management systems
2. **Network Security**: Use HTTPS/WSS in production
3. **Rate Limiting**: Configure appropriate rate limits
4. **Input Validation**: Validate all incoming transactions
5. **Monitoring**: Monitor for suspicious activity

## 🐛 Troubleshooting

### Common Issues

#### Transaction Simulation Failures
- Check RPC endpoint connectivity
- Verify transaction structure
- Ensure sufficient compute units

#### Bundle Submission Failures
- Verify bundler wallet has sufficient SOL
- Check network congestion
- Review transaction conflicts

#### WebSocket Connection Issues
- Check firewall settings
- Verify WebSocket endpoint accessibility
- Review client connection logic

### Logs

Logs are written to:
- Console (development)
- `logs/bundler.log` (production)
- `logs/bundler-error.log` (errors only)

### Performance Tuning

1. **Adjust bundle size**: Modify `MAX_TRANSACTIONS_PER_BUNDLE`
2. **Optimize timeouts**: Tune `BUNDLE_TIMEOUT_MS`
3. **Queue management**: Monitor queue size and processing rate
4. **RPC optimization**: Use dedicated RPC endpoints

## 📄 License

MIT License - see LICENSE file for details.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## 📞 Support

- Create an issue for bug reports
- Use discussions for questions
- Check documentation for common solutions

---

**Note**: This is a production-ready implementation. Make sure to thoroughly test in a development environment before deploying to mainnet.

