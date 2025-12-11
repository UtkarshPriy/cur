const AWS = require('aws-sdk');
const AWSXRay = require('aws-xray-sdk-core');

const aws = AWSXRay.captureAWS(AWS);

const dynamodb = new aws.DynamoDB.DocumentClient({
  region: process.env.REGION || 'us-east-1',
});

const getItem = async (tableName, key) => {
  const params = {
    TableName: tableName,
    Key: key,
  };
  
  const result = await dynamodb.get(params).promise();
  return result.Item;
};

const putItem = async (tableName, item) => {
  const params = {
    TableName: tableName,
    Item: item,
  };
  
  return await dynamodb.put(params).promise();
};

const updateItem = async (tableName, key, updateExpression, expressionAttributeValues, expressionAttributeNames = {}) => {
  const params = {
    TableName: tableName,
    Key: key,
    UpdateExpression: updateExpression,
    ExpressionAttributeValues: expressionAttributeValues,
    ExpressionAttributeNames: expressionAttributeNames,
    ReturnValues: 'ALL_NEW',
  };
  
  const result = await dynamodb.update(params).promise();
  return result.Attributes;
};

const query = async (tableName, keyConditionExpression, expressionAttributeValues, indexName = null) => {
  const params = {
    TableName: tableName,
    KeyConditionExpression: keyConditionExpression,
    ExpressionAttributeValues: expressionAttributeValues,
  };
  
  if (indexName) {
    params.IndexName = indexName;
  }
  
  const result = await dynamodb.query(params).promise();
  return result.Items;
};

const putItemConditional = async (tableName, item, conditionExpression, expressionAttributeNames = {}) => {
  const params = {
    TableName: tableName,
    Item: item,
    ConditionExpression: conditionExpression,
    ExpressionAttributeNames: expressionAttributeNames,
  };
  
  try {
    return await dynamodb.put(params).promise();
  } catch (error) {
    if (error.code === 'ConditionalCheckFailedException') {
      throw new Error('ConditionalWriteFailed');
    }
    throw error;
  }
};

module.exports = {
  getItem,
  putItem,
  updateItem,
  query,
  putItemConditional,
};

