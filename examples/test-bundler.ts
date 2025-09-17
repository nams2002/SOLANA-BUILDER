import { Connection, Keypair, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { BundlerClient } from './client';

/**
 * Test script to demonstrate the Solana Bundler functionality
 */
async function testBundler() {
  console.log('🚀 Starting Solana Bundler Test...\n');

  const client = new BundlerClient();
  
  try {
    // Test 1: Health Check
    console.log('1. Testing health check...');
    const healthResponse = await fetch('http://localhost:3000/health');
    const health = await healthResponse.json() as any;
    console.log('✅ Health check:', health.status);
    console.log('');

    // Test 2: Get initial stats
    console.log('2. Getting initial bundler stats...');
    const initialStats = await client.getStats();
    console.log('✅ Initial stats:', initialStats);
    console.log('');

    // Test 3: Connect to WebSocket
    console.log('3. Connecting to WebSocket...');
    await client.connectWebSocket();
    console.log('✅ WebSocket connected');
    console.log('');

    // Test 4: Create and submit multiple transactions
    console.log('4. Creating and submitting transactions...');
    const connection = new Connection('https://api.mainnet-beta.solana.com');
    const transactions: string[] = [];

    for (let i = 0; i < 3; i++) {
      // Create a simple transaction
      const fromKeypair = Keypair.generate();
      const toKeypair = Keypair.generate();

      const transaction = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: fromKeypair.publicKey,
          toPubkey: toKeypair.publicKey,
          lamports: LAMPORTS_PER_SOL * 0.001, // 0.001 SOL
        })
      );

      // Set recent blockhash
      const { blockhash } = await connection.getLatestBlockhash();
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = fromKeypair.publicKey;

      // Sign the transaction
      transaction.sign(fromKeypair);

      // Submit to bundler with different priority fees
      const priorityFee = (i + 1) * 1000; // 1000, 2000, 3000 lamports
      const transactionId = await client.submitTransaction(
        transaction,
        priorityFee,
        fromKeypair.publicKey,
        { 
          source: 'test_client',
          testId: i + 1,
          priorityFee 
        }
      );

      transactions.push(transactionId);
      console.log(`   ✅ Transaction ${i + 1} submitted: ${transactionId} (priority: ${priorityFee})`);

      // Subscribe to updates
      client.subscribeToTransaction(transactionId);
    }
    console.log('');

    // Test 5: Monitor transaction status
    console.log('5. Monitoring transaction status...');
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
      
      console.log(`   Checking status (attempt ${i + 1})...`);
      for (const txId of transactions) {
        const status = await client.getTransactionStatus(txId);
        console.log(`   📊 ${txId}: ${status.status}`);
      }
      console.log('');
    }

    // Test 6: Get final stats
    console.log('6. Getting final bundler stats...');
    const finalStats = await client.getStats();
    console.log('✅ Final stats:', finalStats);
    console.log('');

    console.log('🎉 Test completed successfully!');

  } catch (error) {
    console.error('❌ Test failed:', error);
  } finally {
    // Clean up
    client.disconnectWebSocket();
    console.log('🔌 WebSocket disconnected');
  }
}

// Test bundler metrics endpoint
async function testMetrics() {
  console.log('📊 Testing metrics endpoint...');
  
  try {
    const response = await fetch('http://localhost:9090/metrics');
    const metrics = await response.text();
    
    console.log('✅ Metrics retrieved successfully');
    console.log('📈 Sample metrics:');
    
    // Show first few lines of metrics
    const lines = metrics.split('\n').slice(0, 10);
    lines.forEach(line => {
      if (line.trim() && !line.startsWith('#')) {
        console.log(`   ${line}`);
      }
    });
    
  } catch (error) {
    console.error('❌ Failed to get metrics:', error);
  }
}

// Main test function
async function main() {
  console.log('🧪 Solana Bundler Test Suite\n');
  console.log('Make sure the bundler service is running on localhost:3000\n');
  
  // Wait a moment for user to read
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  await testBundler();
  console.log('\n' + '='.repeat(50) + '\n');
  await testMetrics();
}

// Run tests if this file is executed directly
if (require.main === module) {
  main().catch(console.error);
}

export { testBundler, testMetrics };
