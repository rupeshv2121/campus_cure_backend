# CampusCure Backend

REST API and background job runner for **CampusCure**, built with Express 5, TypeScript, Prisma 7, and PostgreSQL (`pgvector`). Deployed as a Vercel serverless function (`api/index.ts`) with a daily Vercel Cron job.

## Tech stack

- Node.js 24.x, Express 5, TypeScript
- Prisma ORM 7 (`@prisma/adapter-pg`) + PostgreSQL (Supabase) with `pgvector`
- Auth & security: `jsonwebtoken`, `bcrypt`, `helmet`, `express-rate-limit`, `sanitize-html`, encrypted TOTP / face templates
- Integrations (optional, degrade gracefully when unconfigured): HuggingFace Inference (embeddings), Groq / Mistral (generation & vision), Supabase Storage (attachments), Resend (outbox email), Nodemailer SMTP (password reset), Web Push (VAPID), Telegram Bot API
- Testing: Vitest, Supertest

## Local setup

### Prerequisites

- Node.js 24.x and npm
- A dedicated **non-production** PostgreSQL database with the `pgvector` extension enabled

### Steps

```bash
cd campus_cure_backend
npm install
cp .env.example .env
# Edit .env and set DATABASE_URL and JWT_SECRET (min 32 chars)
npx prisma migrate deploy
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env`. `postinstall` automatically runs `prisma generate`.

## Environment variables

Only **names** are listed here — never commit `.env` or copy secret values into docs, logs, or chat. See [`.env.example`](.env.example) for full descriptions and defaults.

### Required

- `DATABASE_URL` — PostgreSQL connection string (use a dedicated dev/staging DB locally)
- `JWT_SECRET` — Signing secret, minimum 32 characters

### Core optional / deployment

- `FRONTEND_URL`, `PUBLIC_API_URL`, `NODE_ENV`
- `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL_DAYS`
- `INTERNAL_API_SECRET`, `CRON_SECRET`

### Feature integrations (all optional; app starts without them)

- **AI & embeddings:** `HF_API_TOKEN`, `HF_EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS`, `EMBEDDING_BATCH_SIZE`, `AI_ENABLED`, `GROQ_API_KEY`, `GROQ_API_KEY2`, `GROQ_MODEL`, `MISTRAL_API_KEY`, `MISTRAL_MODEL`, `GROQ_VISION_MODEL`, `MISTRAL_VISION_MODEL`, `VISION_ENABLED`, `VISION_MAX_IMAGE_BYTES`, `DRAFT_DELAY_HOURS`, `GROUNDING_SIMILARITY_THRESHOLD`, `DUPLICATE_SIMILARITY_THRESHOLD`, `INTAKE_PREFER_MODEL`
- **File storage (Supabase Storage):** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `ATTACHMENT_MAX_BYTES`, `ATTACHMENT_MAX_PER_ENTITY`, `UPLOAD_URL_TTL_SECONDS`, `DOWNLOAD_URL_TTL_SECONDS`, `ATTACHMENT_PENDING_TTL_HOURS`
- **Email (Resend outbox):** `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REDIRECT_TO`, `EMAIL_MAX_ATTEMPTS`, `EMAIL_DRAIN_BATCH_SIZE`, `NOTIFICATION_EMAILS_ENABLED`
- **Password reset email (SMTP):** `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- **MFA & face login:** `FACE_ENCRYPTION_KEY`, `FACE_MATCH_THRESHOLD`, `FACE_LIVENESS_MIN_VARIANCE`, `FACE_CHALLENGE_TTL_SECONDS`, `FACE_MAX_ATTEMPTS`, `FACE_REQUIRED_SAMPLES`, `MFA_ENCRYPTION_KEY`, `TOTP_ISSUER`, `EMAIL_LOGIN_ENABLED`
- **Notifications:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_MAX_SUBSCRIPTIONS_PER_USER`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_LINK_TTL_MINUTES`
- **SLA, DPDP & reputation:** `SLA_ENABLED`, `SLA_MULTIPLIER`, `SLA_MAX_ESCALATIONS`, `SLA_ESCALATION_COOLDOWN_HOURS`, `SLA_CONFIRMATION_REMINDER_HOURS`, `SLA_SWEEP_BATCH_SIZE`, `DPDP_POLICY_VERSION`, `RETENTION_ENABLED`, `RETENTION_NOTIFICATION_DAYS`, `RETENTION_DOUBT_VIEW_DAYS`, `RETENTION_EMAIL_SENT_DAYS`, `RETENTION_EMAIL_FAILED_DAYS`, `REPUTATION_ENABLED`, `REPUTATION_DAILY_CAP`
- **Observability & testing:** `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_ENABLED`, `SENTRY_TIMEOUT_MS`, `LOG_LEVEL`, `LOG_JSON`, `TEST_DATABASE_URL`

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Run API locally with `nodemon` + `tsx` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled `dist/index.js` |
| `npm run typecheck` | Type-check tests (`tsc -p tsconfig.test.json`) |
| `npm test` | Run Vitest suite (database tests use mocks unless `TEST_DATABASE_URL` is set) |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:db` | Test database connectivity (`src/test-db-connection.ts`) |
| `npm run prisma:generate` | Regenerate Prisma Client |
| `npm run prisma:migrate` | Run `prisma migrate dev` (local throwaway DB only) |
| `npm run prisma:studio` | Open Prisma Studio |
| `npm run audit:check` | Run repository dependency audit check |

## Migrations & test-data safety

- Check status before any change: `npx prisma migrate status`.
- Apply checked-in migrations to staging/production with `npx prisma migrate deploy` only after backup and approval. **Never** run `prisma migrate dev`, reset, or `seedDemoData.ts` against a database containing real user data.
- Utility scripts under `src/scripts/` include `reconcileCounters.ts` (report-only by default; `--apply` requires backup and owner approval), `backfillEmbeddings.ts`, `createSuperAdmin.ts`, `evalRetrieval.ts`, `evalIntake.ts`, and `calibrateDuplicateThreshold.ts`.
- **Keep email OTP disabled** (`EMAIL_LOGIN_ENABLED=false`) while `EMAIL_REDIRECT_TO` is set or no sending domain is verified in Resend.

## Deployment boundaries

- Deployed on Vercel via `api/index.ts` and `vercel.json`.
- Daily cron (`0 2 * * *`) invokes `/api/internal/cron/daily` protected by `CRON_SECRET` / `INTERNAL_API_SECRET`.
- Changing Vercel environment variables takes effect only after redeploying.

## Docs & support

- [`docs/README.md`](docs/README.md) — Spec-driven workflow and conventions
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — Feature roadmap, spec index, and current status
- [`docs/MANUAL-CHECKLIST.md`](docs/MANUAL-CHECKLIST.md) — Staging preflight, provider setup, and manual/device acceptance checks
- [`docs/FEATURE-VERIFICATION.html`](docs/FEATURE-VERIFICATION.html) — Feature-by-feature tester guide and bug tracker
- For access requests, synthetic test accounts, or operational questions, contact the project owner or open an issue in the team repository. Never post credentials or secrets.
