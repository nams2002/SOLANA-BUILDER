# Solana Bundler Examples

This directory contains examples demonstrating how to use the Solana Bundler Service.

## Files

- `client.ts` - TypeScript client library for interacting with the bundler
- `test-bundler.ts` - Comprehensive test script demonstrating all features
- `README.md` - This documentation file

## Quick Start

### 1. Start the Bundler Service

```bash
# From the project root
./scripts/setup.sh
./scripts/start.sh
```

### 2. Run the Test Script

```bash
# In another terminal
cd examples
npm install
npx ts-node test-bundler.ts
```

## Client Usage

### Basic Transaction Submission

```typescript
import { BundlerClient } from './client';
import { Connection, Keypair, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';

const client = new BundlerClient();

// Create a transaction
const connection = new Connection('https://api.mainnet-beta.solana.com');
const fromKeypair = Keypair.generate();
const toKeypair = Keypair.generate();

const transaction = new Transaction().add(
  SystemProgram.transfer({
    fromPubkey: fromKeypair.publicKey,
    toPubkey: toKeypair.publicKey,
    lamports: LAMPORTS_PER_SOL * 0.001,
  })
);

// Set recent blockhash and sign
const { blockhash } = await connection.getLatestBlockhash();
transaction.recentBlockhash = blockhash;
transaction.feePayer = fromKeypair.publicKey;
transaction.sign(fromKeypair);

// Submit to bundler
const transactionId = await client.submitTransaction(
  transaction,
  1000, // priority fee in lamports
  fromKeypair.publicKey,
  { source: 'my_dapp' }
);

console.log('Transaction ID:', transactionId);
```

### Real-time Updates with WebSocket

```typescript
// Connect to WebSocket
await client.connectWebSocket();

// Subscribe to transaction updates
client.subscribeToTransaction(transactionId);

// The client will automatically receive updates when transaction status changes
```

### Check Transaction Status

```typescript
const status = await client.getTransactionStatus(transactionId);
console.log('Status:', status.status);
console.log('Signature:', status.signature);
console.log('Bundle ID:', status.bundleId);
```

### Get Bundler Statistics

```typescript
const stats = await client.getStats();
console.log('Queue size:', stats.queueSize);
console.log('Processing rate:', stats.processingRate);
console.log('Success rate:', stats.successRate);
```

## API Endpoints

### Submit Transaction

```bash
curl -X POST http://localhost:3000/api/submitTransaction \
  -H "Content-Type: application/json" \
  -d '{
    "transaction": "base64_encoded_transaction",
    "priorityFee": 1000,
    "userAddress": "user_public_key",
    "metadata": {
      "source": "my_dapp"
    }
  }'
```

### Get Transaction Status

```bash
curl http://localhost:3000/api/status/transaction_id
```

### Get Statistics

```bash
curl http://localhost:3000/api/stats
```

### Health Check

```bash
curl http://localhost:3000/health
```

## WebSocket API

Connect to `ws://localhost:3001` for real-time updates.

### Subscribe to Transaction

```json
{
  "type": "subscribe_transaction",
  "transactionId": "tx_1234567890_abc123"
}
```

### Subscribe to Bundle

```json
{
  "type": "subscribe_bundle",
  "bundleId": "bundle_1234567890_def456"
}
```

### Message Types

- `transaction_update` - Transaction status changes
- `bundle_update` - Bundle status changes
- `error` - Error notifications

## Monitoring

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

## Error Handling

The client includes comprehensive error handling:

```typescript
try {
  const transactionId = await client.submitTransaction(transaction);
  console.log('Success:', transactionId);
} catch (error) {
  if (error.message.includes('Invalid transaction')) {
    console.error('Transaction validation failed');
  } else if (error.message.includes('Queue is full')) {
    console.error('Bundler queue is full, try again later');
  } else {
    console.error('Unexpected error:', error);
  }
}
```

## Best Practices

1. **Set Appropriate Priority Fees**: Higher priority fees increase the chance of faster inclusion
2. **Handle Errors Gracefully**: Always wrap API calls in try-catch blocks
3. **Monitor Queue Status**: Check bundler stats before submitting high-value transactions
4. **Use WebSocket for Real-time Updates**: Subscribe to transaction updates for better UX
5. **Validate Transactions**: Ensure transactions are properly signed and have valid recent blockhashes

## Troubleshooting

### Common Issues

1. **"Queue is full"**: The bundler queue has reached its maximum capacity
   - Solution: Wait and retry, or increase queue size in configuration

2. **"Invalid transaction format"**: The transaction is not properly encoded
   - Solution: Ensure transaction is serialized and base64 encoded

3. **"Transaction simulation failed"**: The transaction would fail on-chain
   - Solution: Check transaction logic and account states

4. **WebSocket connection issues**: Cannot connect to WebSocket server
   - Solution: Check if WebSocket server is running on port 3001

### Debug Mode

Enable debug logging by setting `LOG_LEVEL=debug` in your `.env` file.

## Support

For issues and questions:
1. Check the main README.md for configuration help
2. Review the logs in the `logs/` directory
3. Check the health endpoint: `http://localhost:3000/health`
4. Monitor metrics: `http://localhost:9090/metrics`

