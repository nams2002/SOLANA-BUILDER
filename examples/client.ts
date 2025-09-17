import { Connection, Keypair, Transaction, SystemProgram, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import WebSocket from 'ws';

// Example client for interacting with the Solana Bundler Service

class BundlerClient {
  private apiUrl: string;
  private wsUrl: string;
  private ws: WebSocket | null = null;

  constructor(apiUrl: string = 'http://localhost:3000', wsUrl: string = 'ws://localhost:3001') {
    this.apiUrl = apiUrl;
    this.wsUrl = wsUrl;
  }

  /**
   * Submit a transaction to the bundler
   */
  async submitTransaction(
    transaction: Transaction,
    priorityFee: number = 0,
    userAddress?: PublicKey,
    metadata?: Record<string, any>
  ): Promise<string> {
    const response = await fetch(`${this.apiUrl}/api/submitTransaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        transaction: transaction.serialize({ requireAllSignatures: false }).toString('base64'),
        priorityFee,
        userAddress: userAddress?.toBase58(),
        metadata,
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to submit transaction: ${response.statusText}`);
    }

    const result = await response.json() as any;
    return result.id;
  }

  /**
   * Get transaction status
   */
  async getTransactionStatus(transactionId: string): Promise<any> {
    const response = await fetch(`${this.apiUrl}/api/status/${transactionId}`);
    
    if (!response.ok) {
      throw new Error(`Failed to get transaction status: ${response.statusText}`);
    }

    return response.json() as any;
  }

  /**
   * Get bundler statistics
   */
  async getStats(): Promise<any> {
    const response = await fetch(`${this.apiUrl}/api/stats`);
    
    if (!response.ok) {
      throw new Error(`Failed to get stats: ${response.statusText}`);
    }

    return response.json() as any;
  }

  /**
   * Connect to WebSocket for real-time updates
   */
  connectWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);

      this.ws.on('open', () => {
        console.log('Connected to WebSocket');
        resolve();
      });

      this.ws.on('message', (data: Buffer) => {
        const message = JSON.parse(data.toString());
        console.log('Received message:', message);
      });

      this.ws.on('error', (error) => {
        console.error('WebSocket error:', error);
        reject(error);
      });

      this.ws.on('close', () => {
        console.log('WebSocket connection closed');
      });
    });
  }

  /**
   * Subscribe to transaction updates
   */
  subscribeToTransaction(transactionId: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket not connected');
    }

    this.ws.send(JSON.stringify({
      type: 'subscribe_transaction',
      transactionId,
    }));
  }

  /**
   * Disconnect WebSocket
   */
  disconnectWebSocket(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

// Example usage
async function example() {
  const client = new BundlerClient();
  
  try {
    // Connect to WebSocket
    await client.connectWebSocket();

    // Create a simple transaction
    const connection = new Connection('https://api.mainnet-beta.solana.com');
    const fromKeypair = Keypair.generate();
    const toPublicKey = Keypair.generate().publicKey;

    // Create a transfer transaction
    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: fromKeypair.publicKey,
        toPubkey: toPublicKey,
        lamports: LAMPORTS_PER_SOL * 0.001, // 0.001 SOL
      })
    );

    // Set recent blockhash
    const { blockhash } = await connection.getLatestBlockhash();
    transaction.recentBlockhash = blockhash;
    transaction.feePayer = fromKeypair.publicKey;

    // Sign the transaction
    transaction.sign(fromKeypair);

    // Submit to bundler
    const transactionId = await client.submitTransaction(
      transaction,
      1000, // 1000 lamports priority fee
      fromKeypair.publicKey,
      { source: 'example_client' }
    );

    console.log(`Transaction submitted with ID: ${transactionId}`);

    // Subscribe to updates
    client.subscribeToTransaction(transactionId);

    // Check status
    const status = await client.getTransactionStatus(transactionId);
    console.log('Transaction status:', status);

    // Get bundler stats
    const stats = await client.getStats();
    console.log('Bundler stats:', stats);

  } catch (error) {
    console.error('Error:', error);
  } finally {
    // Clean up
    client.disconnectWebSocket();
  }
}

// Run example if this file is executed directly
if (require.main === module) {
  example().catch(console.error);
}

export { BundlerClient };
