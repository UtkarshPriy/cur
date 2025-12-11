const dynamodb = require('../lib/dynamodb');
const cache = require('../lib/cache');
const { createResponse, parseEvent, generateId, getTimestamp } = require('../lib/utils');

const USERS_TABLE = process.env.USERS_TABLE;

const getCacheKey = (userId) => `user:${userId}`;

exports.handler = async (event) => {
  console.log('User Service Event:', JSON.stringify(event, null, 2));
  
  try {
    const { pathParameters, body, userId: authenticatedUserId } = parseEvent(event);
    const path = event.path;
    const method = event.httpMethod;
    
    // GET /users/{userId}
    if (method === 'GET' && pathParameters.proxy) {
      const userId = pathParameters.proxy;
      
      // Cache lookup
      const cacheKey = getCacheKey(userId);
      const cached = await cache.get(cacheKey);
      if (cached) {
        return createResponse(200, cached);
      }
      
      // Fallback on cache miss
      const user = await dynamodb.getItem(USERS_TABLE, { userId });
      
      if (!user) {
        return createResponse(404, { error: 'User not found' });
      }
      
      // Cache the result
      await cache.set(cacheKey, user);
      
      return createResponse(200, user);
    }
    
    // POST /users
    if (method === 'POST') {
      const user = {
        userId: generateId(),
        ...body,
        createdAt: getTimestamp(),
        updatedAt: getTimestamp(),
      };
      
      await dynamodb.putItem(USERS_TABLE, user);
      
      // Cache the result
      await cache.set(getCacheKey(user.userId), user);
      
      return createResponse(201, user);
    }
    
    // PUT /users/{userId}
    if (method === 'PUT' && pathParameters.proxy) {
      const userId = pathParameters.proxy;
      
      const updatedUser = {
        userId,
        ...body,
        updatedAt: getTimestamp(),
      };
      
      await dynamodb.putItem(USERS_TABLE, updatedUser);
      
      // Invalidate cache
      await cache.del(getCacheKey(userId));
      
      return createResponse(200, updatedUser);
    }
    
    // DELETE /users/{userId}
    if (method === 'DELETE' && pathParameters.proxy) {
      const userId = pathParameters.proxy;
      
      // Note: DynamoDB delete requires the full key
      await dynamodb.updateItem(
        USERS_TABLE,
        { userId },
        'SET deletedAt = :deletedAt',
        { ':deletedAt': getTimestamp() }
      );
      
      // Invalidate cache
      await cache.del(getCacheKey(userId));
      
      return createResponse(200, { message: 'User deleted' });
    }
    
    return createResponse(404, { error: 'Not found' });
  } catch (error) {
    console.error('User Service Error:', error);
    return createResponse(500, { error: error.message });
  }
};

