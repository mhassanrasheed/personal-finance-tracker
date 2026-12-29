# Architecture (Phase 2)

Status: draft for review. Decisions from Phase 1 (15 Dec 2026):

- Runs locally on the owner's laptop (Postgres plus the Next.js app, which also runs background syncs).
- Monzo: Monzo Developer API. Starling: Personal Access Token.
- Barclays and Amex: Enable Banking restricted mode (free, own accounts). CSV import is the fallback. No paid aggregator.
- LemFi: detect the bank debit automatically, then complete the details in a short form (Excel statement import is optional).
- AI: an AI assistant categorises transactions through export/import files. An API-based categoriser can be added later behind the same interface.

## 1. Components

```
providers ──► sync worker ──► Postgres ledger ◄── Next.js web app ◄── you
(adapters)    (pg-boss jobs)   (single source        (dashboard, review,
                               of truth)              imports, settings)
                    │
                    └─► categoriser: rules → (AI review export/import | AI API later)
```

- **Web app** (Next.js, App Router): UI and server actions. It only reads and writes the ledger. Long work is never done in a request; it queues a job.
- **Worker** (Node process, pg-boss): runs syncs, imports, classification, transfer matching, recurring detection and alerts.
- **Postgres**: the ledger plus the pg-boss job tables. Nothing else is needed (no Redis).
- **Secret store**: provider tokens encrypted with AES-256-GCM. The master key is in `.env` (`SECRETS_MASTER_KEY`), never in the database. `connections.secret_ref` points at the ciphertext row.

## 2. Layers and folder structure

The code is split into layers. Each layer may only depend on the layers to its right:

```
app  ->  features  ->  data  ->  domain
                  \->  components
```

| Layer | Folder | What lives there | May import |
| --- | --- | --- | --- |
| Domain | `src/domain/` | Business vocabulary and rules: value lists (kinds, statuses), entities, pure functions (spending rules, transfer matching, fingerprints), use cases, and **ports** (interfaces such as `ReferenceDataRepository` and `ProviderAdapter`) | Only itself, plus `zod`. No database, framework, network or Node APIs |
| Data | `src/data/` | Everything that touches the outside world: Drizzle schema and client, repository implementations of the domain ports, provider adapters (Monzo, Starling, Enable Banking), file importers, token encryption | Domain |
| Components | `src/components/` | Shared presentational UI (`ui/`) and the app frame (`layout/`) | Domain (types only) |
| Features | `src/features/<name>/` | One module per screen: its components, server actions and queries that wire domain use cases to data repositories | Domain, data, components, and other features through their `index.ts` |
| App | `src/app/` | Next.js routes only: each page sets metadata and renders one feature page | Features, components |

```
personal-finance-tracker/
├── docs/                          architecture, setup, provider notes
├── drizzle/                       generated SQL migrations (committed)
├── scripts/                       db-migrate, db-seed, private-data check
├── src/
│   ├── domain/
│   │   ├── model/values.ts        closed value lists (kinds, statuses, account types) and their types
│   │   ├── transactions/          spending/neutral/income kinds; later fingerprint, transfer matching
│   │   ├── reference-data/        supported institutions, default categories, seed use case + port
│   │   ├── categorisation/        AI review file format; later rules engine, merchant cleaning
│   │   └── ports/                 interfaces the data layer implements (e.g. provider-adapter.ts)
│   ├── data/
│   │   ├── db/                    schema.ts (Postgres enums built from domain values), client.ts
│   │   ├── repositories/          Drizzle implementations of domain ports
│   │   ├── providers/             monzo/, starling/, enable-banking/ (Milestone 2)
│   │   ├── importers/             barclays-csv, amex-csv, monzo-csv, starling-csv, lemfi-xlsx
│   │   └── encryption/            token encryption (AES-256-GCM credential store)
│   ├── features/                  overview/, transactions/, accounts/, import/ ...
│   │   └── <feature>/             components/, server/ (actions, queries), index.ts (public API)
│   ├── components/
│   │   ├── layout/                app shell, sidebar navigation, theme
│   │   └── ui/                    shared pieces (Button, Field, Card, Notice, PageHeader, ...)
│   └── app/                       thin Next.js routes
└── test/
    ├── domain/                    pure unit tests with fake repositories (no database)
    ├── data/                      repository tests on real Postgres (PGlite, in memory)
    └── architecture/              fails if a layer or module rule is broken
```

### Rules

- **Dependencies point inwards.** Domain knows nothing about Postgres, Drizzle, Next.js or React. When the domain needs storage or a bank, it declares an interface (a port) and the data layer implements it. Example: the Postgres enums in `data/db/schema.ts` are built from the lists in `domain/model/values.ts`, never the reverse.
- **Wiring happens at the edge.** Features (server actions, queries) and scripts create the concrete repository and pass it to a domain use case, e.g. `seedReferenceData(new DrizzleReferenceDataRepository(db))`.
- **Routes are thin.** A file in `src/app` only sets metadata and renders a page from `@/features/<name>`.
- **Each feature has a public API.** Other code imports from `src/features/<name>/index.ts`, never a feature's internal files.
- **Adding a screen** means a new folder in `features/`, a one-line route in `app/`, and one entry in `components/layout/nav-items.ts`.
- **Colours are roles.** `src/app/globals.css` defines them once for light and dark (`bg-surface`, `text-muted`, `text-accent`, ...). Screens use those and the pieces in `components/ui`, not raw palette colours. Lists that read like a passbook (a strip with a day or year and its total, then rows) use `LedgerSection` and `LedgerRow`; breakdown bars use `ShareRow`; a page's one big number uses `LeadFigure`.
- **Tests follow the layers.** Domain logic is tested exhaustively with fakes; repositories are tested against a real Postgres engine; adapters against recorded provider responses.
- `test/architecture/modules.test.ts` checks all of the above on every test run.

## 3. Data model

The schema is in `src/data/db/schema.ts`; the SQL is in `drizzle/0000_init.sql`. Key decisions:

| Decision | Why |
| --- | --- |
| Money as integer pence (`bigint`) plus currency code | No rounding errors |
| Signed amounts: negative = out | One column, simple sums |
| `raw_transactions` keeps every provider payload | Re-normalise later without re-fetching (Monzo only gives full history once) |
| Unique `(account_id, external_id)` on transactions | Re-syncing is idempotent: upsert, never insert twice |
| `local_date` (Europe/London) stored on each row | "Today's spending" is a cheap indexed query and is correct around midnight and BST changes |
| `kind` separate from `category` | Kind decides whether it is spending at all; category says what it was spent on |
| `transaction_links` for both legs of a move | Transfers and repayments are explicit and reviewable, never hidden by guesswork in a query |
| Nothing hard-deleted | Pending rows are superseded and reversals are flagged, so history is preserved |

### Transaction kinds

| Kind | Counts as spending? | Typical source |
| --- | --- | --- |
| card_purchase, direct_debit, standing_order, bank_transfer_out, fee, interest_charged | Yes | All accounts |
| cash_withdrawal | Yes, shown as cash | ATM |
| refund | Reduces spending in the original category | Merchant refunds |
| income, interest_earned | Income | Salary into Barclays |
| internal_transfer, savings_transfer | No | Moves between your accounts, pots, spaces |
| card_repayment, flex_repayment | No (debt repayment) | Paying Amex or Monzo Flex |
| remittance | No, its own section | Payments to LemFi, and money back from it (taken off) |

