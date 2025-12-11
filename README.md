# Wallet Serverless Application

A serverless wallet application built with AWS Lambda, DynamoDB, S3, SQS, and ElastiCache.

## Architecture

- **API Gateway**: REST API with Cognito authentication
- **Lambda Functions**: User Service, Wallet Service, Transaction Service, Events Consumer, Export Service
- **DynamoDB**: Users, Wallets, Transactions, Idempotency Keys tables
- **S3**: Audit logs and exports storage
- **SQS**: Transaction events queue with DLQ
- **ElastiCache (Redis)**: Caching layer
- **CloudWatch**: Logging and monitoring
- **X-Ray**: Distributed tracing

## Setup

1. Install dependencies:
```bash
npm install
```

2. Configure environment variables:
```bash
cp .env.example .env
# Edit .env with your Redis endpoint
```

3. Deploy to AWS:
```bash
npm run deploy
```

4. Run locally (with serverless-offline):
```bash
npm run offline
```

## API Endpoints

- `GET/POST/PUT/DELETE /users/{userId}` - User management
- `GET/POST/PUT /wallets/{walletId}` - Wallet management
- `GET /wallets` - List user's wallets
- `POST /wallets/{id}/credit` - Credit wallet
- `POST /wallets/{id}/debit` - Debit wallet
- `GET /wallets/{id}/transactions` - Get wallet transactions
- `GET /exports/{walletId}` - Export wallet data

## Features

- Idempotency support for transactions
- Redis caching with fallback
- Audit logging to S3
- Event-driven architecture with SQS
- Conditional writes for immutable transactions
- CloudWatch alarms for monitoring
- X-Ray distributed tracing

