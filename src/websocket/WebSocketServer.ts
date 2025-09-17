import { WebSocketServer as WSWebSocketServer, WebSocket } from 'ws';
import { IncomingMessage } from 'http';
import { EventEmitter } from 'events';
import { BundlerService } from '../bundler/BundlerService';
import { TransactionBundle, QueuedTransaction, WebSocketMessage } from '../types';
import { logger } from '../utils/logger';
import { createModuleLogger } from '../utils/logger';

interface ClientConnection {
  ws: WebSocket;
  id: string;
  subscribedTransactions: Set<string>;
  subscribedBundles: Set<string>;
  connectedAt: Date;
  lastPing: Date;
}

export class WebSocketServer extends EventEmitter {
  private wss: WSWebSocketServer;
  private clients: Map<string, ClientConnection> = new Map();
  private bundlerService: BundlerService;
  private wsLogger = createModuleLogger('websocket');
  private pingInterval: NodeJS.Timeout | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(bundlerService: BundlerService, port: number) {
    super();
    this.bundlerService = bundlerService;
    this.wss = new WSWebSocketServer({ port });
    
    this.setupWebSocketServer();
    this.setupBundlerEventHandlers();
    this.startPeriodicTasks();
  }

  /**
   * Setup WebSocket server
   */
  private setupWebSocketServer(): void {
    this.wss.on('connection', (ws: WebSocket, request: IncomingMessage) => {
      this.handleConnection(ws, request);
    });

    this.wss.on('error', (error: Error) => {
      this.wsLogger.error('WebSocket server error:', error);
    });

    this.wsLogger.info(`WebSocket server started on port ${this.wss.options.port}`);
  }

  /**
   * Handle new client connection
   */
  private handleConnection(ws: WebSocket, request: IncomingMessage): void {
    const clientId = this.generateClientId();
    const client: ClientConnection = {
      ws,
      id: clientId,
      subscribedTransactions: new Set(),
      subscribedBundles: new Set(),
      connectedAt: new Date(),
      lastPing: new Date(),
    };

    this.clients.set(clientId, client);
    this.wsLogger.info(`Client ${clientId} connected from ${request.socket.remoteAddress}`);

    // Send welcome message
    this.sendToClient(clientId, {
      type: 'connection',
      data: {
        clientId,
        message: 'Connected to Solana Bundler WebSocket',
        timestamp: new Date(),
      },
      timestamp: new Date(),
    });

    // Handle messages from client
    ws.on('message', (data: Buffer) => {
      this.handleClientMessage(clientId, data);
    });

    // Handle client disconnect
    ws.on('close', (code: number, reason: Buffer) => {
      this.handleClientDisconnect(clientId, code, reason);
    });

    // Handle errors
    ws.on('error', (error: Error) => {
      this.wsLogger.error(`WebSocket error for client ${clientId}:`, error);
    });

    // Handle pong responses
    ws.on('pong', () => {
      const client = this.clients.get(clientId);
      if (client) {
        client.lastPing = new Date();
      }
    });
  }

  /**
   * Handle client message
   */
  private handleClientMessage(clientId: string, data: Buffer): void {
    try {
      const message = JSON.parse(data.toString());
      const client = this.clients.get(clientId);

      if (!client) {
        this.wsLogger.warn(`Received message from unknown client ${clientId}`);
        return;
      }

      switch (message.type) {
        case 'subscribe_transaction':
          this.handleSubscribeTransaction(clientId, message.transactionId);
          break;
        case 'subscribe_bundle':
          this.handleSubscribeBundle(clientId, message.bundleId);
          break;
        case 'unsubscribe_transaction':
          this.handleUnsubscribeTransaction(clientId, message.transactionId);
          break;
        case 'unsubscribe_bundle':
          this.handleUnsubscribeBundle(clientId, message.bundleId);
          break;
        case 'ping':
          this.handlePing(clientId);
          break;
        default:
          this.wsLogger.warn(`Unknown message type from client ${clientId}: ${message.type}`);
      }

    } catch (error) {
      this.wsLogger.error(`Error handling message from client ${clientId}:`, error);
      this.sendErrorToClient(clientId, 'Invalid message format');
    }
  }

