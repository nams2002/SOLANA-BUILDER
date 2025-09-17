/**
 * Solana Bundler Client SDK
 * Easy integration for dApps to use the bundler service
 */

class SolanaBundlerClient {
  constructor(config) {
    this.apiUrl = config.apiUrl || 'https://your-domain.com';
    this.wsUrl = config.wsUrl || 'wss://your-domain.com/ws';
    this.apiKey = config.apiKey;
    this.ws = null;
  }

  /**
   * Submit a transaction to the bundler
   */
  async submitTransaction(transaction, options = {}) {
    const {
      priorityFee = 0,
      userAddress,
      metadata = {},
      estimateFees = false
    } = options;

    // If estimateFees is true, return fee estimate without submitting
    if (estimateFees) {
      return this.estimateFees(transaction, priorityFee);
    }

    const response = await fetch(`${this.apiUrl}/api/submitTransaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.apiKey && { 'X-API-Key': this.apiKey })
      },
      body: JSON.stringify({
        transaction: transaction.toString('base64'),
        priorityFee,
        userAddress: userAddress?.toString(),
        metadata
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to submit transaction: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Get transaction status
   */
  async getTransactionStatus(transactionId) {
    const response = await fetch(`${this.apiUrl}/api/status/${transactionId}`, {
      headers: {
        ...(this.apiKey && { 'X-API-Key': this.apiKey })
      }
    });

    if (!response.ok) {
      throw new Error(`Failed to get transaction status: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Estimate fees for a transaction
   */
  async estimateFees(transaction, priorityFee = 0) {
    const response = await fetch(`${this.apiUrl}/api/estimateFees`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.apiKey && { 'X-API-Key': this.apiKey })
      },
      body: JSON.stringify({
        transaction: transaction.toString('base64'),
        priorityFee
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to estimate fees: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Connect to WebSocket for real-time updates
   */
  connectWebSocket() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);

      this.ws.onopen = () => {
        console.log('Connected to Solana Bundler WebSocket');
        resolve();
      };

      this.ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        this.handleWebSocketMessage(message);
      };

      this.ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        reject(error);
      };

      this.ws.onclose = () => {
        console.log('WebSocket connection closed');
      };
    });
  }

  /**
   * Subscribe to transaction updates
   */
  subscribeToTransaction(transactionId) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket not connected');
    }

    this.ws.send(JSON.stringify({
      type: 'subscribe_transaction',
      transactionId
    }));
  }

  /**
   * Handle WebSocket messages
   */
  handleWebSocketMessage(message) {
    // Override this method to handle messages
    console.log('Received message:', message);
  }

  /**
   * Disconnect WebSocket
   */
  disconnectWebSocket() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  /**
   * Get bundler statistics
   */
  async getStats() {
    const response = await fetch(`${this.apiUrl}/api/stats`, {
      headers: {
        ...(this.apiKey && { 'X-API-Key': this.apiKey })
      }
    });

    if (!response.ok) {
      throw new Error(`Failed to get stats: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Health check
   */
  async healthCheck() {
    const response = await fetch(`${this.apiUrl}/health`);
    return response.json();
  }
}

// Export for different module systems
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SolanaBundlerClient;
} else if (typeof window !== 'undefined') {
  window.SolanaBundlerClient = SolanaBundlerClient;
}

// Example usage:
/*
const bundler = new SolanaBundlerClient({
  apiUrl: 'https://your-domain.com',
  wsUrl: 'wss://your-domain.com/ws',
  apiKey: 'your-api-key'
});

// Submit a transaction
const result = await bundler.submitTransaction(transaction, {
  priorityFee: 1000,
  userAddress: userPublicKey,
  metadata: { source: 'my-dapp' }
});

// Connect to WebSocket for real-time updates
await bundler.connectWebSocket();
bundler.subscribeToTransaction(result.id);
*/

