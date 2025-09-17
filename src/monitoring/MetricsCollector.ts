import { register, collectDefaultMetrics, Counter, Histogram, Gauge } from 'prom-client';
import { BundlerService } from '../bundler/BundlerService';
import { WebSocketServer } from '../websocket/WebSocketServer';
import { config } from '../config';
import { logger } from '../utils/logger';
import { createModuleLogger } from '../utils/logger';

export class MetricsCollector {
  private bundlerService: BundlerService;
  private wsServer: WebSocketServer;
  private metricsLogger = createModuleLogger('metrics');

  // Transaction metrics
  private transactionsQueued!: Counter<string>;
  private transactionsProcessed!: Counter<string>;
  private transactionsDropped!: Counter<string>;
  private transactionProcessingTime!: Histogram<string>;

  // Bundle metrics
  private bundlesCreated!: Counter<string>;
  private bundlesSubmitted!: Counter<string>;
  private bundlesConfirmed!: Counter<string>;
  private bundlesFailed!: Counter<string>;
  private bundleSize!: Histogram<string>;
  private bundleConfirmationTime!: Histogram<string>;

  // Queue metrics
  private queueSize!: Gauge<string>;
  private queueProcessingRate!: Gauge<string>;

  // WebSocket metrics
  private wsConnections!: Gauge<string>;
  private wsMessages!: Counter<string>;

  // System metrics
  private systemUptime!: Gauge<string>;
  private memoryUsage!: Gauge<string>;

  constructor(bundlerService: BundlerService, wsServer: WebSocketServer) {
    this.bundlerService = bundlerService;
    this.wsServer = wsServer;

    // Initialize default metrics
    collectDefaultMetrics({ register });

    this.initializeMetrics();
    this.setupEventHandlers();
  }

  /**
   * Initialize Prometheus metrics
   */
  private initializeMetrics(): void {
    // Transaction metrics
    this.transactionsQueued = new Counter({
      name: 'solana_bundler_transactions_queued_total',
      help: 'Total number of transactions queued',
      labelNames: ['priority'],
    });

    this.transactionsProcessed = new Counter({
      name: 'solana_bundler_transactions_processed_total',
      help: 'Total number of transactions processed',
      labelNames: ['status'],
    });

    this.transactionsDropped = new Counter({
      name: 'solana_bundler_transactions_dropped_total',
      help: 'Total number of transactions dropped',
      labelNames: ['reason'],
    });

    this.transactionProcessingTime = new Histogram({
      name: 'solana_bundler_transaction_processing_duration_seconds',
      help: 'Time taken to process transactions',
      buckets: [0.1, 0.5, 1, 2, 5, 10, 30, 60],
    });

    // Bundle metrics
    this.bundlesCreated = new Counter({
      name: 'solana_bundler_bundles_created_total',
      help: 'Total number of bundles created',
    });

    this.bundlesSubmitted = new Counter({
      name: 'solana_bundler_bundles_submitted_total',
      help: 'Total number of bundles submitted',
    });

    this.bundlesConfirmed = new Counter({
      name: 'solana_bundler_bundles_confirmed_total',
      help: 'Total number of bundles confirmed',
    });

    this.bundlesFailed = new Counter({
      name: 'solana_bundler_bundles_failed_total',
      help: 'Total number of bundles failed',
      labelNames: ['error_type'],
    });

    this.bundleSize = new Histogram({
      name: 'solana_bundler_bundle_size',
      help: 'Number of transactions per bundle',
      buckets: [1, 2, 5, 10, 20, 50],
    });

    this.bundleConfirmationTime = new Histogram({
      name: 'solana_bundler_bundle_confirmation_duration_seconds',
      help: 'Time taken to confirm bundles',
      buckets: [1, 5, 10, 30, 60, 120, 300],
    });

    // Queue metrics
    this.queueSize = new Gauge({
      name: 'solana_bundler_queue_size',
      help: 'Current size of the transaction queue',
    });

    this.queueProcessingRate = new Gauge({
      name: 'solana_bundler_queue_processing_rate',
      help: 'Rate of transaction processing (transactions per second)',
    });

    // WebSocket metrics
    this.wsConnections = new Gauge({
      name: 'solana_bundler_websocket_connections',
      help: 'Current number of WebSocket connections',
    });

    this.wsMessages = new Counter({
      name: 'solana_bundler_websocket_messages_total',
      help: 'Total number of WebSocket messages sent',
      labelNames: ['type'],
    });

    // System metrics
    this.systemUptime = new Gauge({
      name: 'solana_bundler_system_uptime_seconds',
      help: 'System uptime in seconds',
    });

    this.memoryUsage = new Gauge({
      name: 'solana_bundler_memory_usage_bytes',
      help: 'Memory usage in bytes',
      labelNames: ['type'],
    });

    // Register all metrics
    register.registerMetric(this.transactionsQueued);
    register.registerMetric(this.transactionsProcessed);
    register.registerMetric(this.transactionsDropped);
    register.registerMetric(this.transactionProcessingTime);
    register.registerMetric(this.bundlesCreated);
    register.registerMetric(this.bundlesSubmitted);
    register.registerMetric(this.bundlesConfirmed);
    register.registerMetric(this.bundlesFailed);
    register.registerMetric(this.bundleSize);
    register.registerMetric(this.bundleConfirmationTime);
    register.registerMetric(this.queueSize);
    register.registerMetric(this.queueProcessingRate);
    register.registerMetric(this.wsConnections);
    register.registerMetric(this.wsMessages);
    register.registerMetric(this.systemUptime);
    register.registerMetric(this.memoryUsage);
  }

