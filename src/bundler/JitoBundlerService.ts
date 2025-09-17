import { EventEmitter } from 'events';
import { Connection, Keypair } from '@solana/web3.js';
import { BundlerService } from './BundlerService';
import { JitoBundler, JitoConfig } from '../jito/JitoBundler';
import { QueuedTransaction, TransactionBundle, BundleStatus } from '../types';
import { logger } from '../utils/logger';
import { createModuleLogger } from '../utils/logger';

export class JitoBundlerService extends EventEmitter {
  private bundlerService: BundlerService;
  private jitoBundler: JitoBundler;
  private jitoLogger = createModuleLogger('jito-bundler');
  private isJitoEnabled: boolean = true;
  private jitoStats: {
    bundlesSubmitted: number;
    bundlesSuccessful: number;
    totalTipsPaid: number;
    mevRewardsEarned: number;
  } = {
    bundlesSubmitted: 0,
    bundlesSuccessful: 0,
    totalTipsPaid: 0,
    mevRewardsEarned: 0,
  };

  constructor(bundlerService: BundlerService, jitoConfig: JitoConfig) {
    super();
    this.bundlerService = bundlerService;
    this.jitoBundler = new JitoBundler(jitoConfig);
    
    this.setupEventHandlers();
  }

  /**
   * Start the Jito-enhanced bundler service
   */
  public async start(): Promise<void> {
    this.jitoLogger.info('Starting Jito-enhanced bundler service');

    // Check Jito health
    const isHealthy = await this.jitoBundler.healthCheck();
    if (!isHealthy) {
      this.jitoLogger.warn('Jito is not healthy, falling back to regular bundling');
      this.isJitoEnabled = false;
    }

    // Start the base bundler service
    await this.bundlerService.start();

    this.jitoLogger.info('Jito-enhanced bundler service started');
    this.emit('serviceStarted');
  }

  /**
   * Stop the service
   */
  public async stop(): Promise<void> {
    this.jitoLogger.info('Stopping Jito-enhanced bundler service');
    await this.bundlerService.stop();
    this.emit('serviceStopped');
  }

  /**
   * Add transaction with Jito optimization
   */
  public async addTransaction(
    transaction: any,
    priorityFee: number = 0,
    userAddress?: any,
    metadata?: Record<string, any>
  ): Promise<string> {
    // Add Jito-specific metadata
    const jitoMetadata = {
      ...metadata,
      jitoEnabled: this.isJitoEnabled,
      priorityFee,
      timestamp: new Date().toISOString(),
    };

    return this.bundlerService.addTransaction(
      transaction,
      priorityFee,
      userAddress,
      jitoMetadata
    );
  }

  /**
   * Process transactions with Jito bundling
   */
  public async processWithJito(transactions: QueuedTransaction[]): Promise<void> {
    if (!this.isJitoEnabled || transactions.length === 0) {
      this.jitoLogger.debug('Jito disabled or no transactions, using regular bundling');
      return;
    }

    try {
      this.jitoLogger.info(`Processing ${transactions.length} transactions with Jito`);

      // Calculate optimal tip based on bundle characteristics
      const totalPriorityFee = transactions.reduce((sum, tx) => sum + tx.priorityFee, 0);
      const averagePriorityFee = totalPriorityFee / transactions.length;
      const networkCongestion = await this.getNetworkCongestion();
      
      const optimalTip = this.jitoBundler.calculateOptimalTip(
        transactions.length,
        averagePriorityFee,
        networkCongestion
      );

      // Create Jito bundle
      const jitoBundle = await this.jitoBundler.createJitoBundle(
        transactions,
        this.bundlerService['bundlerKeypair'] // Access private property
      );

      // Update tip amount
      this.jitoBundler.updateConfig({ tipAmount: optimalTip });

      // Submit bundle
      const signature = await this.jitoBundler.submitJitoBundle(jitoBundle);

      // Update statistics
      this.jitoStats.bundlesSubmitted++;
      this.jitoStats.totalTipsPaid += optimalTip;

      this.jitoLogger.info(`Jito bundle submitted: ${signature}, tip: ${optimalTip} lamports`);

      // Create bundle record
      const bundle: TransactionBundle = {
        id: jitoBundle.bundleId,
        transactions,
        bundleTransaction: jitoBundle.transactions[0], // Use first transaction as representative
        signature,
        submittedAt: new Date(),
        status: BundleStatus.SUBMITTED,
      };

      this.emit('jitoBundleSubmitted', bundle);

      // Monitor bundle status
      this.monitorJitoBundle(bundle);

    } catch (error) {
      this.jitoLogger.error('Failed to process with Jito:', error);
      
      // Fall back to regular bundling
      this.jitoLogger.info('Falling back to regular bundling');
      this.isJitoEnabled = false;
      
      // Process with regular bundler
      for (const tx of transactions) {
        await this.bundlerService.addTransaction(
          tx.transaction,
          tx.priorityFee,
          tx.userAddress,
          tx.metadata
        );
      }
    }
  }

