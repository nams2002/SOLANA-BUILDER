import { Transaction, PublicKey } from '@solana/web3.js';
import { QueuedTransaction, SecurityContext } from '../types';
import { logger } from '../utils/logger';
import { createModuleLogger } from '../utils/logger';

export class SecurityValidator {
  private securityLogger = createModuleLogger('security');
  private blockedAddresses: Set<string> = new Set();
  private allowedPrograms: Set<string> = new Set();
  private maxTransactionSize: number;
  private maxInstructionsPerTransaction: number;
  private maxComputeUnits: number;

  constructor(
    maxTransactionSize: number = 1232, // Solana transaction size limit
    maxInstructionsPerTransaction: number = 50,
    maxComputeUnits: number = 200000
  ) {
    this.maxTransactionSize = maxTransactionSize;
    this.maxInstructionsPerTransaction = maxInstructionsPerTransaction;
    this.maxComputeUnits = maxComputeUnits;
    
    this.initializeAllowedPrograms();
  }

  /**
   * Validate a transaction for security issues
   */
  public validateTransaction(
    transaction: QueuedTransaction,
    context: SecurityContext
  ): { valid: boolean; reason?: string } {
    try {
      // Check transaction size
      const sizeValidation = this.validateTransactionSize(transaction.transaction);
      if (!sizeValidation.valid) {
        return sizeValidation;
      }

      // Check instruction count
      const instructionValidation = this.validateInstructionCount(transaction.transaction);
      if (!instructionValidation.valid) {
        return instructionValidation;
      }

      // Check for blocked addresses
      const addressValidation = this.validateAddresses(transaction.transaction);
      if (!addressValidation.valid) {
        return addressValidation;
      }

      // Check allowed programs
      const programValidation = this.validatePrograms(transaction.transaction);
      if (!programValidation.valid) {
        return programValidation;
      }

      // Check compute units
      const computeValidation = this.validateComputeUnits(transaction.transaction);
      if (!computeValidation.valid) {
        return computeValidation;
      }

      // Check for suspicious patterns
      const patternValidation = this.validateSuspiciousPatterns(transaction.transaction);
      if (!patternValidation.valid) {
        return patternValidation;
      }

      // Rate limiting check
      const rateLimitValidation = this.validateRateLimit(context);
      if (!rateLimitValidation.valid) {
        return rateLimitValidation;
      }

      return { valid: true };

    } catch (error) {
      this.securityLogger.error('Error validating transaction:', error);
      return {
        valid: false,
        reason: 'Validation error occurred'
      };
    }
  }

  /**
   * Validate transaction size
   */
  private validateTransactionSize(transaction: Transaction): { valid: boolean; reason?: string } {
    const serialized = transaction.serialize({ requireAllSignatures: false });
    
    if (serialized.length > this.maxTransactionSize) {
      return {
        valid: false,
        reason: `Transaction size ${serialized.length} exceeds maximum ${this.maxTransactionSize} bytes`
      };
    }

    return { valid: true };
  }

  /**
   * Validate instruction count
   */
  private validateInstructionCount(transaction: Transaction): { valid: boolean; reason?: string } {
    if (transaction.instructions.length > this.maxInstructionsPerTransaction) {
      return {
        valid: false,
        reason: `Transaction has ${transaction.instructions.length} instructions, maximum is ${this.maxInstructionsPerTransaction}`
      };
    }

    return { valid: true };
  }

  /**
   * Validate addresses in transaction
   */
  private validateAddresses(transaction: Transaction): { valid: boolean; reason?: string } {
    const addresses = new Set<string>();

    // Check fee payer
    if (transaction.feePayer) {
      addresses.add(transaction.feePayer.toBase58());
    }

    // Check all instruction accounts
    for (const instruction of transaction.instructions) {
      for (const account of instruction.keys) {
        addresses.add(account.pubkey.toBase58());
      }
      if (instruction.programId) {
        addresses.add(instruction.programId.toBase58());
      }
    }

    // Check for blocked addresses
    for (const address of addresses) {
      if (this.blockedAddresses.has(address)) {
        return {
          valid: false,
          reason: `Address ${address} is blocked`
        };
      }
    }

    return { valid: true };
  }

