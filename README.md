# Personal finance tracker

A self-hosted, single-user finance platform that pulls transactions from Monzo, Monzo Flex, Starling, Barclays, Amex UK and LemFi into one ledger, categorises them, and shows where money goes each day.

Status: **Phase 2 (architecture)**. See [docs/architecture.md](docs/architecture.md).

## Requirements

- Node.js 22+
- Docker (for local Postgres)

## Getting started

```bash
cp .env.example .env          # then fill in values
docker compose up -d db       # Postgres on localhost:5432
npm install
npm run db:migrate
npm test
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit and integration tests (Postgres via PGlite, no Docker needed) |
| `npm run db:generate` | Generate a migration from `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` |

## Security and privacy

This repository is designed to be safe to make public. Real financial data never enters git.

- **Secrets** live only in `.env` (git-ignored); `.env.example` documents every variable with empty values.
- **Provider tokens** are stored encrypted in the database (AES-256-GCM, key only in `.env`).
- **No bank passwords, card numbers or CVVs** are ever requested or stored.
- **Real exports and statements** (CSV, Excel, PDF, OFX) are git-ignored. Test data lives only in `test/fixtures/synthetic/` and is invented.
- **Pre-commit hook** (installed by `npm install`) runs [secretlint](https://github.com/secretlint/secretlint) on staged files and `scripts/check-private-data.mjs`, which blocks sort codes, account numbers, card numbers, IBANs, keys and bank exports.
- **CI** runs [gitleaks](https://github.com/gitleaks/gitleaks) over the full git history, plus secretlint and the private-data check on every push.

Run all checks locally with `npm run check:secrets`.
