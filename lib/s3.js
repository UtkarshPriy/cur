const AWS = require('aws-sdk');
const AWSXRay = require('aws-xray-sdk-core');

const aws = AWSXRay.captureAWS(AWS);

const s3 = new aws.S3({
  region: process.env.REGION || 'us-east-1',
});

const putObject = async (bucket, key, body, contentType = 'application/json') => {
  const params = {
    Bucket: bucket,
    Key: key,
    Body: typeof body === 'string' ? body : JSON.stringify(body),
    ContentType: contentType,
  };
  
  return await s3.putObject(params).promise();
};

const getObject = async (bucket, key) => {
  const params = {
    Bucket: bucket,
    Key: key,
  };
  
  const result = await s3.getObject(params).promise();
  return result.Body.toString();
};

module.exports = {
  putObject,
  getObject,
};