  /**
   * Handle client disconnect
   */
  private handleClientDisconnect(clientId: string, code: number, reason: Buffer): void {
    const client = this.clients.get(clientId);
    if (client) {
      this.wsLogger.info(`Client ${clientId} disconnected (code: ${code}, reason: ${reason.toString()})`);
      this.clients.delete(clientId);
      this.emit('clientDisconnected', clientId);
    }
  }

  /**
   * Handle transaction subscription
   */
  private handleSubscribeTransaction(clientId: string, transactionId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    client.subscribedTransactions.add(transactionId);
    this.wsLogger.debug(`Client ${clientId} subscribed to transaction ${transactionId}`);

    // Send current status if available
    const status = this.bundlerService.getTransactionStatus(transactionId);
    if (status) {
      this.sendToClient(clientId, {
        type: 'transaction_update',
        data: status,
        timestamp: new Date(),
      });
    }
  }

  /**
   * Handle bundle subscription
   */
  private handleSubscribeBundle(clientId: string, bundleId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    client.subscribedBundles.add(bundleId);
    this.wsLogger.debug(`Client ${clientId} subscribed to bundle ${bundleId}`);
  }

  /**
   * Handle transaction unsubscription
   */
  private handleUnsubscribeTransaction(clientId: string, transactionId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    client.subscribedTransactions.delete(transactionId);
    this.wsLogger.debug(`Client ${clientId} unsubscribed from transaction ${transactionId}`);
  }

  /**
   * Handle bundle unsubscription
   */
  private handleUnsubscribeBundle(clientId: string, bundleId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    client.subscribedBundles.delete(bundleId);
    this.wsLogger.debug(`Client ${clientId} unsubscribed from bundle ${bundleId}`);
  }

  /**
   * Handle ping
   */
  private handlePing(clientId: string): void {
    this.sendToClient(clientId, {
      type: 'pong',
      data: { timestamp: new Date() },
      timestamp: new Date(),
    });
  }

  /**
   * Setup bundler event handlers
   */
  private setupBundlerEventHandlers(): void {
    this.bundlerService.on('transactionQueued', (transaction: QueuedTransaction) => {
      this.broadcastToSubscribers('transaction_update', {
        id: transaction.id,
        status: 'queued',
        submittedAt: transaction.submittedAt,
      });
    });

    this.bundlerService.on('bundleSubmitted', (bundle: TransactionBundle) => {
      this.broadcastToSubscribers('bundle_update', {
        id: bundle.id,
        status: bundle.status,
        signature: bundle.signature,
        submittedAt: bundle.submittedAt,
        transactionCount: bundle.transactions.length,
      });

      // Notify clients subscribed to individual transactions
      for (const tx of bundle.transactions) {
        this.broadcastToTransactionSubscribers(tx.id, {
          id: tx.id,
          status: bundle.status,
          signature: bundle.signature,
          bundleId: bundle.id,
          submittedAt: bundle.submittedAt,
        });
      }
    });

    this.bundlerService.on('bundleConfirmed', (bundle: TransactionBundle) => {
      this.broadcastToSubscribers('bundle_update', {
        id: bundle.id,
        status: bundle.status,
        signature: bundle.signature,
        confirmedAt: new Date(),
      });

      // Notify clients subscribed to individual transactions
      for (const tx of bundle.transactions) {
        this.broadcastToTransactionSubscribers(tx.id, {
          id: tx.id,
          status: bundle.status,
          signature: bundle.signature,
          bundleId: bundle.id,
          confirmedAt: new Date(),
        });
      }
    });

    this.bundlerService.on('bundleFailed', (bundle: TransactionBundle) => {
      this.broadcastToSubscribers('bundle_update', {
        id: bundle.id,
        status: bundle.status,
        error: bundle.error,
        failedAt: new Date(),
      });

      // Notify clients subscribed to individual transactions
      for (const tx of bundle.transactions) {
        this.broadcastToTransactionSubscribers(tx.id, {
          id: tx.id,
          status: bundle.status,
          error: bundle.error,
          bundleId: bundle.id,
          failedAt: new Date(),
        });
      }
    });
  }

