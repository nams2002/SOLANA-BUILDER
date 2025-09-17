import { Connection, Transaction, TransactionInstruction, ComputeBudgetProgram } from '@solana/web3.js';
import { QueuedTransaction, SimulationResult } from '../types';
import { logger } from '../utils/logger';

export class TransactionSimulator {
  private connection: Connection;
  private maxComputeUnits: number;
  private simulationTimeout: number;

  constructor(
    connection: Connection,
    maxComputeUnits: number = 200000,
    simulationTimeout: number = 10000
  ) {
    this.connection = connection;
    this.maxComputeUnits = maxComputeUnits;
    this.simulationTimeout = simulationTimeout;
  }

  /**
   * Simulate a single transaction
   */
  public async simulateTransaction(transaction: QueuedTransaction): Promise<SimulationResult> {
    try {
      logger.debug(`Simulating transaction ${transaction.id}`);

      // Add compute budget instructions if not present
      const txWithBudget = this.addComputeBudgetInstructions(transaction.transaction);

      // Simulate the transaction
      const simulation = await this.connection.simulateTransaction(txWithBudget);

      if (simulation.value.err) {
        return {
          success: false,
          error: `Transaction simulation failed: ${JSON.stringify(simulation.value.err)}`,
          logs: simulation.value.logs || [],
          computeUnitsConsumed: simulation.value.unitsConsumed,
        };
      }

      // Check compute units consumed
      if (simulation.value.unitsConsumed && simulation.value.unitsConsumed > this.maxComputeUnits) {
        return {
          success: false,
          error: `Transaction exceeds maximum compute units: ${simulation.value.unitsConsumed} > ${this.maxComputeUnits}`,
          logs: simulation.value.logs || [],
          computeUnitsConsumed: simulation.value.unitsConsumed,
        };
      }

      return {
        success: true,
        logs: simulation.value.logs || [],
        computeUnitsConsumed: simulation.value.unitsConsumed,
        accounts: simulation.value.accounts,
      };

    } catch (error) {
      logger.error(`Simulation error for transaction ${transaction.id}:`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown simulation error',
      };
    }
  }

  /**
   * Simulate a batch of transactions
   */
  public async simulateBatch(transactions: QueuedTransaction[]): Promise<Map<string, SimulationResult>> {
    const results = new Map<string, SimulationResult>();
    
    logger.info(`Simulating batch of ${transactions.length} transactions`);

    // Simulate transactions in parallel with timeout
    const simulationPromises = transactions.map(async (tx) => {
      try {
        const result = await Promise.race([
          this.simulateTransaction(tx),
          this.createTimeoutPromise(this.simulationTimeout)
        ]);
        return { id: tx.id, result };
      } catch (error) {
        logger.error(`Batch simulation error for transaction ${tx.id}:`, error);
        return {
          id: tx.id,
          result: {
            success: false,
            error: error instanceof Error ? error.message : 'Simulation timeout or error',
          }
        };
      }
    });

    const simulationResults = await Promise.all(simulationPromises);
    
    for (const { id, result } of simulationResults) {
      results.set(id, result);
    }

    const successCount = Array.from(results.values()).filter(r => r.success).length;
    logger.info(`Batch simulation completed: ${successCount}/${transactions.length} successful`);

    return results;
  }

  /**
   * Filter valid transactions from a batch
   */
  public filterValidTransactions(
    transactions: QueuedTransaction[],
    simulationResults: Map<string, SimulationResult>
  ): QueuedTransaction[] {
    const validTransactions: QueuedTransaction[] = [];

    for (const tx of transactions) {
      const result = simulationResults.get(tx.id);
      if (result && result.success) {
        validTransactions.push(tx);
      } else {
        logger.warn(`Dropping invalid transaction ${tx.id}: ${result?.error || 'No simulation result'}`);
      }
    }

    return validTransactions;
  }

  /**
   * Add compute budget instructions to transaction if not present
   */
  private addComputeBudgetInstructions(transaction: Transaction): Transaction {
    const hasComputeBudget = transaction.instructions.some(
      ix => ix.programId.equals(ComputeBudgetProgram.programId)
    );

    if (!hasComputeBudget) {
      // Add compute budget instructions
      const computeBudgetIx = ComputeBudgetProgram.setComputeUnitLimit({
        units: this.maxComputeUnits,
      });

      const computePriceIx = ComputeBudgetProgram.setComputeUnitPrice({
        microLamports: 1, // 1 micro-lamport per compute unit
      });

      // Insert at the beginning
      transaction.instructions.unshift(computeBudgetIx, computePriceIx);
    }

    return transaction;
  }

  /**
   * Create a timeout promise
   */
  private createTimeoutPromise(timeoutMs: number): Promise<SimulationResult> {
    return new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Simulation timeout after ${timeoutMs}ms`));
      }, timeoutMs);
    });
  }

  /**
   * Validate transaction structure
   */
  public validateTransactionStructure(transaction: QueuedTransaction): { valid: boolean; error?: string } {
    try {
      const tx = transaction.transaction;

      // Check if transaction has instructions
      if (!tx.instructions || tx.instructions.length === 0) {
        return { valid: false, error: 'Transaction has no instructions' };
      }

      // Check if fee payer is set
      if (!tx.feePayer) {
        return { valid: false, error: 'Transaction has no fee payer' };
      }

      // Check if recent blockhash is set
      if (!tx.recentBlockhash) {
        return { valid: false, error: 'Transaction has no recent blockhash' };
      }

      // Validate each instruction
      for (let i = 0; i < tx.instructions.length; i++) {
        const instruction = tx.instructions[i];
        
        if (!instruction.programId) {
          return { valid: false, error: `Instruction ${i} has no program ID` };
        }

        if (!instruction.keys) {
          return { valid: false, error: `Instruction ${i} has no keys` };
        }

        // Validate account keys
        for (let j = 0; j < instruction.keys.length; j++) {
          const account = instruction.keys[j];
          if (!account.pubkey) {
            return { valid: false, error: `Instruction ${i}, account ${j} has no public key` };
          }
        }
      }

      return { valid: true };

    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'Unknown validation error'
      };
    }
  }

  /**
   * Get simulation statistics
   */
  public getStats(): { totalSimulations: number; successRate: number } {
    // This would be implemented with proper metrics tracking
    return {
      totalSimulations: 0,
      successRate: 0,
    };
  }
}
