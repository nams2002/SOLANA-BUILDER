import { Transaction, PublicKey, TransactionSignature } from '@solana/web3.js';

export interface QueuedTransaction {
  id: string;
  transaction: Transaction;
  priorityFee: number; // in lamports
  submittedAt: Date;
  userAddress?: PublicKey;
  metadata?: Record<string, any>;
  retryCount: number;
  maxRetries: number;
}

export interface TransactionBundle {
  id: string;
  transactions: QueuedTransaction[];
  bundleTransaction: Transaction;
  signature?: TransactionSignature;
  submittedAt: Date;
  status: BundleStatus;
  error?: string;
}

export enum BundleStatus {
  PENDING = 'pending',
  SUBMITTED = 'submitted',
  CONFIRMED = 'confirmed',
  FAILED = 'failed',
  DROPPED = 'dropped',
}

export interface TransactionSubmissionRequest {
  transaction: string; // base64 encoded transaction
  priorityFee?: number;
  userAddress?: string;
  metadata?: Record<string, any>;
}

export interface TransactionSubmissionResponse {
  id: string;
  status: 'queued' | 'rejected';
  message?: string;
}

export interface TransactionStatusResponse {
  id: string;
  status: BundleStatus;
  signature?: string;
  bundleId?: string;
  submittedAt?: Date;
  confirmedAt?: Date;
  error?: string;
}

export interface BundleMetrics {
  totalBundles: number;
  successfulBundles: number;
  failedBundles: number;
  averageBundleSize: number;
  averageConfirmationTime: number;
  totalTransactionsProcessed: number;
  totalFeesCollected: number;
}

export interface ConflictGroup {
  id: string;
  transactions: QueuedTransaction[];
  conflictingAccounts: Set<string>;
}

export interface SimulationResult {
  success: boolean;
  error?: string;
  logs?: string[];
  computeUnitsConsumed?: number;
  accounts?: any[] | null;
}

export interface BundlerStats {
  queueSize: number;
  processingRate: number;
  successRate: number;
  averageLatency: number;
  uptime: number;
}

export interface WebSocketMessage {
  type: 'transaction_update' | 'bundle_update' | 'error' | 'connection' | 'pong';
  data: any;
  timestamp: Date;
}

export interface RateLimitInfo {
  remaining: number;
  resetTime: Date;
  limit: number;
}

export interface SecurityContext {
  ip: string;
  userAgent?: string;
  apiKey?: string;
  userId?: string;
}
