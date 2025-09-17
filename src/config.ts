import dotenv from 'dotenv';
import { Connection, Keypair, Commitment } from '@solana/web3.js';
import bs58 from 'bs58';

// Load environment variables
dotenv.config();

export interface BundlerConfig {
  // Solana Configuration
  solana: {
    rpcUrl: string;
    wsUrl: string;
    commitment: Commitment;
    connection: Connection;
  };
  
  // Bundler Configuration
  bundler: {
    keypair: Keypair;
    feeBps: number;
    maxTransactionsPerBundle: number;
    bundleTimeoutMs: number;
  };
  
  // Redis Configuration
  redis: {
    url: string;
    enabled: boolean;
  };
  
  // Server Configuration
  server: {
    port: number;
    host: string;
    corsOrigin: string;
  };
  
  // Rate Limiting
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  
  // Logging
  logging: {
    level: string;
    file: string;
  };
  
  // Monitoring
  monitoring: {
    enabled: boolean;
    port: number;
  };
  
  // Security
  security: {
    jwtSecret: string;
    apiKeyRequired: boolean;
  };
}

function createConnection(): Connection {
  const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
  const commitment = (process.env.SOLANA_COMMITMENT as Commitment) || 'confirmed';
  
  return new Connection(rpcUrl, {
    commitment,
    wsEndpoint: process.env.SOLANA_WS_URL,
  });
}

function createBundlerKeypair(): Keypair {
  const privateKey = process.env.BUNDLER_PRIVATE_KEY;
  
  if (!privateKey) {
    throw new Error('BUNDLER_PRIVATE_KEY environment variable is required');
  }
  
  try {
    // Try to decode as base58 first
    const decoded = bs58.decode(privateKey);
    return Keypair.fromSecretKey(decoded);
  } catch (error) {
    try {
      // Try to decode as JSON array
      const keyArray = JSON.parse(privateKey);
      return Keypair.fromSecretKey(new Uint8Array(keyArray));
    } catch (jsonError) {
      throw new Error('Invalid BUNDLER_PRIVATE_KEY format. Use base58 or JSON array format.');
    }
  }
}

export const config: BundlerConfig = {
  solana: {
    rpcUrl: process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
    wsUrl: process.env.SOLANA_WS_URL || 'wss://api.mainnet-beta.solana.com',
    commitment: (process.env.SOLANA_COMMITMENT as Commitment) || 'confirmed',
    connection: createConnection(),
  },
  
  bundler: {
    keypair: createBundlerKeypair(),
    feeBps: parseInt(process.env.BUNDLER_FEE_BPS || '50', 10),
    maxTransactionsPerBundle: parseInt(process.env.MAX_TRANSACTIONS_PER_BUNDLE || '10', 10),
    bundleTimeoutMs: parseInt(process.env.BUNDLE_TIMEOUT_MS || '5000', 10),
  },
  
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    enabled: process.env.REDIS_ENABLED === 'true',
  },
  
  server: {
    port: parseInt(process.env.PORT || '3000', 10),
    host: process.env.HOST || '0.0.0.0',
    corsOrigin: process.env.CORS_ORIGIN || '*',
  },
  
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10),
  },
  
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    file: process.env.LOG_FILE || 'logs/bundler.log',
  },
  
  monitoring: {
    enabled: process.env.METRICS_ENABLED === 'true',
    port: parseInt(process.env.METRICS_PORT || '9090', 10),
  },
  
  security: {
    jwtSecret: process.env.JWT_SECRET || 'default-secret-change-in-production',
    apiKeyRequired: process.env.API_KEY_REQUIRED === 'true',
  },
};

// Validate configuration
export function validateConfig(): void {
  if (!config.bundler.keypair) {
    throw new Error('Bundler keypair is required');
  }
  
  if (config.bundler.feeBps < 0 || config.bundler.feeBps > 10000) {
    throw new Error('Bundler fee must be between 0 and 10000 basis points');
  }
  
  if (config.bundler.maxTransactionsPerBundle < 1 || config.bundler.maxTransactionsPerBundle > 50) {
    throw new Error('Max transactions per bundle must be between 1 and 50');
  }
  
  if (config.server.port < 1 || config.server.port > 65535) {
    throw new Error('Server port must be between 1 and 65535');
  }
}

export default config;

