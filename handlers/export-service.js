const dynamodb = require('../lib/dynamodb');
const s3 = require('../lib/s3');
const { createResponse, parseEvent, generateId, getTimestamp } = require('../lib/utils');

const TRANSACTIONS_TABLE = process.env.TRANSACTIONS_TABLE;
const EXPORTS_BUCKET = process.env.EXPORTS_BUCKET;

const storeExport = async (userId, walletId, data, format = 'json') => {
  const exportKey = `exports/${userId}/${walletId}/${generateId()}.${format}`;
  
  const exportData = {
    userId,
    walletId,
    generatedAt: getTimestamp(),
    data,
  };
  
  await s3.putObject(EXPORTS_BUCKET, exportKey, exportData);
  
  return exportKey;
};

exports.handler = async (event) => {
  console.log('Export Service Event:', JSON.stringify(event, null, 2));
  
  try {
    // Handle HTTP requests
    if (event.httpMethod) {
      const { pathParameters, queryParameters, userId } = parseEvent(event);
      const method = event.httpMethod;
      
      // GET /exports/{walletId}
      if (method === 'GET' && pathParameters.proxy) {
        const walletId = pathParameters.proxy;
        const format = queryParameters.format || 'json';
        
        // Query transactions
        const transactions = await dynamodb.query(
          TRANSACTIONS_TABLE,
          'walletId = :walletId',
          { ':walletId': walletId },
          'walletId-createdAt-index'
        );
        
        // Store export
        const exportKey = await storeExport(userId, walletId, transactions, format);
        
        return createResponse(200, {
          exportKey,
          transactionCount: transactions.length,
          downloadUrl: `s3://${EXPORTS_BUCKET}/${exportKey}`,
        });
      }
      
      return createResponse(404, { error: 'Not found' });
    }
    
    // Handle SQS events
    if (event.Records) {
      for (const record of event.Records) {
        try {
          const message = JSON.parse(record.body);
          const { walletId, userId } = message;
          
          if (walletId && userId) {
            // Query transactions
            const transactions = await dynamodb.query(
              TRANSACTIONS_TABLE,
              'walletId = :walletId',
              { ':walletId': walletId },
              'walletId-createdAt-index'
            );
            
            // Store export
            await storeExport(userId, walletId, transactions);
          }
        } catch (error) {
          console.error('Export Service SQS Error:', error);
          // Message will go to DLQ if needed
        }
      }
      
      return { processed: event.Records.length };
    }
    
    return createResponse(400, { error: 'Invalid request' });
  } catch (error) {
    console.error('Export Service Error:', error);
    return createResponse(500, { error: error.message });
  }
};

