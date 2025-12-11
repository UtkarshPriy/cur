const AWS = require('aws-sdk');
const AWSXRay = require('aws-xray-sdk-core');

// Wrap AWS SDK with X-Ray
const aws = AWSXRay.captureAWS(AWS);

const createResponse = (statusCode, body) => {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(body),
  };
};

const parseEvent = (event) => {
  const pathParameters = event.pathParameters || {};
  const queryParameters = event.queryStringParameters || {};
  const body = event.body ? JSON.parse(event.body) : {};
  const headers = event.headers || {};
  
  return {
    pathParameters,
    queryParameters,
    body,
    headers,
    userId: event.requestContext?.authorizer?.claims?.sub,
  };
};

const generateId = () => {
  return require('uuid').v4();
};

const getTimestamp = () => {
  return new Date().toISOString();
};

module.exports = {
  createResponse,
  parseEvent,
  generateId,
  getTimestamp,
};

