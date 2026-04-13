# Event Reconciliation Service

A high-performance, production-leaning TypeScript backend for multi-provider event reconciliation. This service ingests events from multiple sources (e.g., Stripe, PayPal, Internal), normalizes them into a canonical format, and identifies discrepancies in transaction amounts, missing records, or duplicate entries.

## 🏗️ Architecture

The project follows a layered architecture designed for traceability and append-only history:

- **API Layer**: Built with **Fastify**, utilizing `fastify-type-provider-zod` for strict request/response validation.
- **Service Layer**: Contains core business logic for idempotent ingestion, normalization, and reconciliation.
- **Data Layer**: Uses **Prisma 7** with PostgreSQL (or SQLite for local testing) via driver adapters.
- **Validation Layer**: Powered by **Zod** for schema-first development and type safety across the stack.

### Data Flow

1. **Ingest**: Raw payloads from providers are received via the `/api/ingest` endpoint.
2. **Persist**: The raw payload is saved as an immutable `ExternalEvent`.
3. **Normalize**: The raw payload is transformed into a canonical `Transaction` record using provider-specific logic.
4. **Reconcile**: A reconciliation run compares `Transaction` records across sources (grouped by a common `reference`) and generates `Discrepancy` records for any mismatches.

## ⚖️ Tradeoffs & Key Decisions

- **Append-Only History**: We favor immutability. Raw events and normalized transactions are never deleted or updated in place (except for status changes), ensuring a full audit trail.
- **Idempotency**: Ingestion is keyed by a unique `externalId` provided by the source. This prevents duplicate processing even if the same event is sent multiple times by the provider.
- **Relational Integrity**: Using Prisma with PostgreSQL ensures that links between raw events, transactions, and discrepancies are maintained with strict foreign keys.
- **Driver Adapters**: We use Prisma 7's new adapter system, which decouples the database driver from the Prisma engine, improving flexibility and reducing binary size.

## ⚠️ Failure Modes & Resiliency

- **Database Downtime**: If the database is unreachable, ingestion will fail with a 500 error. Since the service is stateless, it relies on the provider's retry mechanism (webhooks) to redeliver events.
- **Normalization Errors**: If a payload doesn't match the expected Zod schema for a provider (e.g., Stripe's structure changes), the ingestion is rejected early with a 400 Bad Request, preventing corrupt data from entering the system.
- **Missing Provider Records**: The reconciliation job specifically flags cases where an `INTERNAL` record exists but no corresponding record from `STRIPE` or `PAYPAL` is found after a certain period.
- **Amount Mismatches**: Transactions are flagged with a `HIGH` severity discrepancy if the normalized amounts do not match exactly across sources for the same reference.

## 🚀 How to Run Locally

### Prerequisites
- Node.js (v18+)
- Docker (for PostgreSQL)

### Setup
1. **Clone and Install**:
   ```bash
   npm install
   ```
2. **Environment Variables**:
   Create a `.env` file (or use the provided one):
   ```env
   DATABASE_URL="postgresql://postgres:password@localhost:5432/event_reconciler?schema=public"
   ```
3. **Start Database**:
   ```bash
   docker-compose up -d
   ```
4. **Run Migrations**:
   ```bash
   npx prisma db push
   ```
5. **Start Dev Server**:
   ```bash
   npm run dev
   ```

### Running Tests
```bash
npm test
```

## 🤖 Note
This project was fully created with **Junie** prompts, demonstrating an AI-native approach to building robust, production-leaning backend services.

---
*Co-authored-by: Junie <junie@jetbrains.com>*
