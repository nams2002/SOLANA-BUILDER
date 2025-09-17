import { PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { QueuedTransaction } from '../types';
import { logger } from '../utils/logger';
import { createModuleLogger } from '../utils/logger';

export interface FeeStructure {
  clientFeeBps: number; // Client fee in basis points (50 = 0.5%)
  minimumFeeLamports: number; // Minimum fee in lamports
  priorityFeeMultiplier: number; // Multiplier for priority fees
}

export interface FeeCalculation {
  clientFee: number;
  bundlerFee: number;
  totalFee: number;
  priorityFee: number;
  finalAmount: number;
}

export class FeeCollector {
  private feeStructure: FeeStructure;
  private totalFeesCollected: number = 0;
  private totalTransactionsProcessed: number = 0;
  private feeLogger = createModuleLogger('fees');

  constructor(feeStructure: FeeStructure) {
    this.feeStructure = feeStructure;
  }

  /**
   * Calculate fees for a transaction
   */
  public calculateFees(
    transaction: QueuedTransaction,
    baseAmount: number = 0
  ): FeeCalculation {
    const { clientFeeBps, minimumFeeLamports, priorityFeeMultiplier } = this.feeStructure;

    // Calculate client fee (percentage of transaction value or minimum)
    const clientFee = Math.max(
      (baseAmount * clientFeeBps) / 10000,
      minimumFeeLamports
    );

    // Calculate bundler fee (covers network fees)
    const bundlerFee = this.calculateBundlerFee(transaction);

    // Calculate priority fee
    const priorityFee = Math.floor(transaction.priorityFee * priorityFeeMultiplier);

    const totalFee = clientFee + bundlerFee + priorityFee;
    const finalAmount = baseAmount - clientFee;

    const calculation: FeeCalculation = {
      clientFee,
      bundlerFee,
      totalFee,
      priorityFee,
      finalAmount,
    };

    this.feeLogger.debug('Fee calculation:', {
      transactionId: transaction.id,
      baseAmount,
      calculation,
    });

    return calculation;
  }

  /**
   * Calculate bundler fee based on transaction complexity
   */
  private calculateBundlerFee(transaction: QueuedTransaction): number {
    const baseFee = 5000; // 0.000005 SOL base fee
    const instructionFee = transaction.transaction.instructions.length * 1000; // 1000 lamports per instruction
    const accountFee = this.getAccountCount(transaction) * 500; // 500 lamports per account

    return baseFee + instructionFee + accountFee;
  }

  /**
   * Get total number of accounts in transaction
   */
  private getAccountCount(transaction: QueuedTransaction): number {
    let accountCount = 0;

    // Count fee payer
    if (transaction.transaction.feePayer) {
      accountCount++;
    }

    // Count instruction accounts
    for (const instruction of transaction.transaction.instructions) {
      accountCount += instruction.keys.length;
      accountCount++; // Program ID
    }

    return accountCount;
  }

  /**
   * Record fee collection
   */
  public recordFeeCollection(amount: number, transactionId: string): void {
    this.totalFeesCollected += amount;
    this.totalTransactionsProcessed++;

    this.feeLogger.info('Fee collected:', {
      amount,
      transactionId,
      totalFeesCollected: this.totalFeesCollected,
      totalTransactions: this.totalTransactionsProcessed,
    });
  }

  /**
   * Get fee statistics
   */
  public getFeeStats(): {
    totalFeesCollected: number;
    totalFeesCollectedSOL: number;
    totalTransactionsProcessed: number;
    averageFeePerTransaction: number;
    averageFeePerTransactionSOL: number;
  } {
    const averageFeePerTransaction = this.totalTransactionsProcessed > 0 
      ? this.totalFeesCollected / this.totalTransactionsProcessed 
      : 0;

    return {
      totalFeesCollected: this.totalFeesCollected,
      totalFeesCollectedSOL: this.totalFeesCollected / LAMPORTS_PER_SOL,
      totalTransactionsProcessed: this.totalTransactionsProcessed,
      averageFeePerTransaction,
      averageFeePerTransactionSOL: averageFeePerTransaction / LAMPORTS_PER_SOL,
    };
  }

  /**
   * Validate if client has sufficient balance for fees
   */
  public validateSufficientBalance(
    clientBalance: number,
    feeCalculation: FeeCalculation
  ): { valid: boolean; required: number; shortfall?: number } {
    const required = feeCalculation.totalFee;
    
    if (clientBalance >= required) {
      return { valid: true, required };
    } else {
      return {
        valid: false,
        required,
        shortfall: required - clientBalance,
      };
    }
  }

  /**
   * Get fee structure
   */
  public getFeeStructure(): FeeStructure {
    return { ...this.feeStructure };
  }

  /**
   * Update fee structure
   */
  public updateFeeStructure(newStructure: Partial<FeeStructure>): void {
    this.feeStructure = { ...this.feeStructure, ...newStructure };
    this.feeLogger.info('Fee structure updated:', this.feeStructure);
  }

  /**
   * Calculate estimated fees for a transaction without processing it
   */
  public estimateFees(
    instructionCount: number,
    accountCount: number,
    priorityFee: number = 0,
    transactionValue: number = 0
  ): FeeCalculation {
    const { clientFeeBps, minimumFeeLamports, priorityFeeMultiplier } = this.feeStructure;

    const clientFee = Math.max(
      (transactionValue * clientFeeBps) / 10000,
      minimumFeeLamports
    );

    const bundlerFee = 5000 + (instructionCount * 1000) + (accountCount * 500);
    const priorityFeeAmount = Math.floor(priorityFee * priorityFeeMultiplier);
    const totalFee = clientFee + bundlerFee + priorityFeeAmount;
    const finalAmount = transactionValue - clientFee;

    return {
      clientFee,
      bundlerFee,
      totalFee,
      priorityFee: priorityFeeAmount,
      finalAmount,
    };
  }
}