  /**
   * Start periodic tasks
   */
  private startPeriodicTasks(): void {
    // Ping clients every 30 seconds
    this.pingInterval = setInterval(() => {
      this.pingClients();
    }, 30000);

    // Cleanup stale connections every 5 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanupStaleConnections();
    }, 300000);
  }

  /**
   * Ping all clients
   */
  private pingClients(): void {
    for (const [clientId, client] of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.ping();
      }
    }
  }

  /**
   * Cleanup stale connections
   */
  private cleanupStaleConnections(): void {
    const now = new Date();
    const staleTimeout = 5 * 60 * 1000; // 5 minutes

    for (const [clientId, client] of this.clients) {
      if (now.getTime() - client.lastPing.getTime() > staleTimeout) {
        this.wsLogger.warn(`Closing stale connection for client ${clientId}`);
        client.ws.terminate();
        this.clients.delete(clientId);
      }
    }
  }

  /**
   * Send message to specific client
   */
  private sendToClient(clientId: string, message: WebSocketMessage): void {
    const client = this.clients.get(clientId);
    if (!client || client.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    try {
      client.ws.send(JSON.stringify(message));
    } catch (error) {
      this.wsLogger.error(`Error sending message to client ${clientId}:`, error);
    }
  }

  /**
   * Send error to client
   */
  private sendErrorToClient(clientId: string, error: string): void {
    this.sendToClient(clientId, {
      type: 'error',
      data: { error },
      timestamp: new Date(),
    });
  }

  /**
   * Broadcast to all clients
   */
  private broadcastToSubscribers(type: string, data: any): void {
    const message: WebSocketMessage = {
      type: type as any,
      data,
      timestamp: new Date(),
    };

    for (const [clientId, client] of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(JSON.stringify(message));
        } catch (error) {
          this.wsLogger.error(`Error broadcasting to client ${clientId}:`, error);
        }
      }
    }
  }

  /**
   * Broadcast to clients subscribed to specific transaction
   */
  private broadcastToTransactionSubscribers(transactionId: string, data: any): void {
    const message: WebSocketMessage = {
      type: 'transaction_update',
      data,
      timestamp: new Date(),
    };

    for (const [clientId, client] of this.clients) {
      if (client.subscribedTransactions.has(transactionId) && 
          client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(JSON.stringify(message));
        } catch (error) {
          this.wsLogger.error(`Error broadcasting transaction update to client ${clientId}:`, error);
        }
      }
    }
  }

  /**
   * Get connection statistics
   */
  public getStats(): {
    totalConnections: number;
    activeConnections: number;
    subscribedTransactions: number;
    subscribedBundles: number;
  } {
    let activeConnections = 0;
    let subscribedTransactions = 0;
    let subscribedBundles = 0;

    for (const client of this.clients.values()) {
      if (client.ws.readyState === WebSocket.OPEN) {
        activeConnections++;
        subscribedTransactions += client.subscribedTransactions.size;
        subscribedBundles += client.subscribedBundles.size;
      }
    }

    return {
      totalConnections: this.clients.size,
      activeConnections,
      subscribedTransactions,
      subscribedBundles,
    };
  }

  /**
   * Close the WebSocket server
   */
  public async close(): Promise<void> {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    return new Promise((resolve) => {
      this.wss.close(() => {
        this.wsLogger.info('WebSocket server closed');
        resolve();
      });
    });
  }

  /**
   * Generate unique client ID
   */
  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

