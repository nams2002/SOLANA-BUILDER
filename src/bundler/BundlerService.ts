import { EventEmitter } from 'events';
import { Connection, Transaction, TransactionInstruction, ComputeBudgetProgram, sendAndConfirmTransaction } from '@solana/web3.js';
import { TransactionQueue } from '../queue/TransactionQueue';
import { TransactionSimulator } from '../simulator/TransactionSimulator';
import { ConflictResolver } from '../conflict/ConflictResolver';
import { config } from '../config';
import { 
  QueuedTransaction, 
  TransactionBundle, 
  BundleStatus, 
  BundleMetrics,
  BundlerStats 
} from '../types';
import { logger } from '../utils/logger';

export class BundlerService extends EventEmitter {
  private queue: TransactionQueue;
  private simulator: TransactionSimulator;
  private conflictResolver: ConflictResolver;
  private connection: Connection;
  private bundlerKeypair: any;
  private isRunning: boolean = false;
  private processingInterval: NodeJS.Timeout | null = null;
  private bundles: Map<string, TransactionBundle> = new Map();
  private metrics: BundleMetrics = {
    totalBundles: 0,
    successfulBundles: 0,
    failedBundles: 0,
    averageBundleSize: 0,
    averageConfirmationTime: 0,
    totalTransactionsProcessed: 0,
    totalFeesCollected: 0,
  };
  private startTime: Date = new Date();

  constructor() {
    super();
    this.connection = config.solana.connection;
    this.bundlerKeypair = config.bundler.keypair;
    this.queue = new TransactionQueue(1000);
    this.simulator = new TransactionSimulator(this.connection);
    this.conflictResolver = new ConflictResolver();

    this.setupEventHandlers();
  }