  /**
   * Validate programs in transaction
   */
  private validatePrograms(transaction: Transaction): { valid: boolean; reason?: string } {
    for (const instruction of transaction.instructions) {
      const programId = instruction.programId.toBase58();
      
      if (this.allowedPrograms.size > 0 && !this.allowedPrograms.has(programId)) {
        return {
          valid: false,
          reason: `Program ${programId} is not in the allowed list`
        };
      }
    }

    return { valid: true };
  }

  /**
   * Validate compute units
   */
  private validateComputeUnits(transaction: Transaction): { valid: boolean; reason?: string } {
    // This would check for compute budget instructions
    // and validate against maximum compute units
    return { valid: true };
  }

  /**
   * Validate for suspicious patterns
   */
  private validateSuspiciousPatterns(transaction: Transaction): { valid: boolean; reason?: string } {
    // Check for duplicate instructions
    const instructionHashes = new Set<string>();
    
    for (const instruction of transaction.instructions) {
      const hash = this.hashInstruction(instruction);
      if (instructionHashes.has(hash)) {
        return {
          valid: false,
          reason: 'Transaction contains duplicate instructions'
        };
      }
      instructionHashes.add(hash);
    }

    // Check for excessive account references
    const accountCount = new Map<string, number>();
    
    for (const instruction of transaction.instructions) {
      for (const account of instruction.keys) {
        const address = account.pubkey.toBase58();
        accountCount.set(address, (accountCount.get(address) || 0) + 1);
      }
    }

    for (const [address, count] of accountCount) {
      if (count > 10) { // Arbitrary threshold
        return {
          valid: false,
          reason: `Address ${address} referenced too many times (${count})`
        };
      }
    }

    return { valid: true };
  }

  /**
   * Validate rate limiting
   */
  private validateRateLimit(context: SecurityContext): { valid: boolean; reason?: string } {
    // This would implement rate limiting logic
    // For now, just return valid
    return { valid: true };
  }

  /**
   * Block an address
   */
  public blockAddress(address: string): void {
    this.blockedAddresses.add(address);
    this.securityLogger.info(`Blocked address: ${address}`);
  }

  /**
   * Unblock an address
   */
  public unblockAddress(address: string): void {
    this.blockedAddresses.delete(address);
    this.securityLogger.info(`Unblocked address: ${address}`);
  }

  /**
   * Add allowed program
   */
  public addAllowedProgram(programId: string): void {
    this.allowedPrograms.add(programId);
    this.securityLogger.info(`Added allowed program: ${programId}`);
  }

  /**
   * Remove allowed program
   */
  public removeAllowedProgram(programId: string): void {
    this.allowedPrograms.delete(programId);
    this.securityLogger.info(`Removed allowed program: ${programId}`);
  }

  /**
   * Get security statistics
   */
  public getStats(): {
    blockedAddresses: number;
    allowedPrograms: number;
    maxTransactionSize: number;
    maxInstructionsPerTransaction: number;
    maxComputeUnits: number;
  } {
    return {
      blockedAddresses: this.blockedAddresses.size,
      allowedPrograms: this.allowedPrograms.size,
      maxTransactionSize: this.maxTransactionSize,
      maxInstructionsPerTransaction: this.maxInstructionsPerTransaction,
      maxComputeUnits: this.maxComputeUnits,
    };
  }

  /**
   * Initialize allowed programs with common Solana programs
   */
  private initializeAllowedPrograms(): void {
    // Add common Solana programs
    const commonPrograms = [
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
    ];

    for (const program of commonPrograms) {
      this.allowedPrograms.add(program);
    }
  }

  /**
   * Hash an instruction for duplicate detection
   */
  private hashInstruction(instruction: any): string {
    // Simple hash based on program ID and data
    return `${instruction.programId.toBase58()}_${instruction.data.toString('hex')}`;
  }
}

