import { EventEmitter } from 'events';
import { Transaction, PublicKey } from '@solana/web3.js';
import { QueuedTransaction, ConflictGroup } from '../types';
import { logger } from '../utils/logger';

export class TransactionQueue extends EventEmitter {
  private queue: QueuedTransaction[] = [];
  private processingQueue: QueuedTransaction[] = [];
  private maxQueueSize: number;
  private isProcessing: boolean = false;

  constructor(maxQueueSize: number = 1000) {
    super();
    this.maxQueueSize = maxQueueSize;
  }

  /**
   * Add a transaction to the queue
   */
  public async enqueue(
    transaction: Transaction,
    priorityFee: number = 0,
    userAddress?: PublicKey,
    metadata?: Record<string, any>
  ): Promise<string> {
    if (this.queue.length >= this.maxQueueSize) {
      throw new Error('Queue is full');
    }

    const id = this.generateTransactionId();
    const queuedTx: QueuedTransaction = {
      id,
      transaction,
      priorityFee,
      submittedAt: new Date(),
      userAddress,
      metadata,
      retryCount: 0,
      maxRetries: 3,
    };

    // Insert transaction in priority order (highest priority first)
    this.insertByPriority(queuedTx);
    
    logger.info(`Transaction ${id} queued with priority fee ${priorityFee} lamports`);
    this.emit('transactionQueued', queuedTx);
    
    return id;
  }

  /**
   * Get the next batch of transactions for processing
   */
  public dequeueBatch(maxSize: number): QueuedTransaction[] {
    const batch: QueuedTransaction[] = [];
    const available = Math.min(maxSize, this.queue.length);
    
    for (let i = 0; i < available; i++) {
      const tx = this.queue.shift();
      if (tx) {
        batch.push(tx);
        this.processingQueue.push(tx);
      }
    }

    if (batch.length > 0) {
      logger.info(`Dequeued batch of ${batch.length} transactions`);
      this.emit('batchDequeued', batch);
    }

    return batch;
  }

  /**
   * Mark transactions as processed and remove from processing queue
   */
  public markProcessed(transactionIds: string[]): void {
    this.processingQueue = this.processingQueue.filter(
      tx => !transactionIds.includes(tx.id)
    );
    
    logger.info(`Marked ${transactionIds.length} transactions as processed`);
    this.emit('transactionsProcessed', transactionIds);
  }

  /**
   * Return transactions to the main queue (for retry)
   */
  public requeue(transactions: QueuedTransaction[]): void {
    for (const tx of transactions) {
      tx.retryCount++;
      if (tx.retryCount <= tx.maxRetries) {
        this.insertByPriority(tx);
        logger.info(`Requeued transaction ${tx.id} (attempt ${tx.retryCount})`);
      } else {
        logger.warn(`Transaction ${tx.id} exceeded max retries, dropping`);
        this.emit('transactionDropped', tx);
      }
    }
  }

  /**
   * Get queue statistics
   */
  public getStats() {
    return {
      queueSize: this.queue.length,
      processingSize: this.processingQueue.length,
      totalSize: this.queue.length + this.processingQueue.length,
      maxQueueSize: this.maxQueueSize,
    };
  }

  /**
   * Get all transactions in the queue (for debugging)
   */
  public getAllTransactions(): QueuedTransaction[] {
    return [...this.queue, ...this.processingQueue];
  }

  /**
   * Clear the queue
   */
  public clear(): void {
    const droppedCount = this.queue.length + this.processingQueue.length;
    this.queue = [];
    this.processingQueue = [];
    logger.info(`Cleared queue, dropped ${droppedCount} transactions`);
    this.emit('queueCleared', droppedCount);
  }

  /**
   * Find transactions by ID
   */
  public findTransaction(id: string): QueuedTransaction | undefined {
    return [...this.queue, ...this.processingQueue].find(tx => tx.id === id);
  }

  /**
   * Remove transaction by ID
   */
  public removeTransaction(id: string): boolean {
    const queueIndex = this.queue.findIndex(tx => tx.id === id);
    if (queueIndex !== -1) {
      this.queue.splice(queueIndex, 1);
      return true;
    }

    const processingIndex = this.processingQueue.findIndex(tx => tx.id === id);
    if (processingIndex !== -1) {
      this.processingQueue.splice(processingIndex, 1);
      return true;
    }

    return false;
  }

  /**
   * Group transactions by account conflicts
   */
  public groupByConflicts(transactions: QueuedTransaction[]): ConflictGroup[] {
    const groups: ConflictGroup[] = [];
    const processed = new Set<string>();

    for (const tx of transactions) {
      if (processed.has(tx.id)) continue;

      const group: ConflictGroup = {
        id: this.generateGroupId(),
        transactions: [tx],
        conflictingAccounts: this.getTransactionAccounts(tx),
      };

      processed.add(tx.id);

      // Find other transactions that don't conflict with this group
      for (const otherTx of transactions) {
        if (processed.has(otherTx.id)) continue;

        const otherAccounts = this.getTransactionAccounts(otherTx);
        const hasConflict = this.hasAccountConflict(group.conflictingAccounts, otherAccounts);

        if (!hasConflict) {
          group.transactions.push(otherTx);
          otherAccounts.forEach(account => group.conflictingAccounts.add(account));
          processed.add(otherTx.id);
        }
      }

      groups.push(group);
    }

    return groups;
  }

  /**
   * Insert transaction in priority order
   */
  private insertByPriority(transaction: QueuedTransaction): void {
    let insertIndex = this.queue.length;
    
    for (let i = 0; i < this.queue.length; i++) {
      if (transaction.priorityFee > this.queue[i].priorityFee) {
        insertIndex = i;
        break;
      }
    }

    this.queue.splice(insertIndex, 0, transaction);
  }

  /**
   * Get all accounts involved in a transaction
   */
  private getTransactionAccounts(transaction: QueuedTransaction): Set<string> {
    const accounts = new Set<string>();
    
    // Add fee payer
    if (transaction.transaction.feePayer) {
      accounts.add(transaction.transaction.feePayer.toBase58());
    }

    // Add all instruction accounts
    for (const instruction of transaction.transaction.instructions) {
      for (const account of instruction.keys) {
        accounts.add(account.pubkey.toBase58());
      }
      if (instruction.programId) {
        accounts.add(instruction.programId.toBase58());
      }
    }

    return accounts;
  }

  /**
   * Check if two sets of accounts have conflicts
   */
  private hasAccountConflict(accounts1: Set<string>, accounts2: Set<string>): boolean {
    for (const account of accounts1) {
      if (accounts2.has(account)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Generate unique transaction ID
   */
  private generateTransactionId(): string {
    return `tx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Generate unique group ID
   */
  private generateGroupId(): string {
    return `group_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

