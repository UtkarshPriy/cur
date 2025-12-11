const dynamodb = require('../lib/dynamodb');
const cache = require('../lib/cache');
const { createResponse, parseEvent, generateId, getTimestamp } = require('../lib/utils');

const WALLETS_TABLE = process.env.WALLETS_TABLE;

const getCacheKey = (walletId) => `wallet:${walletId}`;

exports.handler = async (event) => {
  console.log('Wallet Service Event:', JSON.stringify(event, null, 2));
  
  try {
    const { pathParameters, body, userId } = parseEvent(event);
    const path = event.path;
    const method = event.httpMethod;
    
    // GET /wallets/{walletId}
    if (method === 'GET' && pathParameters.proxy) {
      const walletId = pathParameters.proxy;
      
      // Cache lookup
      const cacheKey = getCacheKey(walletId);
      const cached = await cache.get(cacheKey);
      if (cached) {
        return createResponse(200, cached);
      }
      
      // Fallback on cache miss
      const wallet = await dynamodb.getItem(WALLETS_TABLE, { walletId });
      
      if (!wallet) {
        return createResponse(404, { error: 'Wallet not found' });
      }
      
      // Cache the result
      await cache.set(cacheKey, wallet);
      
      return createResponse(200, wallet);
    }
    
    // GET /wallets (list user's wallets)
    if (method === 'GET' && !pathParameters.proxy) {
      const wallets = await dynamodb.query(
        WALLETS_TABLE,
        'userId = :userId',
        { ':userId': userId },
        'userId-index'
      );
      
      return createResponse(200, { wallets });
    }
    
    // POST /wallets
    if (method === 'POST') {
      const wallet = {
        walletId: generateId(),
        userId,
        balance: 0,
        currency: body.currency || 'USD',
        ...body,
        createdAt: getTimestamp(),
        updatedAt: getTimestamp(),
      };
      
      await dynamodb.putItem(WALLETS_TABLE, wallet);
      
      // Cache the result
      await cache.set(getCacheKey(wallet.walletId), wallet);
      
      return createResponse(201, wallet);
    }
    
    // PUT /wallets/{walletId}
    if (method === 'PUT' && pathParameters.proxy) {
      const walletId = pathParameters.proxy;
      
      const existingWallet = await dynamodb.getItem(WALLETS_TABLE, { walletId });
      if (!existingWallet) {
        return createResponse(404, { error: 'Wallet not found' });
      }
      
      const updatedWallet = {
        ...existingWallet,
        ...body,
        walletId,
        updatedAt: getTimestamp(),
      };
      
      await dynamodb.putItem(WALLETS_TABLE, updatedWallet);
      
      // Invalidate cache
      await cache.del(getCacheKey(walletId));
      
      return createResponse(200, updatedWallet);
    }
    
    return createResponse(404, { error: 'Not found' });
  } catch (error) {
    console.error('Wallet Service Error:', error);
    return createResponse(500, { error: error.message });
  }
};

