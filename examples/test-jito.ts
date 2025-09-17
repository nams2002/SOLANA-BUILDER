import { Connection, Keypair, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { BundlerClient } from './client';

/**
 * Test script to demonstrate Jito bundle functionality
 */
async function testJitoBundler() {
  console.log('🚀 Testing Jito-Enhanced Solana Bundler...\n');

  const client = new BundlerClient();
  
  try {
    // Test 1: Health Check
    console.log('1. Testing health check...');
    const healthResponse = await fetch('http://localhost:3000/health');
    const health = await healthResponse.json() as any;
    console.log('✅ Health check:', health.status);
    console.log('');

    // Test 2: Get Jito stats
    console.log('2. Getting Jito statistics...');
    const stats = await client.getStats();
    console.log('✅ Bundler stats:', JSON.stringify(stats, null, 2));
    console.log('');

    // Test 3: Connect to WebSocket
    console.log('3. Connecting to WebSocket...');
    await client.connectWebSocket();
    console.log('✅ WebSocket connected');
    console.log('');

    // Test 4: Create multiple transactions for Jito bundling
    console.log('4. Creating transactions for Jito bundling...');
    const connection = new Connection('https://api.devnet.solana.com');
    const transactions: string[] = [];

    // Create 3 transactions that can be bundled together
    for (let i = 0; i < 3; i++) {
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

      // Submit with higher priority fees for Jito
      const priorityFee = (i + 1) * 2000; // 2000, 4000, 6000 lamports
      const transactionId = await client.submitTransaction(
        transaction,
        priorityFee,
        fromKeypair.publicKey,
        { 
          source: 'jito_test',
          testId: i + 1,
          priorityFee,
          jitoOptimized: true
        }
      );

      transactions.push(transactionId);
      console.log(`   ✅ Transaction ${i + 1} submitted: ${transactionId} (priority: ${priorityFee})`);

      // Subscribe to updates
      client.subscribeToTransaction(transactionId);
    }
    console.log('');

    // Test 5: Monitor Jito bundle processing
    console.log('5. Monitoring Jito bundle processing...');
    for (let i = 0; i < 15; i++) {
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
      
      console.log(`   Checking status (attempt ${i + 1})...`);
      
      // Check individual transaction status
      for (const txId of transactions) {
        try {
          const status = await client.getTransactionStatus(txId);
          console.log(`   📊 ${txId}: ${status.status}`);
        } catch (error) {
          console.log(`   📊 ${txId}: Processed and removed from queue`);
        }
      }

      // Check Jito stats
      try {
        const currentStats = await client.getStats();
        if (currentStats.jito) {
          console.log(`   🎯 Jito Stats: ${currentStats.jito.bundlesSubmitted} bundles, ${currentStats.jito.successRate * 100}% success rate`);
          console.log(`   💰 MEV Rewards: ${currentStats.jito.mevRewardsEarnedSOL} SOL, Net Profit: ${currentStats.jito.netProfitSOL} SOL`);
        }
      } catch (error) {
        // Ignore errors for stats
      }
      
      console.log('');
    }

    // Test 6: Final stats
    console.log('6. Final Jito statistics...');
    const finalStats = await client.getStats();
    console.log('✅ Final stats:', JSON.stringify(finalStats, null, 2));
    console.log('');

    console.log('🎉 Jito bundler test completed!');

  } catch (error) {
    console.error('❌ Test failed:', error);
  } finally {
    // Clean up
    client.disconnectWebSocket();
    console.log('🔌 WebSocket disconnected');
  }
}

// Test Jito configuration
async function testJitoConfiguration() {
  console.log('🔧 Testing Jito Configuration...\n');

  try {
    // Check if Jito is enabled
    const healthResponse = await fetch('http://localhost:3000/health');
    const health = await healthResponse.json() as any;
    
    console.log('📋 Configuration Status:');
    console.log(`   Jito Enabled: ${process.env.JITO_ENABLED || 'false'}`);
    console.log(`   Jito Network: ${process.env.JITO_NETWORK || 'devnet'}`);
    console.log(`   Jito Tip Amount: ${process.env.JITO_TIP_AMOUNT || '10000'} lamports`);
    console.log(`   Jito RPC URL: ${process.env.JITO_RPC_URL || 'Not set'}`);
    console.log('');

    // Test Jito endpoints
    console.log('🌐 Testing Jito Endpoints:');
    const jitoEndpoints = [
      'https://mainnet.block-engine.jito.wtf',
      'https://devnet.block-engine.jito.wtf'
    ];

    for (const endpoint of jitoEndpoints) {
      try {
        const response = await fetch(`${endpoint}/api/v1/health`);
        console.log(`   ✅ ${endpoint}: Available`);
      } catch (error) {
        console.log(`   ❌ ${endpoint}: Unavailable`);
      }
    }

  } catch (error) {
    console.error('❌ Configuration test failed:', error);
  }
}

// Main test function
async function main() {
  console.log('🧪 Jito-Enhanced Solana Bundler Test Suite\n');
  console.log('Make sure the bundler service is running with Jito enabled\n');
  
  // Wait a moment for user to read
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  await testJitoConfiguration();
  console.log('\n' + '='.repeat(50) + '\n');
  await testJitoBundler();
}

// Run tests if this file is executed directly
if (require.main === module) {
  main().catch(console.error);
}

export { testJitoBundler, testJitoConfiguration };