Daily view groups spending kinds by `payment_method` (debit card, credit card, Flex, cash) and lists the non-spending movements separately, so you can see them without double counting.

## 4. Ingestion pipeline (idempotent)

Live connections go through one sync engine: `syncConnection` in `src/domain/sync`, with storage behind the `SyncRepository` port (`src/data/sync`). Adapters only fetch; the engine owns storage and idempotency. For each connection, each sync:

1. **Credentials**: decrypt the stored token for this run only, refreshing it first if it expires within 5 minutes (the new token is re-encrypted in place).
2. **Accounts and balances**: upsert accounts by `(connection_id, external_id)` (names the person changed are kept), and store a balance snapshot.
3. **Fetch** each account's transactions from the last success minus 7 days (a year back on the first sync), so late-settling and pending changes are picked up. With something still pending in an account, its window reaches back to a day before the oldest pending row, up to 89 days, so a hold released or settled at another amount weeks later is seen.
4. **Normalise**: drop £0 rows, compute the UK `local_date` (booking date if given), clean the description (merchant name preferred), and build a dedup key for providers without ids.
5. **Upsert** raw rows and transactions by `(account_id, external_id)`. Rows without a provider id get `external_id = "hash:" + sha256(status, date, amount, normalised description, occurrence index)`. Existing rows are only rewritten when a provider fact changed (status, amount, dates, description), and category, kind, notes and review state are never touched.
6. **Pending to booked**: Monzo and Starling keep one id, so step 5 simply updates the row. When a pending row vanishes and a booked row with a new id and the same amount appears within 7 days (common with Open Banking), the pending row gets `superseded_by_id` and drops out of lists and totals. One with no such match becomes `reversed` and stops counting too; if it settled later or for another amount under a new id, the new row counts instead. A missing row only means settled or released where the provider's answer is complete: each adapter returns `completeFrom` with its transactions (Monzo and Open Banking serve about 90 days; null when there were more pages than we read), and rows from before it are left as they are. A read cut short by a rate limit or an error settles and drops nothing.
7. **Reversals**: a pending row inside the fetch window that the provider no longer returns, with no settled match, becomes `reversed` (a released authorisation) and is hidden.
8. **Outcome**: each run writes a `sync_runs` row with counts. Expired consent marks the connection `needs_reauth`; other errors keep only the error type, never the provider's message, because it can echo request details.
9. **Cross-source duplicates** (planned): when a CSV import overlaps live sync for the same account, the `fingerprint` will be used to skip the import row.
10. **Post-process** after every sync and import (`src/features/post-processing`): classify kind (built), then match transfers and categorise. Recurring payments are found when you open their page.

### Kind classification (Milestone 3)