  /**
   * Start the bundler service
   */
  public async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Bundler service is already running');
      return;
    }

    logger.info('Starting Solana Bundler Service');
    this.isRunning = true;

    // Start processing loop
    this.processingInterval = setInterval(
      () => this.processQueue(),
      config.bundler.bundleTimeoutMs
    );

    logger.info('Bundler service started successfully');
    this.emit('serviceStarted');
  }

  /**
   * Stop the bundler service
   */
  public async stop(): Promise<void> {
    if (!this.isRunning) {
      logger.warn('Bundler service is not running');
      return;
    }

    logger.info('Stopping Solana Bundler Service');
    this.isRunning = false;

    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
    }

    // Process remaining transactions in queue
    await this.processRemainingTransactions();

    logger.info('Bundler service stopped');
    this.emit('serviceStopped');
  }

  /**
   * Add a transaction to the queue
   */
  public async addTransaction(
    transaction: Transaction,
    priorityFee: number = 0,
    userAddress?: any,
    metadata?: Record<string, any>
  ): Promise<string> {
    try {
      // Validate transaction structure
      const queuedTx: QueuedTransaction = {
        id: '',
        transaction,
        priorityFee,
        submittedAt: new Date(),
        userAddress,
        metadata,
        retryCount: 0,
        maxRetries: 3,
      };

      const validation = this.simulator.validateTransactionStructure(queuedTx);
      if (!validation.valid) {
        throw new Error(`Invalid transaction: ${validation.error}`);
      }

      const id = await this.queue.enqueue(transaction, priorityFee, userAddress, metadata);
      logger.info(`Transaction ${id} added to queue`);
      
      return id;
    } catch (error) {
      logger.error('Failed to add transaction to queue:', error);
      throw error;
    }
  }

  /**
   * Get transaction status
   */
  public getTransactionStatus(transactionId: string): any {
    // Check if transaction is in a bundle
    for (const bundle of this.bundles.values()) {
      const tx = bundle.transactions.find(t => t.id === transactionId);
      if (tx) {
        return {
          id: transactionId,
          status: bundle.status,
          signature: bundle.signature,
          bundleId: bundle.id,
          submittedAt: bundle.submittedAt,
          error: bundle.error,
        };
      }
    }

    // Check if transaction is still in queue
    const queuedTx = this.queue.findTransaction(transactionId);
    if (queuedTx) {
      return {
        id: transactionId,
        status: 'queued',
        submittedAt: queuedTx.submittedAt,
      };
    }

    return null;
  }

  /**
   * Get bundler statistics
   */
  public getStats(): BundlerStats {
    const queueStats = this.queue.getStats();
    const uptime = Date.now() - this.startTime.getTime();

    return {
      queueSize: queueStats.queueSize,
      processingRate: this.calculateProcessingRate(),
      successRate: this.calculateSuccessRate(),
      averageLatency: this.calculateAverageLatency(),
      uptime,
    };
  }

  /**
   * Get bundle metrics
   */
  public getMetrics(): BundleMetrics {
    return { ...this.metrics };
  }

  /**
   * Main processing loop
   */
  private async processQueue(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    try {
      const batch = this.queue.dequeueBatch(config.bundler.maxTransactionsPerBundle);
      
      if (batch.length === 0) {
        return;
      }

      logger.info(`Processing batch of ${batch.length} transactions`);

      // Simulate transactions
      const simulationResults = await this.simulator.simulateBatch(batch);
      const validTransactions = this.simulator.filterValidTransactions(batch, simulationResults);

      if (validTransactions.length === 0) {
        logger.warn('No valid transactions in batch');
        this.queue.markProcessed(batch.map(tx => tx.id));
        return;
      }

      // Resolve conflicts and create groups
      const conflictGroups = this.conflictResolver.resolveConflicts(validTransactions);
      const optimizedGroups = this.conflictResolver.optimizeGroups(
        conflictGroups, 
        config.bundler.maxTransactionsPerBundle
      );

      // Process each group as a separate bundle
      for (const group of optimizedGroups) {
        await this.createAndSubmitBundle(group.transactions);
      }

      // Mark all transactions as processed
      this.queue.markProcessed(batch.map(tx => tx.id));

    } catch (error) {
      logger.error('Error in processing loop:', error);
    }
  }

  /**
   * Create and submit a bundle
   */
  private async createAndSubmitBundle(transactions: QueuedTransaction[]): Promise<void> {
    try {
      const bundle = await this.createBundle(transactions);
      this.bundles.set(bundle.id, bundle);

      logger.info(`Created bundle ${bundle.id} with ${transactions.length} transactions`);

      // Submit bundle
      await this.submitBundle(bundle);

    } catch (error) {
      logger.error('Failed to create/submit bundle:', error);
      
      // Requeue transactions for retry
      this.queue.requeue(transactions);
    }
  }

  /**
   * Create a bundle from transactions
   */
  private async createBundle(transactions: QueuedTransaction[]): Promise<TransactionBundle> {
    const bundleId = this.generateBundleId();
    const bundleTransaction = new Transaction();

    // Set fee payer to bundler
    bundleTransaction.feePayer = this.bundlerKeypair.publicKey;

    // Get recent blockhash
    const { blockhash } = await this.connection.getLatestBlockhash();
    bundleTransaction.recentBlockhash = blockhash;

    // Add compute budget instructions
    bundleTransaction.add(
      ComputeBudgetProgram.setComputeUnitLimit({
        units: 200000 * transactions.length, // Scale with number of transactions
      })
    );

    bundleTransaction.add(
      ComputeBudgetProgram.setComputeUnitPrice({
        microLamports: 1,
      })
    );

    // Add all transaction instructions
    for (const queuedTx of transactions) {
      for (const instruction of queuedTx.transaction.instructions) {
        bundleTransaction.add(instruction);
      }
    }

    const bundle: TransactionBundle = {
      id: bundleId,
      transactions,
      bundleTransaction,
      submittedAt: new Date(),
      status: BundleStatus.PENDING,
    };

    return bundle;
  }

  /**
   * Submit a bundle to the network
   */
  private async submitBundle(bundle: TransactionBundle): Promise<void> {
    try {
      logger.info(`Submitting bundle ${bundle.id}`);

      // Sign the bundle
      bundle.bundleTransaction.sign(this.bundlerKeypair);

      // Send the transaction
      const signature = await this.connection.sendRawTransaction(
        bundle.bundleTransaction.serialize(),
        {
          skipPreflight: false,
          preflightCommitment: 'confirmed',
        }
      );

      bundle.signature = signature;
      bundle.status = BundleStatus.SUBMITTED;

      logger.info(`Bundle ${bundle.id} submitted with signature ${signature}`);

      // Update metrics
      this.metrics.totalBundles++;
      this.metrics.totalTransactionsProcessed += bundle.transactions.length;

      this.emit('bundleSubmitted', bundle);

      // Monitor confirmation
      this.monitorBundleConfirmation(bundle);

    } catch (error) {
      logger.error(`Failed to submit bundle ${bundle.id}:`, error);
      
      bundle.status = BundleStatus.FAILED;
      bundle.error = error instanceof Error ? error.message : 'Unknown error';

      this.metrics.failedBundles++;
      this.emit('bundleFailed', bundle);
    }
  }

  /**
   * Monitor bundle confirmation
   */
  private async monitorBundleConfirmation(bundle: TransactionBundle): Promise<void> {
    if (!bundle.signature) {
      return;
    }

    try {
      const confirmation = await this.connection.confirmTransaction(
        bundle.signature,
        'confirmed'
      );

      if (confirmation.value.err) {
        bundle.status = BundleStatus.FAILED;
        bundle.error = `Transaction failed: ${JSON.stringify(confirmation.value.err)}`;
        this.metrics.failedBundles++;
        this.emit('bundleFailed', bundle);
      } else {
        bundle.status = BundleStatus.CONFIRMED;
        this.metrics.successfulBundles++;
        this.emit('bundleConfirmed', bundle);
      }

    } catch (error) {
      logger.error(`Error monitoring bundle ${bundle.id}:`, error);
      bundle.status = BundleStatus.FAILED;
      bundle.error = error instanceof Error ? error.message : 'Confirmation error';
      this.metrics.failedBundles++;
      this.emit('bundleFailed', bundle);
    }
  }

  /**
   * Process remaining transactions when stopping
   */
  private async processRemainingTransactions(): Promise<void> {
    const remaining = this.queue.getAllTransactions();
    
    if (remaining.length > 0) {
      logger.info(`Processing ${remaining.length} remaining transactions`);
      await this.processQueue();
    }
  }

  /**
   * Setup event handlers
   */
  private setupEventHandlers(): void {
    this.queue.on('transactionQueued', (tx) => {
      this.emit('transactionQueued', tx);
    });

    this.queue.on('transactionDropped', (tx) => {
      this.emit('transactionDropped', tx);
    });
  }

  /**
   * Calculate processing rate (transactions per second)
   */
  private calculateProcessingRate(): number {
    const uptimeSeconds = (Date.now() - this.startTime.getTime()) / 1000;
    return uptimeSeconds > 0 ? this.metrics.totalTransactionsProcessed / uptimeSeconds : 0;
  }

  /**
   * Calculate success rate
   */
  private calculateSuccessRate(): number {
    if (this.metrics.totalBundles === 0) {
      return 0;
    }
    return this.metrics.successfulBundles / this.metrics.totalBundles;
  }

  /**
   * Calculate average latency
   */
  private calculateAverageLatency(): number {
    // This would be implemented with proper latency tracking
    return 0;
  }

  /**
   * Generate unique bundle ID
   */
  private generateBundleId(): string {
    return `bundle_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

