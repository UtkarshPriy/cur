const dynamodb = require('../lib/dynamodb');
const s3 = require('../lib/s3');
const { enforceIdempotency } = require('../lib/idempotency');
const { generateId, getTimestamp } = require('../lib/utils');

const WALLETS_TABLE = process.env.WALLETS_TABLE;
const TRANSACTIONS_TABLE = process.env.TRANSACTIONS_TABLE;
const AUDIT_BUCKET = process.env.AUDIT_BUCKET;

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
  console.log('Events Consumer Event:', JSON.stringify(event, null, 2));
  
  const results = [];
  
  for (const record of event.Records) {
    try {
      const message = JSON.parse(record.body);
      const { transactionId, walletId, type, amount, idempotencyKey } = message;
      
      const finalIdempotencyKey = idempotencyKey || transactionId;
      
      // Enforce idempotency
      await enforceIdempotency(finalIdempotencyKey, async () => {
        // Get wallet
        const wallet = await dynamodb.getItem(WALLETS_TABLE, { walletId });
        if (!wallet) {
          throw new Error('Wallet not found');
        }
        
        // Check balance for debit
        if (type === 'debit' && wallet.balance < amount) {
          throw new Error('Insufficient balance');
        }
        
        // Update balance
        const updatedWallet = await updateWalletBalance(walletId, amount, type);
        
        // Create transaction
        const transaction = {
          transactionId: transactionId || generateId(),
          walletId,
          type,
          amount,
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
        await writeAuditLog(transaction, type);
        
        return transaction;
      });
      
      results.push({ success: true, messageId: record.messageId });
    } catch (error) {
      console.error('Events Consumer Error:', error);
      results.push({ success: false, messageId: record.messageId, error: error.message });
      // Message will go to DLQ after maxReceiveCount
      throw error;
    }
  }
  
  return { processed: results.length, results };
};