Code: `src/domain/classification` (rules) and `src/data/classification` (reads each provider's type codes from the stored raw payload: Monzo `scheme`, Starling `source`, Barclays `Subcategory`, Monzo/Starling CSV `Type`; Amex has none). Each new row gets a kind and payment method with `kind_source = rule`; a kind set by hand (`user`) is never changed. In order, first match wins:

1. Pots and spaces → `savings_transfer`. Monzo Flex movements → `flex_repayment` (out of the current account, into the Flex account).
2. Credit card and Flex accounts: money out → `card_purchase`; money in → `card_repayment` when it reads "payment received"/"thank you", otherwise `refund`.
3. Current account: LemFi → `remittance`, money out and money back alike. Other money out: American Express/Amex → `card_repayment`; cash → `cash_withdrawal`; card → `card_purchase`; to Monzo/Starling/Barclays or a provider "transfers" category → `internal_transfer`; then direct debit, standing order, or other payments (`bank_transfer_out`).
4. Current account, other money in: card → `refund`; own banks or "transfers" → `internal_transfer`; "salary", provider "income" or a bank credit → `income`.
5. Anything else stays `other` ("Unsorted").

**Unsorted rows follow their category.** Some rows come without a usable type (Barclays "Bill Payment" and "Funds Transfer"). Totals go by kind, so such a row filed under a spending category would count for nothing. Whenever categories are worked out or changed (by hand, by a shop rule, by an AI review answer, or after a sync), `settleKinds` gives rows whose kind is still `other` the one their category implies (`kindFromCategory` in `src/domain/transactions`): spending is a `bank_transfer_out` going out and a `refund` coming in; Income is `income` coming in; transfers, savings, card and Flex repayments and money sent abroad get their own kinds; Loans and investing stay `other`, as they are neither spending nor income. A row only waiting in Other says nothing yet and stays `other`. These kinds are stored with `kind_source = default`, so they follow the category when it changes, are never evidence for transfer pairing, and never replace a kind the bank's data, a rule or you decided. Rows filed before this existed are put right by the next sync or import.

`npm run classify -- --redo` re-runs the rules after they change. Pair matching (next batch) confirms the other leg of transfers.

### CSV imports (Milestone 1)

Code: `src/data/importers/` (formats, reader, repository) and `src/domain/importing/` (money and date parsing, dedup keys, the `importStatement` use case).

| Bank | Detected by these columns | Notes |
| --- | --- | --- |
| Monzo | Transaction ID, Date, Time, Type, Name, Amount, Currency | Uses Monzo's own ids. Keeps the foreign amount for spending abroad |
| Starling | Date, Counter Party, Reference, Type, Amount (GBP) | Uses the running balance to tell identical rows apart |
| Barclays | Date, Account, Amount, Memo | The Account column (sort code and number) is dropped and never stored |
| American Express | Date, Description, Amount | Amex shows purchases as positive; they are stored as money out. Card member and address columns are dropped |

- **Format detection** is by column names, so column order doesn't matter. An unknown layout is refused with a message listing the columns found; nothing is imported.
- **Idempotent twice over:** the same file (by sha256) is recognised and ignored, and rows already stored from an overlapping export are skipped by `(account_id, external_id)`.
- **Amounts** are parsed as text into pence, never via floating point. Dates are read day-first (UK); Monzo times are converted from UK time to UTC, so BST is handled.
- **The Import page** takes one file, dropped or picked. `importFileProblem` (`src/domain/importing/file.ts`) checks its name and size in the browser and again on the server. After an import it shows the format and account the file was taken for, and how many rows were new, already stored or unreadable.
- **Unreadable rows** are reported by line number and reason only, never with the row's contents.
- Each bank's imports go into one "file import" account per bank for now. Merging those with live connections (step 7 above) comes with Milestone 2.
- Column names were checked against public descriptions of each bank's export, not real files. If your own export is refused, the error message lists its columns so the format can be adjusted.

## 5. Transfer and repayment detection

**Built (Milestone 3, batch 2):** `src/domain/transfers` pairs money leaving one of your accounts with the same amount, in the same currency, arriving in a different account within 3 days. Only transfer-like kinds take part (payments, standing orders, repayments, internal transfers, income and unsorted rows; never purchases, bills or refunds). Score: 0.85 same day, 0.8 one day, 0.7 two days, 0.6 three days, plus 0.1 for each leg already typed as a transfer or repayment; pairs under 0.7 are not made. A pair also needs evidence (next paragraph). Best pairs win, each row is used once, and when two candidates tie for a row neither is linked. The link type and both legs' kind come from the receiving account: credit card → `card_repayment`, Flex → `flex_repayment`, otherwise `internal_transfer`. Links are stored in `transaction_links` (`source = rule`, with the score); kinds set by hand are never changed, and the kind rules skip linked rows. It runs over all unlinked rows after every sync and import. The Transactions list shows "to/from <account>" on linked rows.

**Evidence:** equal amounts days apart happen by chance (£50 to a friend, £50 from someone else), so amount and date never pair two rows on their own. Each side is read (`src/domain/transfers/evidence.ts`) as one of:

- *yours*: typed as a transfer or repayment from the bank's data, on the Flex account, filed by you under transfers, savings or repayments, or naming you. Your name isn't stored anywhere: it is learned from the counterparties of payments the bank's data marked as transfers (words on at least 2 of them and a fifth of them; two such words are needed);
- *someone else's*: naming a person from the Loans page or Splitwise, a well-known shop, an investment platform, a payee your shop rules or an AI review answer file elsewhere, or, once your name is known, any other named counterparty;
- *neither*.

Two sides that are yours pair. One pairs with a side that says nothing, but not with someone else's. Otherwise the pair is only suggested. A row you filed under any other category, or whose type you set, is never paired automatically. Pairs made before this rule are left as they are.

**Undo and "no":** the Review page lists automatic pairs under "Paired automatically", least certain first. Undo removes the link, hands both rows back to be classified and categorised (what you set by hand stays), and remembers the pair in `transfer_rejections` (migration 0013) so it is neither made nor suggested again. "Not a transfer" on a suggestion remembers the same. "Link after all" links the pair by hand and forgets the no.

Notes from the original design:

1. **Own-account counterparty** (planned): use the sort code and last 4 digits of your other accounts as evidence too.
2. **Pair matching**: as built above.
3. **Credit card repayments**: an outflow to "AMERICAN EXPRESS" / "AMEX" from a current account, paired with an inflow on the Amex account, becomes `card_repayment` on both legs. If the Amex leg is not visible (Amex not connected), the outflow alone is still `card_repayment` by rule.
4. **Monzo Flex repayments**: Flex repayments come out of the Monzo current account; they are matched by Monzo's own transaction metadata and description and become `flex_repayment`. Flex purchases are counted once, at purchase time.
5. **Savings**: Monzo pot and Starling space movements are `savings_transfer`.
6. **Remittances**: outflows to LemFi (counterparty or rule) become `remittance` and create a `remittances` row waiting for details (PKR, rate, fee, recipient, purpose).

Every link can be broken by you on the Review page, and a broken automatic link isn't made again.

## 6. Categorisation engine

**Built (Milestone 3, batch 3):** `src/domain/categorisation` (pure `categorise` and the `categoriseTransactions` use case) with storage in `src/data/categorisation`. It runs after kind classification and transfer pairing, on rows with no category. Rows categorised by you (`user`) or by AI review are never touched. For each row, the first answer wins:

1. **Your rules** (`category_rules`, enabled, lowest priority first): match on merchant, description contains, description regex or counterparty, optionally narrowed by account, amount range and direction. A rule can also set the kind (never over a kind you set by hand). Hits are counted.
2. **Kind**: transfers → Transfers between my accounts, repayments → Credit card and Flex repayments, savings → Savings and investments, remittances → International transfers, income → Income (Salary when the text says salary/payroll/wages), cash → Cash, fees and interest → Fees and interest.
3. **Merchant memory**: each row gets a merchant by a normalised key ("TESCO STORES 3291 LONDON" → `tesco`). A merchant's usual category is learned once you or AI review have used one category for it at least 3 times and in two thirds of cases; a default set on the merchant wins.
4. **Well-known UK merchants** (supermarkets, coffee chains, delivery apps, TfL and rail, fuel, streaming, phone and energy companies...).
5. **The bank's category**: Monzo and Starling codes mapped to ours (Monzo "general" and Starling "PAYMENTS" are too vague and skipped).
6. **Otherwise** "Other", with `needs_review = true` (these go to the AI review export).

Then payments behind Splitwise settle-ups are filed under Loans (see Loans), and rows with no type of their own get one from their category (see Kind classification). When transfer pairing changes a row's kind, its automatic category is cleared so it is worked out again. `npm run classify -- --redo` re-runs everything automatic.

**Categories and rules (built):** `/categories` lists every category with its payments. You can add one, on its own (it counts as spending and can have a budget) or inside a top-level spending category or Income, and rename any spending category and any you added. Code goes by the slug, which never changes; yours start with `own-` so they can't meet one of the app's, now or later. Names are unique across the list, as Trips shows a subcategory without its parent. The app's own transfers, loans, savings and income categories keep their names and take no new subcategories, because other pages work from that fixed set. Only categories you added can be deleted, once nothing is inside them: payments, rules and learned shops move to the category you pick, still marked as chosen by whoever chose them, and a budget goes.

`/categories/rules` lists every rule under who made it (you, an AI review file, or learned from LemFi), with its conditions and the payments it files now, which link to `/transactions?rule=<id>`. Deleting a rule hands those payments back: their category is cleared, and so is a type the rule set (unless the payment is linked to a transfer or a remittance), then the classifier and categoriser run. Your shop rule's copy on the merchant (its default category) goes too, or it would keep filing the same way. Categories chosen by hand or by AI review stay, and so does a usual category learned from them. The learned LemFi rule is turned off instead, as the next statement would teach a deleted one again.

On Transactions, "edit" on a payment says what filed it (`explainFiling`). Only rules are stored by id; for the other steps it is worked out from the saved category, source and type, in the categoriser's order. Logic: `src/domain/categories`, `src/domain/categorisation/{rules,explain}.ts`; storage: `src/data/categories`, `src/data/categorisation/drizzle-rule-repository.ts`; pages: `src/features/categories`.

**Review page (Milestone 3, batch 4a):** `/review` puts categorising first, then the review file, then possible repayments, possible transfers and transfers with no other side. It lists every `needs_review` row, grouped by merchant (rows with no merchant stand alone), biggest groups first. One choice of category, and optionally type, files the whole group as your own (`user`). With "Every payment to this shop" ticked, it also saves one user rule for that merchant (priority 10, ahead of built-in and learned rules), sets the merchant's default category, and re-runs the categoriser with redo so the shop's other automatic rows follow. Logic: `src/domain/review`; storage: `src/data/review`; page: `src/features/review`.

**AI review files (Milestone 3, batch 4b):** the Review page has "Download file", which exports up to 400 of the newest `needs_review` rows (dates, amounts, account names, descriptions, the bank's category and the type; never account numbers) to a JSON file in the shape of `src/domain/categorisation/ai-review-format.ts`. The file carries its own instructions and the allowed category slugs, so the assistant only needs to be asked to "categorise this file". "Import answer" reads the assistant's result file (a code fence around it is fine): each answer files the row as `ai_review` (rows you filed by hand are skipped, as are unknown ids and categories); answers below 0.8 confidence are applied but stay on the Review page and aren't exported again. For confident answers with `createRule`, one shop rule is saved per merchant (`source = ai_review`, priority 50, after your own rules at 10; never when you have your own rule for that shop, and not when the file answered the same shop two ways), then the categoriser re-runs so the shop's other automatic rows follow. Insights from the file are shown after the import, not stored. Logic: `src/domain/categorisation/ai-review.ts`; storage: `src/data/review/drizzle-ai-review-repository.ts`; UI and the `/api/review/export` download: `src/features/review`. An API-based categoriser can later use the same request and response shapes.

**Linking transfers by hand (Milestone 3, batch 4c):** the Review page lists transfers between your accounts (internal, savings, card and Flex repayments) that have no other side, newest first. Each shows up to 3 likely partners: the same amount the other way, in another account, within 10 days, closest first. "Link" saves the pair as yours (`transaction_links.source = user`, confidence 1), types both rows by the receiving account (Flex, credit card, savings, or internal) as your choice, and re-files their categories. "Other side isn't tracked here" saves a one-sided link (no `to_transaction_id`) so the row stops asking. Links you made can be undone from "Links you made"; both rows then come back to the list, and the automatic matcher still leaves them alone because their type is yours. "Possible transfers" lists pairs that fit on amount and date without evidence, or that tie, leaving out rows already typed as transfers (they are in the list above). Automatic pairs are undone from "Paired automatically" (see Transfer and repayment detection). Logic: `src/domain/transfers/suggest.ts` and `src/domain/transfers/manual.ts`; storage: `src/data/transfers/drizzle-manual-transfer-repository.ts`; UI: `src/features/transfers`.

### Remittances

**Built (Milestone 3, batch 5):** `/remittances` records money sent home through LemFi, which has no API. LemFi payments from your accounts (kind `remittance`, never counted as spending) with no record yet are listed as "waiting for details", each with a short form filled in with the date and amount: add the fee, the rupees received and, optionally, the recipient, purpose and LemFi reference. "You paid" is what left your account; the converted amount is that less the fee. A transfer added by hand is linked to a waiting LemFi payment of the same total within 3 days when exactly one fits. The page leads with what you sent this year (fees included) against last year up to the same day. Below are one table of totals (sent, fees, rupees received, rate after fees) split by purpose, year or month (`?by=`), the history under each year (the latest 12 transfers until you ask for all, `?history=all`; deleting one leaves its bank payment), then the ways to add transfers. Dates are stored as noon UK time. Logic: `src/domain/remittances`; storage: `src/data/remittances`; UI: `src/features/remittances`. The rupees received are optional.

**LemFi statement import (Milestone 3, batch 6):** the page also takes LemFi's account statement (GBP account, CSV: Date, Description, Details, Money out, Money in, Balance). LemFi shows a transfer as two rows: a top-up from your bank ("Received from ...", details "Via BANK *1234") and the money sent ("Sent money to NAME"). The reader (`src/data/importers/lemfi-statement-reader.ts`) keeps only the time, amount, the bank named on top-ups and the recipient's name; balances and recipients' account details are dropped. The import (`importLemfiStatement`):

1. records every transfer sent, with a reference built from its time and amount, so importing the same or an overlapping statement adds nothing twice; a transfer already entered by hand (same pounds, within a day) is skipped;
2. pairs each transfer with its top-up (same amount, within 24 hours) and looks for the bank payment behind it: same amount, from 3 days before to 1 day after, on the bank LemFi names (account digits when known); moves between your own accounts are a last resort, and a tie means no match;
3. marks a matched payment as a `remittance` filed under International transfers (a kind you set by hand stays);
4. learns the payee your bank uses for LemFi: when at least 3 payments to one merchant are matched and they are at least 60% of its payments since, a rule (priority 40, after your own rules) files later payments to it as LemFi transfers, so they are picked up from the bank before the next statement.

LemFi's statement doesn't show rupees received or the fee, so those stay empty unless you add them.

**Entering rupees and fees, and editing (built):** `/remittances/rupees` lists every transfer that arrived with no rupees entered, newest first, on one form: type the rupees (and the fee, if there was one), see the rate as you type, and save them all together. Rows left empty stay on the list, and one bad row stops the whole save and says why. Edit on a transfer changes one that is already recorded. What you paid never moves when a fee is added: the fee comes out of it, so the converted amount is what drops. On a transfer from a statement only the rupees and fee can change; its date, amount, name and reference are LemFi's, which is what makes importing the statement again safe. One added by hand can change in full, except the amount once a bank payment is linked; without a link it is matched again after an edit. Links, purposes and notes stay. Rupees that work out below Rs 100 or above Rs 1,000 to £1 are refused as a slip. Logic: `src/domain/remittances/edit.ts`.

**Money that comes back.** A payment into a current account that names LemFi is a `remittance` too, with a positive amount: it comes off money sent abroad in the period it arrives, on every page (`sentAbroadOf` in `src/domain/dashboard`, used by the Overview, Savings, Tax year and figures; `refunds()` for Remittances), and is never income, a shop refund or half of a transfer between your accounts. Money in under another name counts the same once you file it under International transfers. After categorising, `tieRefunds` (`src/domain/remittances/refunds.ts`) ties each refund to the one transfer of exactly that amount (fee included) sent in the 30 days before it. Two transfers or two refunds that fit, or part of an amount, are taken off the total but not tied. A tied transfer gets the status `refunded`, and the refund is filed where the transfer's bank payment is (by purpose when it has none) unless you chose a category, so the two cancel out in the same figure; Remittances goes by the transfer's purpose. A returned loan isn't lent any more. Totals only ever use the money that came back, never the status, so nothing is taken off twice; the status leaves the transfer out of rates, rupees received, recipients and biggest transfers. If the refund goes away, so does the status. A refund LemFi keeps in its own wallet doesn't show at your bank, and the statement import ignores rows it doesn't know, so that one isn't counted.

**Purposes (Milestone 3, batch 7):** every transfer has a purpose: Home expenses, Investment, Friends, Loans, Gifts, Charity or Other (Other also means not sorted yet). You can change it on the Remittances page for one transfer or for every transfer to the same person (names compared ignoring case). Transfers imported later take the purpose of your latest transfer to the same person. A transfer's bank payment is filed under the matching child of International transfers (Other stays on the parent), and a purpose you chose counts as a category set by you, so re-running the categoriser leaves it alone. Migration 0005 renames the old purposes (family → home, savings → investment) and their categories; 0006 adds Charity. `npm run db:seed` adds the Friends, Loans and Charity categories, plus a Charity and donations spending category (Monzo's "charity" category maps to it).

### Transactions list

`/transactions` lists every account's transactions, 50 to a page, under a heading for each day with that day's total (money in less money out, so a move between two of your accounts cancels out). The total covers every matching row of the day, even when the day runs on to another page. Sorted by category or amount it is one plain list with dates. Search, account, category and month are always shown; type, direction and sort are under "More filters". All of them live in the URL. A row's category can be changed in place, and a note written on it (up to 500 characters; search finds it, Loans shows it, and it never goes in the AI review file). A note on a pending payment moves to its booked row when the bank gives that a new id. Logic: `src/domain/transactions/listing.ts`; storage: `src/data/repositories/drizzle-transaction-query-repository.ts`; page: `src/features/transactions`.

### Overview dashboard

**Built (Milestone 3):** the Overview page (`/`) shows a day, week (Monday to Sunday) or month, today's by default, with arrows to step back and forward (`?period=day|week|month&at=YYYY-MM-DD`). Spending counts the spending kinds (purchases, direct debits, payments, cash, fees, interest) less refunds, and never a row filed under a non-spending category (transfers, savings, repayments, international transfers), so a transfer the classifier missed but you filed as a transfer is left out. The page shows:

- what you spent, compared with the period before; while a period is still running, with the period before up to the same day (1 to 19 November against 1 to 19 December);
- money in (income and interest) and money sent abroad (remittances);
- a bar per period for the last 12 months, 12 weeks or 14 days, each opening that period, with the running one striped, and the same figures as a table;
- spending by top-level category (children roll up), each linking to its transactions for that month, adding up to the total spent (refunds in categories that came out at zero or less get a line of their own);
- for a month with budgets set, the total spent against the total budgeted, how many budgets are over or near, and each budgeted category's limit and status (worked out by the budgets module; a day or week only links to Budgets);
- the period's 5 biggest payments;
- a reminder linking to Review while transactions still need a category;
- a notice, only when something is wrong, naming each bank whose data has stopped and how far it goes, with a link to Accounts or Import (`dataGaps` in `src/domain/connections`). A connection is listed when it needs reconnecting, when its syncs have failed for 24 hours, or when nothing has synced for 72 hours (a laptop asleep over a weekend is normal). A file account is listed when the days shown run more than 7 days past its last payment or last import, whichever is later: files don't say which days they cover, so importing a card you rarely use keeps it quiet. When such an account lacks data for the period, the comparison with the period before says it may be incomplete. The notice also says when the last post-processing run failed (kept in memory until one works).

Money in counts income and interest, but not money filed under a category that isn't income, such as a friend paying back a loan (Loans › Paid back to you).

Hidden accounts, reversed rows and rows replaced by a newer copy are left out. Logic: `src/domain/dashboard`; storage: `src/data/dashboard`; page: `src/features/overview`.

### Budgets

`/budgets` compares each top-level spending category with a monthly limit, for this month or an earlier one (`?month=YYYY-MM`). Spending is counted exactly as on the Overview (same rows, refunds taken off, children rolled up, non-spending categories left out). Limits are typed in pounds, optional, and apply to every month, past ones included: changing one changes how earlier months look too. They are stored in `budgets` with an empty `month`; a row for one particular month is allowed by the table but not used yet.

- **Status:** "over" once spending passes the limit; "near" from 80% of it, or when ahead of pace; otherwise "under".
- **Pace:** for the month in progress, the limit spread evenly over its days, today included. Spending counts as ahead once it is past that by more than 10% of the limit, so one shop on the 1st isn't flagged.
- **Totals** add up the categories with a limit. Spending in the other categories, or in none, is shown as "Not budgeted".

Logic: `src/domain/budgets` (it reads spending through the dashboard's port); storage: `src/data/budgets`; page: `src/features/budgets`.

### Loans

Loans in the UK have their own category, Loans (not spending), with Money you lent, Paid back to you, Money you borrowed and Paying back a loan, so lending or repaying never shows as spending or income. Loans sent home through LemFi are a remittance purpose (International transfers › Loans).

**Ledger (built):** `/loans` shows what you are owed less what you owe, then each person; `/loans/<person>` shows their entries with a running balance. Entries come from four places and are worked out on each visit:

- **Bank payments** filed under Loans or its children (pounds only; reversed and replaced rows left out). The direction of the money decides whether it was given or paid back; the category only says whose loan it is (Money you borrowed and Paying back a loan are yours, the rest theirs). One rule often files everything to and from a person under one category, so the category alone can't be trusted for this.
- **Transfers home** with the purpose Loans, without the fee, unless they failed or were refunded. They count as lending unless marked "You paid them back" on the person's page (`remittances.loan_repaying`). The bank payment behind one is not counted again: by its link, or without a link when it went to the transfer service within 3 days for what was sent, with or without the fee (`match-transfers.ts`). A loan on Splitwise in pounds matches the transfer with or without its fee too. A LemFi payment still waiting for its details is not in the ledger yet.
- **Entries added by hand** (`loan_entries`), for cash or lending from before the records start. These can be edited and deleted.
- **Splitwise** (`splitwise_shares`), from a JSON export of all your expenses; see below.

**People:** an entry belongs to the name on it: the transfer's recipient, or the payment's counterparty, else its merchant name or description. Names are compared without case, accents, punctuation or extra spaces (`nameKey`). A person is only stored (`loan_people`) once you rename or merge them or add an entry by hand; `loan_person_names` then says which names are theirs, later payments included. Until then their address is a hash of the name, so names don't appear in URLs, and it keeps working after they are saved. Merging can be undone name by name with Separate; hand-added entries stay with the merged person.

**Currencies:** each currency has its own balance and nothing is converted. The page leads with pounds and lists the others under their own headings.

**Splitwise:** upload the export on the Loans page or run `npm run import:splitwise -- file.json`. The file is the JSON Splitwise's API gives (`current_user_id`, `friends`, `expenses`). Each expense is reduced to what it means between you and each friend, using its repayments; emails, pictures and what others owe each other are not stored. Rows are keyed on Splitwise's expense and friend ids: importing again changes nothing, edits are updated, deleted expenses are removed, and an older file never undoes a newer edit. An expense missing from a file is left as it was, since only a deletion mark counts. Dates are UK days. Entries can't be edited in the app; change them on Splitwise and import again.

**Counted once:** money that is both a payment (bank, or transfer home) and on Splitwise counts once when it is the same person, amount, direction and currency within 3 days. This covers settle-ups and expenses one of you owes in full, which is how a loan is written down there. A transfer home in pounds also matches rupees on Splitwise, within 1% of what they received, or at 250 to 500 rupees per pound when that isn't recorded; then the rupees count, so a rupee repayment settles it, and the entry shows the pounds sent. The payment stays, marked as matched, and takes Splitwise's word for whether it was lending or paying back. Matching runs after names are resolved, so it only works once a person's bank and Splitwise names are merged. Logic: `src/domain/loans/match-splitwise.ts`.

**Settle-ups and payments not under Loans:** your share of a bill a friend paid is already spending (see Shared bills), so the bank payment that pays them back must not be spending too, nor a friend paying you back income. Whenever rows are categorised, each settle-up with no payment yet is looked for among bank payments not filed under Loans (`src/domain/loans/settle-ups.ts`): transfers and standing orders out, credits in, not linked to another account, a transfer home or a bill by hand. One is filed as Paying back a loan or Paid back to you when it is certain: same amount, currency and direction within 3 days, the payee is that person by the ledger's own names, no other payment to them or settle-up fits, and nothing you said filed it (by hand, a shop rule, an AI review answer or a type you set). The category is automatic, so it is worked out again on a redo, which also runs after a Splitwise import and when names are renamed, merged or separated.

Everything less certain is a suggestion under "Possible repayments" on the Review page, and nothing changes until you answer: a payment that fits a settle-up but has another name on it, more than one that fits, or one your rule filed elsewhere. Payments to or from someone in Loans with no settle-up are listed too, with the likely answer from who owes whom. "Yes" files it by hand and gives the name on it to that person; "No, keep its category" makes its category your choice, so it isn't asked again.

Migration 0008 adds its table. Reading the file: `src/domain/splitwise`; storage: `src/data/splitwise`.

### Remittance insights

**Built:** the Insights tab on `/remittances` (`?view=insights`). Logic: `remittanceInsights` in `src/domain/remittances/insights.ts`, from your recorded transfers (LemFi statements and ones added by hand), amounts as paid with fees included.

- Monthly (last 12 calendar months) and yearly totals stacked by purpose, change on the year before, and this year against last year up to the same day.
- Loans are shown as their own purpose; as on the Overview and Savings they aren't part of "sent home".
- Share of income comes from the Savings page's months (bank payments, loans left out), so the two pages agree.
- Habits (median and average transfer, transfers a month, the usual days), fees where recorded, rupees per pound where the rupees are entered (the rest are counted and left out), recipients (names merged on the Loans page count as one person) and the biggest transfers.
- Home expenses (`homeExpenses`): per year the total for purpose "home", transfers, a month on average (months so far for this year), change on the year before (this year against last year up to the same day) and share of all sent, with a yearly bar chart and a month-by-month list for a chosen year (`?home=YYYY`).
- Purposes keep one colour each, in a fixed order (`--purpose-1` to `--purpose-7` in `globals.css`), checked for colour-blind separation in light and dark; every chart has a legend and a table.

### Savings: what you keep each month

**Built:** `/savings`. Logic: `src/domain/savings`, reading the same rows as the Overview (shared bills at your share).

- **Kept** = income − spending − money sent home, each calendar month. Income and spending use the Overview's own rules (`isMoneyIn`, `spendOf`). Sent home is transfers abroad with their fees, less money that came back, leaving out ones filed as loans. Loans, moves between your own accounts and card repayments never count. **Rate** = kept ÷ income; none in a month without income.
- **Invested:** money into investments less money taken back out, part of what you kept; the rest is "left in your accounts". A row counts when it is filed as Investing or Taken out of investments, or paid to or from a known platform and filed under Savings and investments.
- **Investment platforms** (`INVESTMENT_PLATFORMS` in `src/domain/categorisation/built-in.ts`): Trading 212, Vanguard, Freetrade, Hargreaves Lansdown, AJ Bell, InvestEngine, Moneybox, Nutmeg, Chip, Plum and a few more, by name. The categoriser files money to one as Investing and from one as Taken out of investments, after your own rules and before the kind; neither is spending or income. Rows you filed yourself are never changed.
- **Salary month:** off by default. "Month it's for" counts pay that arrives from the 25th in the next month.
- The page shows the lead month (this one once pay is in, otherwise the last finished one), 12 months of kept split into invested and left, averages over the finished months and this year, best and worst month, and a table.

### Cards: what you owe and when it clears

**Built:** `/cards`, for open credit cards and Flex accounts (`is_liability`, or type `credit_card`/`flex`). Balances stay off the Overview. Logic: `src/domain/cards`; storage: `src/data/cards`.

- **Balance owed:** starts from the newest known balance: the bank's (the latest balance snapshot, e.g. Monzo Flex; banks give it negative while you owe) or a statement balance you enter for cards without one (`card_statements`, migration 0011, one per card). Transactions after it are added on: charges raise it, repayments and refunds lower it. With neither, it adds up every transaction, taking nothing as owed before the first, and says so.
- **Averages:** repayments (`card_repayment`, `flex_repayment`, or money moved in from your own accounts) and new spending (charges less refunds) a month, over up to 6 whole months before the month the balance is known in.
- **Forecast:** months until the balance is paid off at those rates; "not clearing at this rate" when new spending keeps up with repayments. "If I pay a month" tries another repayment, with and without new spending; nothing is saved. Interest and fees show only when the card has them; no rates are assumed. Monzo's API gives no Flex plan details, so Flex is forecast the same way.
- Repayments stay moves between your own accounts: spending totals don't change.

### Net worth: what you have less what you owe

**Built:** `/net-worth`, and nowhere else: balances stay off the Overview. It adds up accounts, pots, investments and money owed to you, less cards and money you owe, in pounds; other currencies are listed but not converted. Cards, pots and loans use the same figures as their own pages. Logic: `src/domain/net-worth`; storage: `src/data/net-worth`.

- **Entered by hand:** a balance for accounts whose bank gives none (`account_balances`, e.g. Barclays from CSV files), and what each investment is worth (`investment_values`), one a day, kept as a history (migration 0014).
- **A value on any day** (`valueAt`): the last balance read or entered up to that day plus what moved since; before the first one, worked back from it. Money paid into an investment is added on until you enter a new value, so moving it out of the bank isn't a loss. A payment belongs to the investment it names, or to the only one there is; any other is pointed out as not counted. Growth shows only when you enter a value.
- **Monthly history:** worked out on each visit, not stored, so imports and re-filed loans correct it. Up to 24 month ends, starting with the first month every account and card has transactions for: before that, money through the missing account would look like a gain or loss. An account that works back to nothing before its first transaction was new, and doesn't hold the start back. The line is dashed where balances were worked back.
- **Gaps:** while an account has no balance, or money went into investments and none has a value, the page says what is missing and leaves the history out rather than show a false loss.

### Safe to spend: what is left before payday

**Built:** `/safe-to-spend`, and nowhere else: balances stay off the Overview. It adds up what your current accounts hold and takes off what is due to leave before the next payday, in date order with the balance after each. Nothing is stored. Logic: `src/domain/safe-to-spend`; storage: `src/data/safe-to-spend`.

- **Balances** are read as on Net worth: the bank's, or the one you entered plus what moved since. Savings accounts and pots aren't counted.
- **Payday** comes from payments filed as Salary (`income.salary`), the biggest of any within 10 days of each other. The day of the month that explains the most of them is used, moved to the working day before on weekends and English bank holidays. It needs two. Pay that is up to 5 days late on an account that is up to date still counts as next; `?until=` picks another day up to 62 days ahead.
- **Bills and subscriptions** are the ones Subscriptions expects next, the day before payday included. Ones you haven't confirmed, late and stopped ones aren't taken off.
- **Cards:** by default, the usual repayment (the middle day and amount of the last 6, never more than is owed on a card with a known balance), from the account that usually pays it. Seeing it on either side counts as paid. Payments made by card aren't taken off, as they leave with a later repayment. `?cards=owed` takes off everything owed on cards instead, and what is still to go on them.
- **Accounts that aren't up to date:** a payment is taken off when its day is after the balance ends, or when the account's transactions cover the day and don't show it. A balance you entered later already has it taken off. An account with no balance is left out together with what it pays, and the page says so; it also says when a payday has passed on an account not imported since.
- **Not taken off, but listed:** everyday spending, money sent home and invested (with the usual month's amount) and pots.

### Shared bills: only your share is spending

**Built:** `/shared-bills`. Each Splitwise expense you are part of also keeps what it cost, what you paid and your share (`splitwise_bills`, migration 0010; settle-ups are never bills). Re-import the export once after migrating to fill it in. The rule lives in `src/domain/shared-spending`; every spending total reads rows through it.

- **You paid (case A):** a bill is paired with one payment out of your accounts (card, direct debit, standing order or bank transfer; not cash, transfers, repayments, loans or money sent abroad) of the same amount as you paid, in the bill's currency (a card payment abroad matches on what it was in the shop's currency), within 3 days. Closest dates pair first; each pairs once. Only your share of the payment counts: the payment times your share over what you paid, so a bill in rupees paid by card counts in the pounds it really cost. The rest is already in Loans as owed to you, so nothing is counted twice and the loans ledger doesn't change. A bill you paid with no payment found counts nothing until you link one.
- **Someone else paid (case B):** your share counts as spending on the expense day, as a row from Splitwise (never a bank transaction), filed by Splitwise's category (`categoryForSplitwise`), or "Shared with friends". Shares in other currencies are listed apart as not in pound totals: there is no rate to convert them without guessing. Bills from before your first transaction are left out.
- **By hand:** "Not this bill" counts a payment in full again; a bill without a payment can be linked to any payment within a week; links you make win over matching (`shared_bill_links`).
- **Where it counts:** Overview (totals, trend, categories, biggest payments), budgets and trips use your share. The Transactions page shows the full payment with "Shared on Splitwise: your share £x of £y"; its day totals stay what left the account.

Someone who paid back more than is recorded as lent counts as money you owe, with a notice that earlier lending may be missing. Migration 0007 adds the tables. Logic: `src/domain/loans`; storage: `src/data/loans`; pages: `src/features/loans`.

### Subscriptions and regular bills

**Built:** `/subscriptions` finds payments that repeat. They are worked out from your transactions on each visit, not stored, so imports and re-filed payments show up at once.

- **What is looked at:** card payments, direct debits, standing orders, bank transfers out and fees in pounds, in spending categories. Transfers between your accounts, card and Flex repayments, remittances and loans are left out.
- **Pattern:** payments to one payee (the merchant key), most of them 6 to 8 days apart (weekly), 12 to 16 (every 2 weeks), 25 to 36 (monthly), 83 to 99 (every 3 months) or 350 to 380 (yearly); the rest may only be skipped ones. It takes 3 payments, 4 for weekly and every 2 weeks, 2 for yearly, and 2 for anything filed under Subscriptions.
- **Amounts:** bills may change every time. Anything else may change by up to half from one payment to the next. When one payee mixes purchases and subscriptions, payments are split by price and each price is tried alone, with later prices joined on. A payment in another currency is compared in that currency, so a moving exchange rate isn't a price change.
- **Kind:** filed under Subscriptions is a subscription; direct debits, standing orders, Bills and Rent are regular bills; the rest is "Worth checking" and not counted until you say what it is.
- **Status:** late once the expected date passes by 3 days (weekly) to 21 (yearly), stopped a full period later. An account is judged up to its last transaction, for at most 35 days, so an export you haven't imported yet doesn't make everything late.

Your decisions (kind, name) are in `recurring_choices` (migration 0009). Each hangs on one payment and belongs to whichever series holds it. The older `recurring_series` table is not used. Logic: `src/domain/recurring`; storage: `src/data/recurring`; page: `src/features/recurring`.

### Trips

**Built (Milestone 3):** `/trips` finds trips automatically: runs of card payments and cash withdrawals abroad no more than 7 days apart, with at least 3 payments on 2 or more days (or a cash withdrawal), named by country and month ("Pakistan, Dec 2026"). Detected trips aren't stored; saving one with your own name or dates makes it yours, and your trips replace any detected trip they overlap. You can also add a trip by hand. A trip's total counts spending (purchases, cash, fees, less refunds) made outside the UK in those dates, so pound bills paid at home are left out and shown separately. What you add by hand, such as flights booked at home, counts too (below). Where a payment was made comes from:

1. the shop's country as the provider reports it (`transactions.merchant_country`, ISO alpha-2): Monzo `merchant.address.country`, Starling's feed item `country`, the Amex CSV `Country` column. Only the country is kept; the rest of the address is still dropped. Migration 0004 fills it in for Starling rows already stored, and importing a CSV again fills it in for its rows (the file is otherwise still recognised and skipped).
2. otherwise the foreign currency paid (PKR means Pakistan, TRY Türkiye; euros of unknown country show as "Euro area").

Each trip leads with its total and shows it by category, country (with what you paid in local money) and account, then its transactions by day. Subscriptions are listed apart and never counted. So are payments abroad filed as something other than spending, such as money you lent: a trip counts a payment by the same rule as the Overview (`spendOf`). They still help find the trip, as they show you were there. The trips list compares years: a trip counts in the year it started, and trips whose dates overlap are each counted in full. Logic: `src/domain/trips`; storage: `src/data/trips`; pages: `src/features/trips`.

**Costs from home:** a trip's page suggests payments filed under Travel around it, and searches spending from a year before to three months after by name, category or amount. Adding one counts it in the trip's cost, categories and accounts, not under a country or in the daily figure, which stay about spending there. Nothing is added by itself, and the Overview doesn't change: a flight still counts in the month it was paid. A payment is in one trip at most. They are stored in `trip_payments` (migration 0015) with a day inside the trip, because found trips aren't stored and their first and last day move. The payment belongs to your own trip it was added to, otherwise to the trip covering that day, or the nearest within 14 days (`claimsFor`). Saving a found trip as yours takes its added payments along.

### Pots

Each sync of Monzo and Starling also reads pots and spaces (Monzo `GET /pots?current_account_id=…`, Starling `GET /account/{uid}/savings-goals`, which needs the token's `savings-goal:read` permission). They are stored in `pots`, with one balance a day in `pot_balances` (migration 0012). Only current accounts are asked, one at a time. If pots can't be read, for whatever reason, balances and transactions carry on, the pots last read stay as they were, and a plain reason (never the provider's message) is kept on the connection (`connections.pots_error`) to show on Savings until they can. A token that is really dead shows itself when transactions are read. A move between a pot and its account is matched to the pot by the provider's own id: Monzo's `metadata.pot_id`, Starling's `counterPartyUid`. Such moves were already moves between your own accounts, never spending or income. On Savings, what you kept each month is split into invested, moved into pots and left in your accounts, and the Pots section lists each pot with its goal and this month's moves, and the total at each month end: read from stored balances from the first sync on, and worked back before that from today's balance and the moves (interest paid inside a pot isn't visible, so those are close, not exact). Balances stay off the Overview. Logic: `src/domain/pots`; storage: `src/data/pots`.

### Tax year

`/tax-year` sums each UK tax year (6 April to 5 April, named "2025/26") from your records, by the same rules as the rest of the app: income and spending as on the Overview (shared bills at your share), money sent home and invested as on Savings (loans abroad shown apart), recorded transfers (less money that came back) as on Remittances and loans in pounds as on the Loans page. The current year is counted up to today and compared with last tax year up to the same day; earlier years are compared in full, side by side. Each year says how many of its days your bank history covers, and years it only partly covers are marked partial. Months run from the 6th to the 5th. "Export CSV" (`/api/tax-year/export?year=2025`) downloads the year's totals, never transactions. Every figure opens the Transactions page on the rows behind it (`/transactions?from=…&to=…&figure=income.other`), as does the Overview's money in. A figure (`src/domain/figures`) is counted by one function that both the page and the list use, so the list's "Filtered: … · total" line always matches; your share of bills others paid is part of a spending figure but lives on Shared bills, which the line says. It is a summary of your records, not tax advice: nothing is worked out the way HMRC would. Logic: `src/domain/tax-year`; page: `src/features/tax-year`.

## 7. Sync and background jobs

**Background sync (built).** There is no separate worker process yet: the app server starts a timer when it boots (`src/instrumentation.ts` → `src/features/background-sync`). Every 15 minutes it asks the domain which connections are due (`src/domain/scheduling`) and syncs them one at a time with the trigger `schedule`.

| Integration | Interval | Notes |
| --- | --- | --- |
| Monzo, Starling | Every 4 hours | No unattended limit documented beyond normal API limits |
| Enable Banking | Every 6 hours | Open Banking allows about 4 unattended refreshes a day per consent |
| CSV import, manual | Never | Nothing to fetch |

- **Catch-up:** "due" means the last sync is older than the interval, so after the laptop sleeps or the app is closed, the first check (30 seconds after start) syncs everything that is overdue.
- **Backoff:** after a failure the wait doubles (4 h, 8 h, 16 h…), capped at 24 hours. `needs_reauth` connections are never synced automatically; they show a Reconnect button. Connections that have never synced are left to their connect flow (Monzo waits for in-app approval).
- **One at a time:** before syncing, the scheduler claims the connection with a single conditional UPDATE of `last_attempt_at`, so two app servers never sync the same bank at once.
- **Off switch and cron:** `BACKGROUND_SYNC=off` in `.env` disables the timer; `npm run sync:due` runs one pass and exits (for cron or launchd).
- Each run writes a `sync_runs` row. The Accounts page shows the last sync and the next automatic one.

Planned later, possibly moving to a pg-boss worker: post-processing after each sync, a daily consent check, budget alerts and nightly encrypted backups.

**Monzo first sync:** Monzo returns full history only within 5 minutes of authorising. The OAuth callback queues an `initial` sync job with top priority that pages through all history before doing anything else.

## 8. Security

- Read-only scopes everywhere (Monzo read, Starling `account:read`, `account-list:read`, `account-identifier:read`, `balance:read`, `transaction:read`, Open Banking AIS only).
- Tokens encrypted at rest (see below); master key only in `.env`, which is git-ignored.
- Single user with passkey login (see below). The app binds to `127.0.0.1` only.
- No card numbers, CVVs, or bank passwords are ever requested or stored. Account numbers are stored masked (last 4 digits).
- Backups are encrypted before leaving the database container.

### Passkey sign-in

- **No passwords.** You sign in with a passkey (Touch ID, a phone or a security key) using WebAuthn, via SimpleWebAuthn. Only each passkey's public key is stored (`passkeys` table).
- **First run:** while no passkey exists, the sign-in page offers to create one. After that, only a signed-in user can add another (`canRegisterPasskey` in `src/domain/auth`).
- **Sessions:** a signed HS256 token in an `httpOnly` cookie, valid for 7 days. It is signed with `SESSION_SECRET` from `.env`; changing that secret signs everyone out.
- **Challenges** live in a short-lived (5 minute) signed cookie and are cleared on use, so a WebAuthn response can't be replayed. Each token carries a purpose, so a challenge token can never pass as a session.
- **Two checks:** `src/proxy.ts` sends signed-out visitors to `/login`, and the signed-in layout checks the session again on the server (`requireSession`), so a routing mistake alone can't expose data.
- **Passkeys are tied to the host name** in `APP_ORIGIN` (`localhost` by default). Open the app at that exact address.
- After sign-in the app only redirects to paths inside itself, never to another site.

### Connecting a bank

- **Starling** (`src/data/providers/starling`): you paste a personal access token on the Accounts page. `connectWithCredentials` (`src/domain/connections`) first lists accounts with it, so a mistyped or under-permissioned token is rejected and never stored. Only then is it encrypted and saved, and an initial sync runs (365 days, in 90-day feed windows because Starling refuses long ones).
- **Monzo** (`src/data/providers/monzo`): Connect Monzo sends you to Monzo's own sign-in (OAuth, confidential client from `.env`). A signed, single-use `state` cookie guards the callback against forged requests. The callback swaps the code for tokens and stores them encrypted with `storeConnection`, without checking them, because Monzo grants nothing until you approve access in the Monzo app. **Finish connecting** then calls `checkAccess`: if Monzo still refuses, nothing is recorded and you can press it again; once it works, the first sync runs. Monzo serves full history only for 5 minutes after approval, then at most 90 days, so the adapter asks for no more than 89 days outside that window. Access tokens last a few hours; the sync engine refreshes them (refresh tokens are single use, and the new pair replaces the old).
- **Barclays and American Express** (`src/data/providers/enable-banking`): through Enable Banking's Open Banking API. Each call carries a one-hour RS256 token signed with the application's private key (a `.pem` in the git-ignored `secrets/` folder, never logged). Connect sends you to the bank's own sign-in; the callback (guarded by the same single-use `state` cookie, tagged with the bank) creates a session, keeps only the session id and each account's last 4 digits, and runs the first sync. Consent lasts up to 90 days; when it ends the connection shows Reconnect needed. Without you present, banks allow about 4 refreshes a day, so a rate limit is treated as a partial sync that the next run catches up.
- **Taking over imported accounts:** on the first live sync, an account that was filled from CSVs (same bank and type, exactly one match) moves to the live connection instead of a second account being created.
  - Monzo's exports carry the same transaction ids as its API (`exportsShareProviderIds`), so overlapping rows merge by id, and later Monzo CSV imports go to the live account.
  - Other banks' exports can't be matched row for row. The account records `imported_through`, the last day the CSVs cover, and live syncs skip everything up to and including it. Later CSV imports for that bank are refused (`LiveAccountImportError`), since they would double up live history.
- Connecting the same bank again replaces the token on the existing connection and deletes the old one, so history stays on the same accounts.
- **Disconnect** deletes the stored token and stops syncing, after a confirm step in the card itself. Transactions already stored stay.
- **The Accounts page** lists banks first (ones that need reconnecting, then working ones, then disconnected ones), then accounts filled only from CSV files with the days they cover, then the ways to connect, and hidden accounts (`accounts.is_hidden`) last, if there are any. The order is `arrangeAccounts` in `src/domain/connections`. Balances show here and nowhere else.
- The token field is a password field, is never echoed back, and errors shown on the page are generic. Provider HTTP errors carry only the status code.

### Token encryption

Provider tokens go through the `CredentialStore` port (`src/domain/ports/credential-store.ts`). The data layer implements it in `src/data/encryption/`:

- **AES-256-GCM** with a fresh random 96-bit IV per write. GCM's auth tag means any change to the stored bytes is detected, not silently decrypted to garbage.
- **Key** is `SECRETS_MASTER_KEY` (32 random bytes, base64, from `openssl rand -base64 32`). It is checked at start-up: missing, short, non-base64 or placeholder keys are refused, and error messages never echo the key.
- **Storage:** the `encrypted_secrets` table holds only IV, ciphertext, auth tag and a key version. `connections.secret_ref` points to a row; deleting the secret clears the link.
- **Row binding:** each ciphertext is authenticated together with its row id, so copying a ciphertext into another row makes it fail to decrypt.
- **Losing the key** means stored tokens can't be recovered; you simply reconnect each bank. Nothing else in the database is encrypted with it.

## 9. What you will need to set up (Milestone 2)

| Provider | What to create | Where |
| --- | --- | --- |
| Monzo | A confidential OAuth client with redirect `http://localhost:3000/api/connect/monzo/callback`; id and secret in `.env` (done in batch 3) | developers.monzo.com |
| Starling | A Personal Access Token with the five read scopes above, pasted on the Accounts page (done in batch 2) | Starling developer portal, Personal Access |
| Enable Banking | An application in restricted production mode, with your Barclays and Amex accounts linked; id and `.pem` path in `.env` (done in batch 4) | enablebanking.com Control Panel |

I will confirm the exact steps for each when we get to Milestone 2, including whether Enable Banking lists UK Barclays and Amex.

## 10. Open items to verify during build

- Whether the Monzo API returns a Flex account and balance for your account.
- Enable Banking coverage of Barclays UK and Amex UK, and their consent length.
- Whether Open Banking feeds for Barclays and Amex include pending transactions.
