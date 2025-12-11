const dynamodb = require('./dynamodb');
const { getTimestamp } = require('./utils');

const IDEMPOTENCY_TABLE = process.env.IDEMPOTENCY_TABLE;
const IDEMPOTENCY_TTL = 24 * 60 * 60; // 24 hours in seconds

const checkIdempotency = async (idempotencyKey) => {
  try {
    const existing = await dynamodb.getItem(IDEMPOTENCY_TABLE, {
      idempotencyKey,
    });
    
    if (existing) {
      return {
        exists: true,
        response: existing.response,
      };
    }
    
    return { exists: false };
  } catch (error) {
    console.error('Idempotency check error:', error);
    return { exists: false };
  }
};

const storeIdempotency = async (idempotencyKey, response) => {
  const ttl = Math.floor(Date.now() / 1000) + IDEMPOTENCY_TTL;
  
  await dynamodb.putItem(IDEMPOTENCY_TABLE, {
    idempotencyKey,
    response,
    createdAt: getTimestamp(),
    ttl,
  });
};

const enforceIdempotency = async (idempotencyKey, handler) => {
  const check = await checkIdempotency(idempotencyKey);
  
  if (check.exists) {
    return check.response;
  }
  
  const response = await handler();
  
  await storeIdempotency(idempotencyKey, response);
  
  return response;
};

module.exports = {
  checkIdempotency,
  storeIdempotency,
  enforceIdempotency,
};

