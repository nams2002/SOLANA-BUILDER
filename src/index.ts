import { BundlerService } from './bundler/BundlerService';
import { JitoBundlerService } from './bundler/JitoBundlerService';
import { ApiServer } from './api/ApiServer';
import { WebSocketServer } from './websocket/WebSocketServer';
import { MetricsCollector } from './monitoring/MetricsCollector';
import { config, validateConfig } from './config';
import { logger } from './utils/logger';

class SolanaBundler {
  private bundlerService: BundlerService | JitoBundlerService;
  private apiServer: ApiServer;
  private wsServer: WebSocketServer;
  private metricsCollector: MetricsCollector;
  private isShuttingDown: boolean = false;

  constructor() {
    // Validate configuration
    validateConfig();

    // Initialize base bundler service
    const baseBundlerService = new BundlerService();

    // Initialize Jito-enhanced bundler if enabled
    if (process.env.JITO_ENABLED === 'true') {
      const jitoConfig = {
        jitoRpcUrl: process.env.JITO_RPC_URL || 'https://mainnet.block-engine.jito.wtf',
        jitoTipAccount: process.env.JITO_TIP_ACCOUNT || '96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5',
        tipAmount: parseInt(process.env.JITO_TIP_AMOUNT || '10000', 10),
      };
      
      this.bundlerService = new JitoBundlerService(baseBundlerService, jitoConfig);
      logger.info('Jito-enhanced bundler initialized');
    } else {
      this.bundlerService = baseBundlerService;
      logger.info('Standard bundler initialized');
    }

    this.apiServer = new ApiServer(this.bundlerService as any);
    this.wsServer = new WebSocketServer(this.bundlerService as any, config.server.port + 1);
    this.metricsCollector = new MetricsCollector(this.bundlerService as any, this.wsServer);

    this.setupGracefulShutdown();
  }

  /**
   * Start the Solana Bundler service
   */
  public async start(): Promise<void> {
    try {
      logger.info('Starting Solana Bundler Service...');

      // Start bundler service
      await this.bundlerService.start();
      logger.info('Bundler service started');

      // Start API server
      await this.apiServer.start();
      logger.info('API server started');

      // WebSocket server is started in constructor
      logger.info('WebSocket server started');

      // Start metrics collection
      this.metricsCollector.start();
      logger.info('Metrics collection started');

      logger.info('Solana Bundler Service started successfully');
      logger.info(`API server running on http://${config.server.host}:${config.server.port}`);
      logger.info(`WebSocket server running on ws://${config.server.host}:${config.server.port + 1}`);
      
      if (config.monitoring.enabled) {
        logger.info(`Metrics available at http://${config.server.host}:${config.monitoring.port}/metrics`);
      }

    } catch (error) {
      logger.error('Failed to start Solana Bundler Service:', error);
      throw error;
    }
  }

  /**
   * Stop the Solana Bundler service
   */
  public async stop(): Promise<void> {
    if (this.isShuttingDown) {
      logger.warn('Shutdown already in progress');
      return;
    }

    this.isShuttingDown = true;
    logger.info('Stopping Solana Bundler Service...');

    try {
      // Stop metrics collection
      this.metricsCollector.stop();
      logger.info('Metrics collection stopped');

      // Stop WebSocket server
      await this.wsServer.close();
      logger.info('WebSocket server stopped');

      // Stop API server
      await this.apiServer.stop();
      logger.info('API server stopped');

      // Stop bundler service
      await this.bundlerService.stop();
      logger.info('Bundler service stopped');

      logger.info('Solana Bundler Service stopped successfully');

    } catch (error) {
      logger.error('Error during shutdown:', error);
      throw error;
    }
  }

  /**
   * Setup graceful shutdown handlers
   */
  private setupGracefulShutdown(): void {
    const signals = ['SIGTERM', 'SIGINT', 'SIGUSR2'];

    signals.forEach(signal => {
      process.on(signal, async () => {
        logger.info(`Received ${signal}, starting graceful shutdown...`);
        
        try {
          await this.stop();
          process.exit(0);
        } catch (error) {
          logger.error('Error during graceful shutdown:', error);
          process.exit(1);
        }
      });
    });

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught exception:', error);
      this.stop().finally(() => {
        process.exit(1);
      });
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled rejection at:', promise, 'reason:', reason);
      this.stop().finally(() => {
        process.exit(1);
      });
    });
  }

  /**
   * Get service status
   */
  public getStatus(): {
    bundler: any;
    api: boolean;
    websocket: boolean;
    metrics: boolean;
  } {
    return {
      bundler: this.bundlerService.getStats(),
      api: true, // API server status would be tracked here
      websocket: true, // WebSocket server status would be tracked here
      metrics: config.monitoring.enabled,
    };
  }
}

// Create and start the service
const bundler = new SolanaBundler();

// Start the service
bundler.start().catch((error) => {
  logger.error('Failed to start service:', error);
  process.exit(1);
});

// Export for testing
export { SolanaBundler };
export default bundler;
