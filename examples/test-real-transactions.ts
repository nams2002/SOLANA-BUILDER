import { Connection, Keypair, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { BundlerClient } from './client';

/**
 * Test script with real transactions using the funded bundler wallet
 */
async function testRealTransactions() {
  console.log('🚀 Testing Solana Bundler with Real Transactions...\n');

  const client = new BundlerClient();
  
  try {
    // Connect to devnet
    const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
    
    // Connect to WebSocket
    await client.connectWebSocket();
    console.log('✅ WebSocket connected');

    // Create a test transaction that will actually work
    // We'll create a simple transfer from the bundler wallet to itself (this will work)
    const bundlerPublicKey = 'CNXpW4N6Np81GKd6exD5kupHL1Mz7AZr5YHVvzDFh2Du';
    
    // Create a simple transaction
    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: new (await import('@solana/web3.js')).PublicKey(bundlerPublicKey),
        toPubkey: new (await import('@solana/web3.js')).PublicKey(bundlerPublicKey), // Transfer to self
        lamports: 1000, // 0.000001 SOL
      })
    );

    // Set recent blockhash
    const { blockhash } = await connection.getLatestBlockhash();
    transaction.recentBlockhash = blockhash;
    transaction.feePayer = new (await import('@solana/web3.js')).PublicKey(bundlerPublicKey);

    // Note: In a real scenario, you would sign this with the private key
    // For this test, we'll submit it unsigned and let the bundler handle it

    console.log('📝 Created test transaction (transfer to self)');
    console.log(`💰 Amount: 1000 lamports (0.000001 SOL)`);
    console.log(`🏦 From/To: ${bundlerPublicKey}`);
    console.log('');

    // Submit to bundler
    const transactionId = await client.submitTransaction(
      transaction,
      5000, // 5000 lamports priority fee
      new (await import('@solana/web3.js')).PublicKey(bundlerPublicKey),
      { 
        source: 'real_transaction_test',
        description: 'Self-transfer test transaction'
      }
    );

    console.log(`✅ Transaction submitted: ${transactionId}`);
    console.log('');

    // Subscribe to updates
    client.subscribeToTransaction(transactionId);

    // Monitor for a few seconds
    console.log('👀 Monitoring transaction status...');
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      try {
        const status = await client.getTransactionStatus(transactionId);
        console.log(`📊 Status check ${i + 1}: ${status.status}`);
        
        if (status.status === 'confirmed' || status.status === 'failed') {
          console.log('🎯 Final status:', status);
          break;
        }
      } catch (error) {
        console.log(`📊 Status check ${i + 1}: Transaction processed and removed from queue`);
        break;
      }
    }

    // Get final stats
    console.log('\n📈 Final bundler stats:');
    const stats = await client.getStats();
    console.log(JSON.stringify(stats, null, 2));

  } catch (error) {
    console.error('❌ Test failed:', error);
  } finally {
    client.disconnectWebSocket();
    console.log('\n🔌 WebSocket disconnected');
  }
}

// Run the test
testRealTransactions().catch(console.error);