  /**
   * Setup event handlers
   */
  private setupEventHandlers(): void {
    // Bundler service events
    this.bundlerService.on('transactionQueued', (transaction) => {
      const priority = transaction.priorityFee > 0 ? 'high' : 'normal';
      this.transactionsQueued.inc({ priority });
    });

    this.bundlerService.on('transactionDropped', (transaction) => {
      this.transactionsDropped.inc({ reason: 'max_retries' });
    });

    this.bundlerService.on('bundleSubmitted', (bundle) => {
      this.bundlesSubmitted.inc();
      this.bundleSize.observe(bundle.transactions.length);
      
      for (const tx of bundle.transactions) {
        this.transactionsProcessed.inc({ status: 'submitted' });
      }
    });

    this.bundlerService.on('bundleConfirmed', (bundle) => {
      this.bundlesConfirmed.inc();
      
      for (const tx of bundle.transactions) {
        this.transactionsProcessed.inc({ status: 'confirmed' });
      }
    });

    this.bundlerService.on('bundleFailed', (bundle) => {
      this.bundlesFailed.inc({ error_type: 'submission_failed' });
      
      for (const tx of bundle.transactions) {
        this.transactionsProcessed.inc({ status: 'failed' });
      }
    });

    // WebSocket server events
    this.wsServer.on('clientDisconnected', () => {
      this.updateWebSocketMetrics();
    });
  }

  /**
   * Update metrics periodically
   */
  public updateMetrics(): void {
    try {
      // Update queue metrics
      const queueStats = this.bundlerService.getStats();
      this.queueSize.set(queueStats.queueSize);
      this.queueProcessingRate.set(queueStats.processingRate);

      // Update WebSocket metrics
      this.updateWebSocketMetrics();

      // Update system metrics
      this.systemUptime.set(process.uptime());
      
      const memUsage = process.memoryUsage();
      this.memoryUsage.set({ type: 'rss' }, memUsage.rss);
      this.memoryUsage.set({ type: 'heapTotal' }, memUsage.heapTotal);
      this.memoryUsage.set({ type: 'heapUsed' }, memUsage.heapUsed);
      this.memoryUsage.set({ type: 'external' }, memUsage.external);

    } catch (error) {
      this.metricsLogger.error('Error updating metrics:', error);
    }
  }

  /**
   * Update WebSocket metrics
   */
  private updateWebSocketMetrics(): void {
    const wsStats = this.wsServer.getStats();
    this.wsConnections.set(wsStats.activeConnections);
  }

  /**
   * Record transaction processing time
   */
  public recordTransactionProcessingTime(duration: number): void {
    this.transactionProcessingTime.observe(duration);
  }

  /**
   * Record bundle confirmation time
   */
  public recordBundleConfirmationTime(duration: number): void {
    this.bundleConfirmationTime.observe(duration);
  }

  /**
   * Record WebSocket message
   */
  public recordWebSocketMessage(type: string): void {
    this.wsMessages.inc({ type });
  }

  /**
   * Get metrics as string
   */
  public async getMetrics(): Promise<string> {
    return register.metrics();
  }

  /**
   * Get metrics in JSON format
   */
  public async getMetricsAsJSON(): Promise<any> {
    return register.getMetricsAsJSON();
  }

  /**
   * Clear all metrics
   */
  public clearMetrics(): void {
    register.clear();
    this.metricsLogger.info('All metrics cleared');
  }

  /**
   * Start metrics collection
   */
  public start(): void {
    if (!config.monitoring.enabled) {
      this.metricsLogger.info('Metrics collection disabled');
      return;
    }

    // Update metrics every 30 seconds
    setInterval(() => {
      this.updateMetrics();
    }, 30000);

    this.metricsLogger.info('Metrics collection started');
  }

  /**
   * Stop metrics collection
   */
  public stop(): void {
    this.metricsLogger.info('Metrics collection stopped');
  }
}
