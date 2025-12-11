const dynamodb = require('../lib/dynamodb');
const cache = require('../lib/cache');
const s3 = require('../lib/s3');
const { enforceIdempotency } = require('../lib/idempotency');
const AWS = require('aws-sdk');
const { createResponse, parseEvent, generateId, getTimestamp } = require('../lib/utils');

const WALLETS_TABLE = process.env.WALLETS_TABLE;
const TRANSACTIONS_TABLE = process.env.TRANSACTIONS_TABLE;
const AUDIT_BUCKET = process.env.AUDIT_BUCKET;
const TRANSACTION_QUEUE_URL = process.env.TRANSACTION_QUEUE_URL;

const sqs = new AWS.SQS();

const getCacheKey = (walletId) => `wallet:${walletId}`;

const writeAuditLog = async (transaction, action) => {
  const logKey = `audit/${new Date().toISOString().split('T')[0]}/${generateId()}.json`;
  const logEntry = {
    timestamp: getTimestamp(),
    action,
    transaction,
  };
  
  await s3.putObject(AUDIT_BUCKET, logKey, logEntry);
};

const writeTransaction = async (transaction) => {
  // Conditional write - ensure transactionId is unique (immutable)
  try {
    await dynamodb.putItemConditional(
      TRANSACTIONS_TABLE,
      transaction,
      'attribute_not_exists(transactionId)'
    );
    return { success: true };
  } catch (error) {
    if (error.message === 'ConditionalWriteFailed') {
      return { success: false, error: 'Transaction already exists' };
    }
    throw error;
  }
};

const updateWalletBalance = async (walletId, amount, operation) => {
  const updateExpression = operation === 'credit'
    ? 'SET balance = balance + :amount, updatedAt = :updatedAt'
    : 'SET balance = balance - :amount, updatedAt = :updatedAt';
  
  return await dynamodb.updateItem(
    WALLETS_TABLE,
    { walletId },
    updateExpression,
    {
      ':amount': amount,
      ':updatedAt': getTimestamp(),
    }
  );
};

exports.handler = async (event) => {
  console.log('Transaction Service Event:', JSON.stringify(event, null, 2));
  
  try {
    const { pathParameters, body, userId } = parseEvent(event);
    const walletId = pathParameters.id;
    const action = pathParameters.action; // credit, debit, or transactions
    
    // GET /wallets/{id}/transactions
    if (action === 'transactions') {
      const transactions = await dynamodb.query(
        TRANSACTIONS_TABLE,
        'walletId = :walletId',
        { ':walletId': walletId },
        'walletId-createdAt-index'
      );
      
      return createResponse(200, { transactions });
    }
    
    // POST /wallets/{id}/credit or /wallets/{id}/debit
    if (action === 'credit' || action === 'debit') {
      const { amount, idempotencyKey, description } = body;
      
      if (!amount || amount <= 0) {
        return createResponse(400, { error: 'Invalid amount' });
      }
      
      if (action === 'debit' && amount <= 0) {
        return createResponse(400, { error: 'Invalid debit amount' });
      }
      
      const finalIdempotencyKey = idempotencyKey || generateId();
      
      // Enforce idempotency
      const result = await enforceIdempotency(finalIdempotencyKey, async () => {
        // Get wallet
        const wallet = await dynamodb.getItem(WALLETS_TABLE, { walletId });
        if (!wallet) {
          throw new Error('Wallet not found');
        }
        
        // Check balance for debit
        if (action === 'debit' && wallet.balance < amount) {
          throw new Error('Insufficient balance');
        }
        
        // Update balance
        const updatedWallet = await updateWalletBalance(walletId, amount, action);
        
        // Create transaction
        const transaction = {
          transactionId: generateId(),
          walletId,
          userId,
          type: action,
          amount,
          description,
          balanceBefore: wallet.balance,
          balanceAfter: updatedWallet.balance,
          createdAt: getTimestamp(),
        };
        
        // Write transaction (conditional, immutable)
        const writeResult = await writeTransaction(transaction);
        if (!writeResult.success) {
          throw new Error(writeResult.error);
        }
        
        // Write audit log
        await writeAuditLog(transaction, action);
        
        // Invalidate/update cache
        await cache.del(getCacheKey(walletId));
        await cache.set(getCacheKey(walletId), updatedWallet);
        
        // Send event to SQS
        await sqs.sendMessage({
          QueueUrl: TRANSACTION_QUEUE_URL,
          MessageBody: JSON.stringify({
            transactionId: transaction.transactionId,
            walletId,
            type: action,
            amount,
            timestamp: getTimestamp(),
          }),
        }).promise();
        
        return transaction;
      });
      
      return createResponse(201, result);
    }
    
    return createResponse(404, { error: 'Not found' });
  } catch (error) {
    console.error('Transaction Service Error:', error);
    return createResponse(500, { error: error.message });
  }
};

