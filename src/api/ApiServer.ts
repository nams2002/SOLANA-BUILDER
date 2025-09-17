import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Transaction, PublicKey } from '@solana/web3.js';
import { BundlerService } from '../bundler/BundlerService';
import { config } from '../config';
import { 
  TransactionSubmissionRequest, 
  TransactionSubmissionResponse, 
  TransactionStatusResponse,
  SecurityContext 
} from '../types';
import { logger } from '../utils/logger';
import { createModuleLogger } from '../utils/logger';

export class ApiServer {
  private app: express.Application;
  private bundlerService: BundlerService;
  private server: any;
  private apiLogger = createModuleLogger('api');

  constructor(bundlerService: BundlerService) {
    this.bundlerService = bundlerService;
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * Setup middleware
   */
  private setupMiddleware(): void {
    // Security middleware
    this.app.use(helmet());
    
    // CORS
    this.app.use(cors({
      origin: config.server.corsOrigin,
      credentials: true,
    }));

    // Rate limiting
    const limiter = rateLimit({
      windowMs: config.rateLimit.windowMs,
      max: config.rateLimit.maxRequests,
      message: {
        error: 'Too many requests',
        retryAfter: Math.ceil(config.rateLimit.windowMs / 1000),
      },
      standardHeaders: true,
      legacyHeaders: false,
    });
    this.app.use('/api/', limiter);

    // Body parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Request logging
    this.app.use((req, res, next) => {
      this.apiLogger.info(`${req.method} ${req.path}`, {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        body: req.method === 'POST' ? req.body : undefined,
      });
      next();
    });
  }

  /**
   * Setup API routes
   */
  private setupRoutes(): void {
    // Health check
    this.app.get('/health', (req, res) => {
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      });
    });

    // API routes
    this.app.post('/api/submitTransaction', this.submitTransaction.bind(this));
    this.app.get('/api/status/:id', this.getTransactionStatus.bind(this));
    this.app.get('/api/stats', this.getStats.bind(this));
    this.app.get('/api/metrics', this.getMetrics.bind(this));

    // Error handling
    this.app.use(this.errorHandler.bind(this));
  }

  /**
   * Submit a transaction
   */
  private async submitTransaction(req: express.Request, res: express.Response): Promise<void> {
    try {
      const securityContext = this.getSecurityContext(req);
      
      // Validate request body
      const request: TransactionSubmissionRequest = req.body;
      if (!request.transaction) {
        res.status(400).json({
          error: 'Missing transaction data',
          code: 'MISSING_TRANSACTION',
        });
        return;
      }

      // Decode transaction
      let transaction: Transaction;
      try {
        const transactionBuffer = Buffer.from(request.transaction, 'base64');
        transaction = Transaction.from(transactionBuffer);
      } catch (error) {
        res.status(400).json({
          error: 'Invalid transaction format',
          code: 'INVALID_TRANSACTION_FORMAT',
        });
        return;
      }

      // Parse user address if provided
      let userAddress: PublicKey | undefined;
      if (request.userAddress) {
        try {
          userAddress = new PublicKey(request.userAddress);
        } catch (error) {
          res.status(400).json({
            error: 'Invalid user address format',
            code: 'INVALID_USER_ADDRESS',
          });
          return;
        }
      }

      // Add transaction to bundler
      const transactionId = await this.bundlerService.addTransaction(
        transaction,
        request.priorityFee || 0,
        userAddress,
        request.metadata
      );

      const response: TransactionSubmissionResponse = {
        id: transactionId,
        status: 'queued',
        message: 'Transaction queued successfully',
      };

      this.apiLogger.info(`Transaction ${transactionId} submitted`, {
        userAddress: userAddress?.toBase58(),
        priorityFee: request.priorityFee,
        securityContext,
      });

      res.json(response);

    } catch (error) {
      this.apiLogger.error('Error submitting transaction:', error);
      res.status(500).json({
        error: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    }
  }

  /**
   * Get transaction status
   */
  private async getTransactionStatus(req: express.Request, res: express.Response): Promise<void> {
    try {
      const { id } = req.params;
      
      if (!id) {
        res.status(400).json({
          error: 'Missing transaction ID',
          code: 'MISSING_TRANSACTION_ID',
        });
        return;
      }

      const status = this.bundlerService.getTransactionStatus(id);
      
      if (!status) {
        res.status(404).json({
          error: 'Transaction not found',
          code: 'TRANSACTION_NOT_FOUND',
        });
        return;
      }

      const response: TransactionStatusResponse = status;
      res.json(response);

    } catch (error) {
      this.apiLogger.error('Error getting transaction status:', error);
      res.status(500).json({
        error: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    }
  }

  /**
   * Get bundler statistics
   */
  private async getStats(req: express.Request, res: express.Response): Promise<void> {
    try {
      const stats = this.bundlerService.getStats();
      res.json(stats);
    } catch (error) {
      this.apiLogger.error('Error getting stats:', error);
      res.status(500).json({
        error: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    }
  }

  /**
   * Get bundler metrics
   */
  private async getMetrics(req: express.Request, res: express.Response): Promise<void> {
    try {
      const metrics = this.bundlerService.getMetrics();
      res.json(metrics);
    } catch (error) {
      this.apiLogger.error('Error getting metrics:', error);
      res.status(500).json({
        error: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    }
  }

  /**
   * Error handler middleware
   */
  private errorHandler(
    error: Error,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    this.apiLogger.error('Unhandled error:', error);
    
    res.status(500).json({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }

  /**
   * Get security context from request
   */
  private getSecurityContext(req: express.Request): SecurityContext {
    return {
      ip: req.ip || req.connection.remoteAddress || 'unknown',
      userAgent: req.get('User-Agent'),
      apiKey: req.get('X-API-Key'),
      userId: req.get('X-User-ID'),
    };
  }

  /**
   * Start the API server
   */
  public async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.server = this.app.listen(config.server.port, config.server.host, () => {
          this.apiLogger.info(`API server started on ${config.server.host}:${config.server.port}`);
          resolve();
        });

        this.server.on('error', (error: Error) => {
          this.apiLogger.error('API server error:', error);
          reject(error);
        });

      } catch (error) {
        this.apiLogger.error('Failed to start API server:', error);
        reject(error);
      }
    });
  }

  /**
   * Stop the API server
   */
  public async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          this.apiLogger.info('API server stopped');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * Get Express app instance (for testing)
   */
  public getApp(): express.Application {
    return this.app;
  }
}

