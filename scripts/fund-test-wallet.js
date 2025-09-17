const { Connection, PublicKey } = require('@solana/web3.js');

// Test wallet public key
const TEST_WALLET_PUBLIC_KEY = 'CNXpW4N6Np81GKd6exD5kupHL1Mz7AZr5YHVvzDFh2Du';

async function fundTestWallet() {
  console.log('💰 Funding test wallet with devnet SOL...\n');
  
  try {
    // Connect to devnet
    const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
    
    // Check current balance
    const publicKey = new PublicKey(TEST_WALLET_PUBLIC_KEY);
    const balance = await connection.getBalance(publicKey);
    const solBalance = balance / 1e9; // Convert lamports to SOL
    
    console.log(`📊 Current balance: ${solBalance} SOL`);
    
    if (solBalance < 1) {
      console.log('⚠️  Low balance detected. You need to fund this wallet.');
      console.log('\n🔧 Manual funding options:');
      console.log('1. Using Solana CLI:');
      console.log(`   solana airdrop 2 ${TEST_WALLET_PUBLIC_KEY} --url devnet`);
      console.log('\n2. Using Solana Faucet (web):');
      console.log(`   https://faucet.solana.com/`);
      console.log(`   Enter this address: ${TEST_WALLET_PUBLIC_KEY}`);
      console.log('\n3. Using Solana CLI with different amounts:');
      console.log(`   solana airdrop 5 ${TEST_WALLET_PUBLIC_KEY} --url devnet`);
    } else {
      console.log('✅ Wallet has sufficient balance for testing!');
    }
    
    console.log('\n📋 Wallet Information:');
    console.log(`Public Key: ${TEST_WALLET_PUBLIC_KEY}`);
    console.log(`Network: Devnet`);
    console.log(`Current Balance: ${solBalance} SOL`);
    
  } catch (error) {
    console.error('❌ Error checking wallet balance:', error.message);
    console.log('\n🔧 Manual funding options:');
    console.log('1. Using Solana CLI:');
    console.log(`   solana airdrop 2 ${TEST_WALLET_PUBLIC_KEY} --url devnet`);
    console.log('\n2. Using Solana Faucet (web):');
    console.log(`   https://faucet.solana.com/`);
    console.log(`   Enter this address: ${TEST_WALLET_PUBLIC_KEY}`);
  }
}

// Run the funding check
fundTestWallet().catch(console.error);

