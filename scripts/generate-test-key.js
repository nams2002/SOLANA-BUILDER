const { Keypair } = require('@solana/web3.js');
const fs = require('fs');
const path = require('path');

console.log('🔑 Generating test bundler keypair...\n');

// Generate a new keypair
const keypair = Keypair.generate();

// Get the public key
const publicKey = keypair.publicKey.toBase58();

// Get the private key in different formats
const privateKeyArray = Array.from(keypair.secretKey);
const privateKeyBase58 = require('bs58').encode(keypair.secretKey);

console.log('✅ Test keypair generated successfully!\n');

console.log('📋 Keypair Information:');
console.log('Public Key:', publicKey);
console.log('Private Key (Base58):', privateKeyBase58);
console.log('Private Key (Array):', JSON.stringify(privateKeyArray));
console.log('');

// Save keypair to file
const keypairFile = path.join(__dirname, '..', 'test-bundler-keypair.json');
const keypairData = {
  publicKey: publicKey,
  privateKey: privateKeyArray,
  privateKeyBase58: privateKeyBase58,
  generatedAt: new Date().toISOString()
};

fs.writeFileSync(keypairFile, JSON.stringify(keypairData, null, 2));
console.log('💾 Keypair saved to:', keypairFile);

// Create .env file with the test key
const envFile = path.join(__dirname, '..', '.env');
const envContent = `# Solana Configuration
SOLANA_RPC_URL=https://api.devnet.solana.com
SOLANA_WS_URL=wss://api.devnet.solana.com
SOLANA_COMMITMENT=confirmed

# Bundler Configuration
BUNDLER_PRIVATE_KEY=${privateKeyBase58}
BUNDLER_FEE_BPS=50
MAX_TRANSACTIONS_PER_BUNDLE=10
BUNDLE_TIMEOUT_MS=5000

# Redis Configuration (Optional)
REDIS_URL=redis://localhost:6379
REDIS_ENABLED=false

# Server Configuration
PORT=3000
HOST=0.0.0.0
CORS_ORIGIN=*

# Rate Limiting
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=100

# Logging
LOG_LEVEL=info
LOG_FILE=logs/bundler.log

# Monitoring
METRICS_ENABLED=true
METRICS_PORT=9090

# Security
JWT_SECRET=test-secret-change-in-production
API_KEY_REQUIRED=false
`;

fs.writeFileSync(envFile, envContent);
console.log('📝 .env file created with test configuration');

console.log('\n🎯 Next Steps:');
console.log('1. Fund your test wallet with SOL on devnet:');
console.log(`   solana airdrop 2 ${publicKey} --url devnet`);
console.log('');
console.log('2. Start the bundler service:');
console.log('   npm run dev');
console.log('');
console.log('⚠️  IMPORTANT: This is a TEST keypair. Never use it on mainnet!');
console.log('   Keep your private key secure and never commit it to version control.');
