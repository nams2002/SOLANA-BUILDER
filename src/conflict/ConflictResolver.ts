import { Transaction, TransactionInstruction, PublicKey } from '@solana/web3.js';
import { QueuedTransaction, ConflictGroup } from '../types';
import { logger } from '../utils/logger';

export class ConflictResolver {
  private readonly readOnlyAccounts: Set<string>;

  constructor() {
    // Common read-only accounts that don't cause conflicts
    this.readOnlyAccounts = new Set([
      '11111111111111111111111111111111', // System Program
      'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', // Token Program
      'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', // Associated Token Program
      'SysvarRent111111111111111111111111111111111', // Rent Sysvar
      'SysvarC1ock11111111111111111111111111111111', // Clock Sysvar
      'SysvarEpochSchedu1e111111111111111111111111', // Epoch Schedule Sysvar
      'SysvarFees111111111111111111111111111111111', // Fees Sysvar
      'SysvarRecentB1ockHashes11111111111111111111', // Recent Blockhashes Sysvar
      'SysvarS1otHashes111111111111111111111111111', // Slot Hashes Sysvar
      'SysvarS1otHistory11111111111111111111111111', // Slot History Sysvar
      'SysvarStakeHistory1111111111111111111111111', // Stake History Sysvar
    ]);
  }

  /**
   * Resolve conflicts and group non-conflicting transactions
   */
  public resolveConflicts(transactions: QueuedTransaction[]): ConflictGroup[] {
    if (transactions.length === 0) {
      return [];
    }

    logger.info(`Resolving conflicts for ${transactions.length} transactions`);

    const groups: ConflictGroup[] = [];
    const processed = new Set<string>();

    for (const transaction of transactions) {
      if (processed.has(transaction.id)) {
        continue;
      }

      const group = this.createConflictGroup(transaction);
      processed.add(transaction.id);

      // Find other transactions that don't conflict with this group
      for (const otherTx of transactions) {
        if (processed.has(otherTx.id)) {
          continue;
        }

        if (this.canAddToGroup(group, otherTx)) {
          this.addTransactionToGroup(group, otherTx);
          processed.add(otherTx.id);
        }
      }

      groups.push(group);
    }

    logger.info(`Created ${groups.length} conflict groups`);
    return groups;
  }

  /**
   * Check if two transactions conflict
   */
  public hasConflict(tx1: QueuedTransaction, tx2: QueuedTransaction): boolean {
    const accounts1 = this.getWritableAccounts(tx1.transaction);
    const accounts2 = this.getWritableAccounts(tx2.transaction);

    // Check for account overlaps
    for (const account of accounts1) {
      if (accounts2.has(account)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get all writable accounts from a transaction
   */
  private getWritableAccounts(transaction: Transaction): Set<string> {
    const accounts = new Set<string>();

    // Add fee payer (always writable)
    if (transaction.feePayer) {
      accounts.add(transaction.feePayer.toBase58());
    }

    // Add writable accounts from instructions
    for (const instruction of transaction.instructions) {
      for (const account of instruction.keys) {
        if (account.isWritable && !this.readOnlyAccounts.has(account.pubkey.toBase58())) {
          accounts.add(account.pubkey.toBase58());
        }
      }
    }

    return accounts;
  }

  /**
   * Create a new conflict group with a single transaction
   */
  private createConflictGroup(transaction: QueuedTransaction): ConflictGroup {
    const writableAccounts = this.getWritableAccounts(transaction.transaction);
    
    return {
      id: this.generateGroupId(),
      transactions: [transaction],
      conflictingAccounts: writableAccounts,
    };
  }

  /**
   * Check if a transaction can be added to a group without conflicts
   */
  private canAddToGroup(group: ConflictGroup, transaction: QueuedTransaction): boolean {
    const transactionAccounts = this.getWritableAccounts(transaction.transaction);

    // Check for conflicts with existing accounts in the group
    for (const account of transactionAccounts) {
      if (group.conflictingAccounts.has(account)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Add a transaction to a conflict group
   */
  private addTransactionToGroup(group: ConflictGroup, transaction: QueuedTransaction): void {
    group.transactions.push(transaction);
    
    // Add the transaction's accounts to the group's conflicting accounts
    const transactionAccounts = this.getWritableAccounts(transaction.transaction);
    for (const account of transactionAccounts) {
      group.conflictingAccounts.add(account);
    }
  }

  /**
   * Optimize group sizes by splitting large groups
   */
  public optimizeGroups(groups: ConflictGroup[], maxGroupSize: number): ConflictGroup[] {
    const optimizedGroups: ConflictGroup[] = [];

    for (const group of groups) {
      if (group.transactions.length <= maxGroupSize) {
        optimizedGroups.push(group);
      } else {
        // Split large group into smaller ones
        const splitGroups = this.splitGroup(group, maxGroupSize);
        optimizedGroups.push(...splitGroups);
      }
    }

    return optimizedGroups;
  }

  /**
   * Split a large group into smaller groups
   */
  private splitGroup(group: ConflictGroup, maxSize: number): ConflictGroup[] {
    const splitGroups: ConflictGroup[] = [];
    const transactions = [...group.transactions];

    // Sort by priority fee (highest first)
    transactions.sort((a, b) => b.priorityFee - a.priorityFee);

    while (transactions.length > 0) {
      const newGroup: ConflictGroup = {
        id: this.generateGroupId(),
        transactions: [],
        conflictingAccounts: new Set(),
      };

      // Add transactions to the new group until it's full or no more fit
      const remainingTransactions: QueuedTransaction[] = [];

      for (const tx of transactions) {
        if (newGroup.transactions.length >= maxSize) {
          remainingTransactions.push(tx);
          continue;
        }

        if (this.canAddToGroup(newGroup, tx)) {
          this.addTransactionToGroup(newGroup, tx);
        } else {
          remainingTransactions.push(tx);
        }
      }

      splitGroups.push(newGroup);
      transactions.splice(0, transactions.length, ...remainingTransactions);
    }

    return splitGroups;
  }

  /**
   * Get conflict statistics
   */
  public getConflictStats(groups: ConflictGroup[]): {
    totalGroups: number;
    totalTransactions: number;
    averageGroupSize: number;
    largestGroupSize: number;
    smallestGroupSize: number;
  } {
    if (groups.length === 0) {
      return {
        totalGroups: 0,
        totalTransactions: 0,
        averageGroupSize: 0,
        largestGroupSize: 0,
        smallestGroupSize: 0,
      };
    }

    const groupSizes = groups.map(g => g.transactions.length);
    const totalTransactions = groupSizes.reduce((sum, size) => sum + size, 0);

    return {
      totalGroups: groups.length,
      totalTransactions,
      averageGroupSize: totalTransactions / groups.length,
      largestGroupSize: Math.max(...groupSizes),
      smallestGroupSize: Math.min(...groupSizes),
    };
  }

  /**
   * Generate unique group ID
   */
  private generateGroupId(): string {
    return `conflict_group_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Validate that a group doesn't have internal conflicts
   */
  public validateGroup(group: ConflictGroup): { valid: boolean; conflicts: string[] } {
    const conflicts: string[] = [];

    for (let i = 0; i < group.transactions.length; i++) {
      for (let j = i + 1; j < group.transactions.length; j++) {
        if (this.hasConflict(group.transactions[i], group.transactions[j])) {
          conflicts.push(
            `Conflict between ${group.transactions[i].id} and ${group.transactions[j].id}`
          );
        }
      }
    }

    return {
      valid: conflicts.length === 0,
      conflicts,
    };
  }
}

