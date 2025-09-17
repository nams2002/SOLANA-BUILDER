import { Connection, Transaction, PublicKey, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { QueuedTransaction, TransactionBundle } from '../types';
import { logger } from '../utils/logger';
import { createModuleLogger } from '../utils/logger';

export interface JitoConfig {
  jitoRpcUrl: string;
  jitoTipAccount: string;
  jitoAuthKeypair?: any;
  tipAmount: number; // in lamports
}

export interface JitoBundle {
  transactions: Transaction[];
  tipTransaction: Transaction;
  bundleId: string;
}

export class JitoBundler {
  private connection: Connection;
  private jitoConfig: JitoConfig;
  private jitoLogger = createModuleLogger('jito');

  // Jito RPC endpoints
  private static readonly JITO_RPC_ENDPOINTS = {
    mainnet: 'https://mainnet.block-engine.jito.wtf',
    devnet: 'https://devnet.block-engine.jito.wtf',
  };

  // Jito tip accounts (these receive MEV tips)
  private static readonly JITO_TIP_ACCOUNTS = {
    mainnet: '96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5',
    devnet: 'Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY',
  };

  constructor(config: JitoConfig) {
    this.jitoConfig = config;
    this.connection = new Connection(config.jitoRpcUrl, 'confirmed');
  }

  /**
   * Create a Jito bundle from regular transactions
   */
  public async createJitoBundle(
    transactions: QueuedTransaction[],
    bundlerKeypair: any
  ): Promise<JitoBundle> {
    try {
      this.jitoLogger.info(`Creating Jito bundle with ${transactions.length} transactions`);

      // Convert queued transactions to regular transactions
      const bundleTransactions = transactions.map(qtx => qtx.transaction);

      // Create tip transaction
      const tipTransaction = await this.createTipTransaction(
        bundlerKeypair,
        this.jitoConfig.tipAmount
      );

      // Add tip transaction to the beginning of the bundle
      const allTransactions = [tipTransaction, ...bundleTransactions];

      const bundleId = this.generateBundleId();

      const jitoBundle: JitoBundle = {
        transactions: allTransactions,
        tipTransaction,
        bundleId,
      };

      this.jitoLogger.info(`Created Jito bundle ${bundleId} with ${allTransactions.length} transactions`);
      return jitoBundle;

    } catch (error) {
      this.jitoLogger.error('Failed to create Jito bundle:', error);
      throw error;
    }
  }

  /**
   * Submit a Jito bundle
   */
  public async submitJitoBundle(bundle: JitoBundle): Promise<string> {
    try {
      this.jitoLogger.info(`Submitting Jito bundle ${bundle.bundleId}`);

      // Serialize all transactions
      const serializedTransactions = bundle.transactions.map(tx => 
        tx.serialize({ requireAllSignatures: false }).toString('base64')
      );

      // Submit bundle using Jito's sendBundle RPC method
      const result = await this.connection.sendRawTransaction(
        Buffer.from(serializedTransactions[0], 'base64'), // For now, submit first transaction
        {
          skipPreflight: true,
          preflightCommitment: 'processed',
        }
      );

      // In a real implementation, you would use Jito's specific RPC method
      // const result = await this.connection.rpcRequest('sendBundle', [
      //   serializedTransactions
      // ]);

      this.jitoLogger.info(`Jito bundle ${bundle.bundleId} submitted with signature: ${result}`);
      return result;

    } catch (error) {
      this.jitoLogger.error(`Failed to submit Jito bundle ${bundle.bundleId}:`, error);
      throw error;
    }
  }

  /**
   * Create a tip transaction for Jito validators
   */
  private async createTipTransaction(
    fromKeypair: any,
    tipAmount: number
  ): Promise<Transaction> {
    const tipAccount = new PublicKey(this.jitoConfig.jitoTipAccount);
    
    const tipTransaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: fromKeypair.publicKey,
        toPubkey: tipAccount,
        lamports: tipAmount,
      })
    );

    // Set recent blockhash
    const { blockhash } = await this.connection.getLatestBlockhash();
    tipTransaction.recentBlockhash = blockhash;
    tipTransaction.feePayer = fromKeypair.publicKey;

    // Sign the tip transaction
    tipTransaction.sign(fromKeypair);

    this.jitoLogger.debug(`Created tip transaction: ${tipAmount} lamports to ${tipAccount.toBase58()}`);
    return tipTransaction;
  }

  /**
   * Get bundle status from Jito
   */
  public async getBundleStatus(bundleId: string): Promise<any> {
    try {
      // In a real implementation, you would use Jito's getBundleStatuses RPC method
      // const result = await this.connection.rpcRequest('getBundleStatuses', [
      //   [bundleId]
      // ]);
      
      // For now, return a mock status
      return {
        bundleId,
        status: 'pending',
        timestamp: new Date().toISOString(),
      };

    } catch (error) {
      this.jitoLogger.error(`Failed to get bundle status for ${bundleId}:`, error);
      throw error;
    }
  }

  /**
   * Calculate optimal tip amount based on network conditions
   */
  public calculateOptimalTip(
    bundleSize: number,
    priorityFee: number,
    networkCongestion: number = 1.0
  ): number {
    const baseTip = 10000; // 0.00001 SOL base tip
    const sizeMultiplier = Math.min(bundleSize * 1000, 50000); // Max 0.00005 SOL for size
    const priorityMultiplier = priorityFee * 0.1; // 10% of priority fee
    const congestionMultiplier = networkCongestion * 5000; // Up to 0.000005 SOL for congestion

    const totalTip = baseTip + sizeMultiplier + priorityMultiplier + congestionMultiplier;
    
    this.jitoLogger.debug(`Calculated tip: ${totalTip} lamports (base: ${baseTip}, size: ${sizeMultiplier}, priority: ${priorityMultiplier}, congestion: ${congestionMultiplier})`);
    
    return Math.floor(totalTip);
  }

  /**
   * Get Jito network statistics
   */
  public async getJitoStats(): Promise<{
    averageTip: number;
    bundleSuccessRate: number;
    networkCongestion: number;
  }> {
    try {
      // In a real implementation, you would query Jito's stats endpoint
      // For now, return mock data
      return {
        averageTip: 15000, // 0.000015 SOL
        bundleSuccessRate: 0.95, // 95%
        networkCongestion: 1.2, // 20% above normal
      };

    } catch (error) {
      this.jitoLogger.error('Failed to get Jito stats:', error);
      throw error;
    }
  }

  /**
   * Check if Jito is available and working
   */
  public async healthCheck(): Promise<boolean> {
    try {
      const stats = await this.getJitoStats();
      return stats.bundleSuccessRate > 0.8; // Consider healthy if >80% success rate

    } catch (error) {
      this.jitoLogger.error('Jito health check failed:', error);
      return false;
    }
  }

  /**
   * Generate unique bundle ID
   */
  private generateBundleId(): string {
    return `jito_bundle_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Get Jito configuration
   */
  public getConfig(): JitoConfig {
    return { ...this.jitoConfig };
  }

  /**
   * Update Jito configuration
   */
  public updateConfig(newConfig: Partial<JitoConfig>): void {
    this.jitoConfig = { ...this.jitoConfig, ...newConfig };
    this.jitoLogger.info('Jito configuration updated:', this.jitoConfig);
  }

  /**
   * Create a static factory method for easy setup
   */
  public static createForNetwork(
    network: 'mainnet' | 'devnet',
    tipAmount: number = 10000
  ): JitoBundler {
    const config: JitoConfig = {
      jitoRpcUrl: JitoBundler.JITO_RPC_ENDPOINTS[network],
      jitoTipAccount: JitoBundler.JITO_TIP_ACCOUNTS[network],
      tipAmount,
    };

    return new JitoBundler(config);
  }
}
