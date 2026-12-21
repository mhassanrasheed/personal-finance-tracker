# Personal finance tracker

A self-hosted, single-user finance platform that pulls transactions from Monzo, Monzo Flex, Starling, Barclays, Amex UK and LemFi into one ledger, categorises them, and shows where money goes each day.

Status: **Milestone 1 (foundations) in progress**. See [docs/architecture.md](docs/architecture.md).

## Requirements

- Node.js 22+
- Docker (for local Postgres)

## Getting started

```bash
cp .env.example .env          # then set SESSION_SECRET and SECRETS_MASTER_KEY (openssl rand -base64 32)
docker compose up -d db       # Postgres on localhost:5432
npm install
npm run db:setup              # create tables and default categories
npm run dev                   # open http://localhost:3000 and create your passkey
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit and integration tests (Postgres via PGlite, no Docker needed) |
| `npm run db:generate` | Generate a migration from `src/data/db/schema.ts` |
| `npm run dev` | Start the app on http://localhost:3000 |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` |
| `npm run db:seed` | Add the supported banks and default categories (safe to re-run; keeps your edits) |
| `npm run db:setup` | `db:migrate` then `db:seed` |
| `npm run import -- file.csv` | Import a Monzo, Starling, Barclays or Amex CSV export (safe to re-run) |
| `npm run import:splitwise -- file.json` | Bring a Splitwise JSON export into the loans ledger and shared bills (safe to re-run) |
| `npm run classify` | Give new transactions a type (purchase, transfer, repayment...), pair transfers between your accounts, and categorise them; `-- --redo` re-runs everything not set by hand |
| `npm run sync:due` | Sync every connected bank that is due, then exit (the app also does this by itself) |

## Connecting banks

Open **Accounts** in the app. For Starling, create a personal access token in the Starling developer portal (Personal Access) with only the read permissions listed on the page, and paste it there. It is checked with Starling, stored encrypted, and the last year of transactions is synced. Use **Sync now** to refresh and **Disconnect** to delete the stored token.

For Monzo, create a confidential OAuth client at developers.monzo.com with redirect URL `http://localhost:3000/api/connect/monzo/callback`, put its id and secret in `.env` (`MONZO_CLIENT_ID`, `MONZO_CLIENT_SECRET`), restart the app and press **Connect Monzo**. After signing in, approve access in the Monzo app and press **Finish connecting** within 5 minutes to get your full history. Accounts you imported from Monzo CSVs are taken over without duplicates.

For Barclays and American Express, run the app over HTTPS (`npm run dev:https`, which makes a locally trusted certificate with mkcert, and `APP_ORIGIN=https://localhost:3000` in `.env`), because Enable Banking only accepts https redirect URLs. Then register an application in the Enable Banking Control Panel (restricted production mode, redirect URL `https://localhost:3000/api/connect/enable-banking/callback`), save its `.pem` key in `secrets/` (git-ignored), set `ENABLE_BANKING_APP_ID` and `ENABLE_BANKING_PRIVATE_KEY_PATH` in `.env`, restart, and press **Connect Barclays** or **Connect American Express**. Your CSV history is kept; the live connection takes over from the day after your last import. Bank consent lasts up to 90 days, then you reconnect. Enable Banking's free mode only activates for banks in the EU/EEA, so for UK banks this route needs a paid plan; until then import their CSV exports.

While the app is running it syncs connected banks in the background (Monzo and Starling every 4 hours) and catches up after your laptop has been asleep. The Accounts page shows the next automatic sync. Set `BACKGROUND_SYNC=off` in `.env` to turn this off.

## Importing bank exports

Download a CSV from your bank and run `npm run import -- ~/Downloads/export.csv`. The bank is detected from the file's columns. Re-importing the same file, or a later export that overlaps an earlier one, never creates duplicates.

Keep your exports outside this folder: CSV, Excel and PDF files are git-ignored anywhere in the repository, but it's safest if they never enter it.

## Security and privacy

This repository is designed to be safe to make public. Real financial data never enters git.

- **Secrets** live only in `.env` (git-ignored); `.env.example` documents every variable with empty values.
- **Provider tokens** are stored encrypted in the database (AES-256-GCM, key only in `.env`).
- **No bank passwords, card numbers or CVVs** are ever requested or stored.
- **Real exports and statements** (CSV, Excel, PDF, OFX) are git-ignored. Test data lives only in `test/fixtures/synthetic/` and is invented.
- **Pre-commit hook** (installed by `npm install`) runs [secretlint](https://github.com/secretlint/secretlint) on staged files and `scripts/check-private-data.mjs`, which blocks sort codes, account numbers, card numbers, IBANs, keys and bank exports.
- **CI** runs [gitleaks](https://github.com/gitleaks/gitleaks) over the full git history, plus secretlint and the private-data check on every push.

Run all checks locally with `npm run check:secrets`.

## How this was built

This project is developed with AI assistance, using [Claude Code](https://claude.com/claude-code) as a pair programmer.

- **I own the product and the decisions:** requirements, provider choices, architecture, the data model, and every security and privacy rule (local hosting, read-only access, no real data in git, secret scanning).
- **Claude Code helps with** research into provider APIs, drafting the architecture, writing code and tests, and setting up tooling.
- **Every change is reviewed by me** before it is committed and pushed. Tests, type checks and the leak checks run on every commit.