  /**
   * Monitor Jito bundle status
   */
  private async monitorJitoBundle(bundle: TransactionBundle): Promise<void> {
    try {
      const status = await this.jitoBundler.getBundleStatus(bundle.id);
      
      if (status.status === 'confirmed') {
        bundle.status = BundleStatus.CONFIRMED;
        this.jitoStats.bundlesSuccessful++;
        
        // Calculate MEV rewards (simplified)
        const mevReward = this.calculateMEVReward(bundle);
        this.jitoStats.mevRewardsEarned += mevReward;
        
        this.jitoLogger.info(`Jito bundle confirmed: ${bundle.id}, MEV reward: ${mevReward} lamports`);
        this.emit('jitoBundleConfirmed', bundle);
        
      } else if (status.status === 'failed') {
        bundle.status = BundleStatus.FAILED;
        bundle.error = 'Jito bundle failed';
        
        this.jitoLogger.warn(`Jito bundle failed: ${bundle.id}`);
        this.emit('jitoBundleFailed', bundle);
      }

    } catch (error) {
      this.jitoLogger.error(`Error monitoring Jito bundle ${bundle.id}:`, error);
      bundle.status = BundleStatus.FAILED;
      bundle.error = error instanceof Error ? error.message : 'Unknown error';
      this.emit('jitoBundleFailed', bundle);
    }
  }

  /**
   * Calculate MEV reward (simplified calculation)
   */
  private calculateMEVReward(bundle: TransactionBundle): number {
    // Simplified MEV reward calculation
    // In reality, this would be more complex and based on actual MEV captured
    const baseReward = 1000; // 0.000001 SOL base reward
    const sizeMultiplier = bundle.transactions.length * 500; // 500 lamports per transaction
    const priorityMultiplier = bundle.transactions.reduce((sum, tx) => sum + tx.priorityFee, 0) * 0.05; // 5% of priority fees
    
    return Math.floor(baseReward + sizeMultiplier + priorityMultiplier);
  }

  /**
   * Get network congestion level
   */
  private async getNetworkCongestion(): Promise<number> {
    try {
      const stats = await this.jitoBundler.getJitoStats();
      return stats.networkCongestion;
    } catch (error) {
      this.jitoLogger.warn('Failed to get network congestion, using default value');
      return 1.0; // Default congestion level
    }
  }

  /**
   * Get Jito statistics
   */
  public getJitoStats(): {
    isEnabled: boolean;
    bundlesSubmitted: number;
    bundlesSuccessful: number;
    successRate: number;
    totalTipsPaid: number;
    totalTipsPaidSOL: number;
    mevRewardsEarned: number;
    mevRewardsEarnedSOL: number;
    netProfit: number;
    netProfitSOL: number;
  } {
    const successRate = this.jitoStats.bundlesSubmitted > 0 
      ? this.jitoStats.bundlesSuccessful / this.jitoStats.bundlesSubmitted 
      : 0;

    const netProfit = this.jitoStats.mevRewardsEarned - this.jitoStats.totalTipsPaid;

    return {
      isEnabled: this.isJitoEnabled,
      bundlesSubmitted: this.jitoStats.bundlesSubmitted,
      bundlesSuccessful: this.jitoStats.bundlesSuccessful,
      successRate,
      totalTipsPaid: this.jitoStats.totalTipsPaid,
      totalTipsPaidSOL: this.jitoStats.totalTipsPaid / 1e9,
      mevRewardsEarned: this.jitoStats.mevRewardsEarned,
      mevRewardsEarnedSOL: this.jitoStats.mevRewardsEarned / 1e9,
      netProfit,
      netProfitSOL: netProfit / 1e9,
    };
  }

  /**
   * Enable/disable Jito
   */
  public setJitoEnabled(enabled: boolean): void {
    this.isJitoEnabled = enabled;
    this.jitoLogger.info(`Jito ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Get transaction status (delegate to base service)
   */
  public getTransactionStatus(transactionId: string): any {
    return this.bundlerService.getTransactionStatus(transactionId);
  }

  /**
   * Get bundler stats (combine base and Jito stats)
   */
  public getStats(): any {
    const baseStats = this.bundlerService.getStats();
    const jitoStats = this.getJitoStats();

    return {
      ...baseStats,
      jito: jitoStats,
    };
  }

  /**
   * Setup event handlers
   */
  private setupEventHandlers(): void {
    // Forward events from base bundler service
    this.bundlerService.on('transactionQueued', (tx) => {
      this.emit('transactionQueued', tx);
    });

    this.bundlerService.on('bundleSubmitted', (bundle) => {
      this.emit('bundleSubmitted', bundle);
    });

    this.bundlerService.on('bundleConfirmed', (bundle) => {
      this.emit('bundleConfirmed', bundle);
    });

    this.bundlerService.on('bundleFailed', (bundle) => {
      this.emit('bundleFailed', bundle);
    });
  }
}

