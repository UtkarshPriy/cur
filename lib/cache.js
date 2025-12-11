const redis = require('redis');

let client = null;

const getClient = () => {
  if (!client) {
    const redisEndpoint = process.env.REDIS_ENDPOINT;
    if (!redisEndpoint) {
      console.warn('Redis endpoint not configured');
      return null;
    }
    
    const [host, port] = redisEndpoint.split(':');
    client = redis.createClient({
      socket: {
        host: host || 'localhost',
        port: parseInt(port || '6379'),
      },
    });
    
    client.on('error', (err) => console.error('Redis Client Error', err));
    client.connect().catch(console.error);
  }
  return client;
};

const get = async (key) => {
  const redisClient = getClient();
  if (!redisClient) return null;
  
  try {
    const value = await redisClient.get(key);
    return value ? JSON.parse(value) : null;
  } catch (error) {
    console.error('Cache get error:', error);
    return null;
  }
};

const set = async (key, value, ttl = 3600) => {
  const redisClient = getClient();
  if (!redisClient) return;
  
  try {
    await redisClient.setEx(key, ttl, JSON.stringify(value));
  } catch (error) {
    console.error('Cache set error:', error);
  }
};

const del = async (key) => {
  const redisClient = getClient();
  if (!redisClient) return;
  
  try {
    await redisClient.del(key);
  } catch (error) {
    console.error('Cache delete error:', error);
  }
};

const invalidate = async (pattern) => {
  const redisClient = getClient();
  if (!redisClient) return;
  
  try {
    const keys = await redisClient.keys(pattern);
    if (keys.length > 0) {
      await redisClient.del(keys);
    }
  } catch (error) {
    console.error('Cache invalidate error:', error);
  }
};

module.exports = {
  get,
  set,
  del,
  invalidate,
};

