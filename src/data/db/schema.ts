/**
 * Database schema (PostgreSQL, Drizzle ORM).
 *
 * Design rules (see docs/architecture.md):
 * - Money is stored as integer minor units (pence) + ISO 4217 currency. Never floats.
 * - Sign convention: amount_minor < 0 is money leaving the account, > 0 is money arriving.
 * - Provider data lands untouched in raw_transactions, then is normalised into transactions.
 * - (account_id, external_id) is unique, so re-syncing is idempotent.
 * - Nothing is hard-deleted from the ledger: superseded/reversed rows are kept and flagged.
 * - No bank passwords, card numbers or provider tokens are stored here. connections only hold a
 *   reference to an encrypted secret (see src/data/encryption).
 */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  customType,
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  ACCOUNT_TYPES,
  CADENCES,
  RECURRING_KINDS,
  CATEGORY_SOURCES,
  CONNECTION_STATUSES,
  INSTITUTION_KINDS,
  INTEGRATIONS,
  LINK_TYPES,
  LOAN_TYPES,
  PAYMENT_METHODS,
  REMITTANCE_PURPOSES,
  REMITTANCE_STATUSES,
  RULE_MATCHES,
  SYNC_STATUSES,
  TX_KINDS,
  TX_STATUSES,
} from "@/domain/model/values";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const integrationEnum = pgEnum("integration", INTEGRATIONS);

export const institutionKindEnum = pgEnum("institution_kind", INSTITUTION_KINDS);

export const connectionStatusEnum = pgEnum("connection_status", CONNECTION_STATUSES);

export const accountTypeEnum = pgEnum("account_type", ACCOUNT_TYPES);

export const loanTypeEnum = pgEnum("loan_type", LOAN_TYPES);

export const txStatusEnum = pgEnum("tx_status", TX_STATUSES);

export const txKindEnum = pgEnum("tx_kind", TX_KINDS);

export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHODS);

export const categorySourceEnum = pgEnum("category_source", CATEGORY_SOURCES);

export const ruleMatchEnum = pgEnum("rule_match", RULE_MATCHES);

export const linkTypeEnum = pgEnum("link_type", LINK_TYPES);

export const remittancePurposeEnum = pgEnum("remittance_purpose", REMITTANCE_PURPOSES);

export const remittanceStatusEnum = pgEnum("remittance_status", REMITTANCE_STATUSES);

export const syncStatusEnum = pgEnum("sync_status", SYNC_STATUSES);

export const cadenceEnum = pgEnum("cadence", CADENCES);
export const recurringKindEnum = pgEnum("recurring_kind", RECURRING_KINDS);


const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

// ---------------------------------------------------------------------------
// Providers, connections, accounts
// ---------------------------------------------------------------------------

export const institutions = pgTable("institutions", {
  id: text("id").primaryKey(), // e.g. "monzo", "starling", "barclays", "amex_uk", "lemfi"
  name: text("name").notNull(),
  kind: institutionKindEnum("kind").notNull(),
  integration: integrationEnum("integration").notNull(),
  ...timestamps,
});

/** Raw bytes. node-postgres returns Buffer, PGlite returns Uint8Array: both become Buffer. */
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (value) => Buffer.from(value),
});

/**
 * Provider tokens, encrypted with AES-256-GCM. The key (SECRETS_MASTER_KEY) lives only in .env,
 * never in the database, so a copy of the database alone reveals nothing.
 */
export const encryptedSecrets = pgTable("encrypted_secrets", {
  id: uuid("id").primaryKey(),
  /** Bumped if the encryption scheme or key ever changes, so old rows can be re-encrypted. */
  keyVersion: smallint("key_version").notNull().default(1),
  iv: bytea("iv").notNull(),
  ciphertext: bytea("ciphertext").notNull(),
  authTag: bytea("auth_tag").notNull(),
  ...timestamps,
});

/** Passkeys (WebAuthn credentials) that can sign in. Public keys only: nothing here is secret. */
export const passkeys = pgTable("passkeys", {
  id: text("id").primaryKey(), // credential id, base64url
  publicKey: bytea("public_key").notNull(),
  counter: bigint("counter", { mode: "number" }).notNull().default(0),
  transports: text("transports").array().notNull().default(sql`'{}'::text[]`),
  deviceType: text("device_type").notNull(),
  backedUp: boolean("backed_up").notNull().default(false),
  name: text("name").notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  ...timestamps,
});

export const connections = pgTable(
  "connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: text("institution_id")
      .notNull()
      .references(() => institutions.id),
    integration: integrationEnum("integration").notNull(),
    status: connectionStatusEnum("status").notNull().default("active"),
    /** Key into encrypted_secrets. Never the token itself. */
    secretRef: uuid("secret_ref").references(() => encryptedSecrets.id, { onDelete: "set null" }),
    consentExpiresAt: timestamp("consent_expires_at", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    lastError: text("last_error"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    /** Opaque per-provider sync cursor (e.g. last seen transaction id / date). */
    cursor: jsonb("cursor"),
    /** Why pots or spaces couldn't be read on the last sync (e.g. a missing permission); null when they could. Safe to show. */
    potsError: text("pots_error"),
    ...timestamps,
  },
  (t) => [index("connections_status_idx").on(t.status)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connections.id),
    externalId: text("external_id").notNull(),
    type: accountTypeEnum("type").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("GBP"),
    displayName: text("display_name").notNull(),
    /** Credit cards and Flex: balance is money owed. */
    isLiability: boolean("is_liability").notNull().default(false),
    /** Identifiers used to recognise transfers to/from this account (stored masked, e.g. last 4). */
    sortCode: text("sort_code"),
    accountNumberLast4: text("account_number_last4"),
    cardLast4: text("card_last4"),
    isHidden: boolean("is_hidden").notNull().default(false),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /**
     * Set when a live connection takes over an account that was filled from CSV exports whose rows can't be
     * matched to the bank's API ids (e.g. Barclays). History up to and including this day comes from the CSVs;
     * live syncs skip it, so nothing is counted twice.
     */
    importedThrough: date("imported_through"),
    ...timestamps,
  },
  (t) => [uniqueIndex("accounts_connection_external_uq").on(t.connectionId, t.externalId)],
);

export const balanceSnapshots = pgTable(
  "balance_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    asOf: timestamp("as_of", { withTimezone: true }).notNull(),
    currentMinor: bigint("current_minor", { mode: "number" }).notNull(),
    availableMinor: bigint("available_minor", { mode: "number" }),
    creditLimitMinor: bigint("credit_limit_minor", { mode: "number" }),
    currency: char("currency", { length: 3 }).notNull(),
    source: integrationEnum("source").notNull(),
  },
  (t) => [uniqueIndex("balance_snapshots_account_asof_uq").on(t.accountId, t.asOf)],
);

/** Monzo pots and Starling spaces: money set aside inside a current account. */
export const pots = pgTable(
  "pots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The account the pot belongs to; moves into and out of it show up there. */
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    /** The provider's pot or savings goal id. */
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    balanceMinor: bigint("balance_minor", { mode: "number" }).notNull(),
    goalMinor: bigint("goal_minor", { mode: "number" }),
    /** Deleted or closed at the provider; kept for its history. */
    closed: boolean("closed").notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex("pots_account_external_uq").on(t.accountId, t.externalId)],
);

/** A pot's balance, one per day it was synced (the last sync of the day wins). */
export const potBalances = pgTable(
  "pot_balances",
  {
    potId: uuid("pot_id")
      .notNull()
      .references(() => pots.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    balanceMinor: bigint("balance_minor", { mode: "number" }).notNull(),
  },
  (t) => [uniqueIndex("pot_balances_pot_day_uq").on(t.potId, t.day)],
);

// ---------------------------------------------------------------------------
// Sync audit and raw provider data
// ---------------------------------------------------------------------------

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connections.id),
    trigger: text("trigger").notNull(), // "schedule" | "manual" | "initial" | "import"
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    status: syncStatusEnum("status").notNull().default("running"),
    fetchedCount: integer("fetched_count").notNull().default(0),
    insertedCount: integer("inserted_count").notNull().default(0),
    updatedCount: integer("updated_count").notNull().default(0),
    error: text("error"),
  },
  (t) => [index("sync_runs_connection_started_idx").on(t.connectionId, t.startedAt)],
);

export const rawTransactions = pgTable(
  "raw_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    externalId: text("external_id").notNull(),
    payload: jsonb("payload").notNull(),
    /** sha256 of the canonical payload: lets us skip unchanged rows cheaply. */
    payloadHash: text("payload_hash").notNull(),
    syncRunId: uuid("sync_run_id").references(() => syncRuns.id),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("raw_transactions_account_external_uq").on(t.accountId, t.externalId)],
);

export const importFiles = pgTable("import_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id),
  kind: text("kind").notNull(), // "barclays_csv" | "amex_csv" | "lemfi_xlsx" | "ai_review_results" ...
  fileName: text("file_name").notNull(),
  sha256: text("sha256").notNull().unique(), // the same file can't be imported twice
  rowCount: integer("row_count").notNull().default(0),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Categories, merchants, rules
// ---------------------------------------------------------------------------

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id),
    slug: text("slug").notNull().unique(), // stable key used by rules and AI review exports
    name: text("name").notNull(),
    /** false for transfers, savings, repayments, income: excluded from spending totals. */
    isSpending: boolean("is_spending").notNull().default(true),
    isSystem: boolean("is_system").notNull().default(false),
    color: text("color"),
    icon: text("icon"),
    sortOrder: smallint("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("categories_parent_idx").on(t.parentId)],
);

export const merchants = pgTable("merchants", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Normalised key, e.g. "tesco" for "TESCO STORES 3291 LONDON". */
  normalisedKey: text("normalised_key").notNull().unique(),
  displayName: text("display_name").notNull(),
  defaultCategoryId: uuid("default_category_id").references(() => categories.id),
  logoUrl: text("logo_url"),
  ...timestamps,
});

export const categoryRules = pgTable(
  "category_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchType: ruleMatchEnum("match_type").notNull(),
    pattern: text("pattern").notNull(),
    merchantId: uuid("merchant_id").references(() => merchants.id),
    /** Optional narrowing conditions. */
    accountId: uuid("account_id").references(() => accounts.id),
    minAmountMinor: bigint("min_amount_minor", { mode: "number" }),
    maxAmountMinor: bigint("max_amount_minor", { mode: "number" }),
    direction: text("direction"), // "in" | "out" | null
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    /** Optional kind override, e.g. mark payee "Mum" as remittance or a sort code as internal_transfer. */
    setKind: txKindEnum("set_kind"),
    priority: integer("priority").notNull().default(100), // lower runs first; user rules < learned rules
    source: categorySourceEnum("source").notNull(),
    hitCount: integer("hit_count").notNull().default(0),
    lastHitAt: timestamp("last_hit_at", { withTimezone: true }),
    isEnabled: boolean("is_enabled").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("category_rules_priority_idx").on(t.isEnabled, t.priority)],
);

// ---------------------------------------------------------------------------
// The ledger
// ---------------------------------------------------------------------------

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    /** Provider id, or "hash:<sha256>" for providers/imports without stable ids. */
    externalId: text("external_id").notNull(),
    rawTransactionId: uuid("raw_transaction_id").references(() => rawTransactions.id),
    status: txStatusEnum("status").notNull(),
    /** When the money moved (card authorisation time where available). */
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    /** Settlement date from the provider, if different. */
    bookedOn: date("booked_on"),
    /** Local (Europe/London) calendar day used for daily totals. */
    localDate: date("local_date").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(), // signed
    currency: char("currency", { length: 3 }).notNull(),
    /** For foreign-currency card spend: the original amount. */
    originalAmountMinor: bigint("original_amount_minor", { mode: "number" }),
    originalCurrency: char("original_currency", { length: 3 }),
    descriptionRaw: text("description_raw").notNull(),
    description: text("description").notNull(), // cleaned
    counterparty: text("counterparty"),
    merchantId: uuid("merchant_id").references(() => merchants.id),
    providerCategory: text("provider_category"),
    /** ISO 3166 alpha-2 country of the shop or cash machine, when the provider says (never the address). */
    merchantCountry: char("merchant_country", { length: 2 }),
    kind: txKindEnum("kind").notNull().default("other"),
    kindSource: categorySourceEnum("kind_source").notNull().default("default"),
    paymentMethod: paymentMethodEnum("payment_method").notNull().default("other"),
    categoryId: uuid("category_id").references(() => categories.id),
    categorySource: categorySourceEnum("category_source").notNull().default("default"),
    categoryRuleId: uuid("category_rule_id").references(() => categoryRules.id),
    /** True when the categoriser wants a review (included in the AI review export). */
    needsReview: boolean("needs_review").notNull().default(true),
    notes: text("notes"),
    recurringSeriesId: uuid("recurring_series_id").references((): AnyPgColumn => recurringSeries.id),
    /** A pending row replaced by its booked row keeps history and points here. */
    supersededById: uuid("superseded_by_id").references((): AnyPgColumn => transactions.id),
    /** Fallback-dedup fingerprint (account, date, amount, normalised description). */
    fingerprint: text("fingerprint").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("transactions_account_external_uq").on(t.accountId, t.externalId),
    index("transactions_local_date_idx").on(t.localDate),
    index("transactions_account_date_idx").on(t.accountId, t.occurredAt),
    index("transactions_category_date_idx").on(t.categoryId, t.localDate),
    index("transactions_fingerprint_idx").on(t.fingerprint),
    index("transactions_needs_review_idx")
      .on(t.needsReview)
      .where(sql`${t.needsReview} = true`),
    check("transactions_amount_nonzero", sql`${t.amountMinor} <> 0`),
  ],
);

export const transactionSplits = pgTable(
  "transaction_splits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(), // same sign as parent; sum must equal parent
    notes: text("notes"),
  },
  (t) => [index("transaction_splits_tx_idx").on(t.transactionId)],
);

export const tags = pgTable("tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  color: text("color"),
});

export const transactionTags = pgTable(
  "transaction_tags",
  {
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.transactionId, t.tagId] })],
);

/** Pairs both legs of a movement between your own accounts, a repayment, or a refund. */
export const transactionLinks = pgTable(
  "transaction_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromTransactionId: uuid("from_transaction_id")
      .notNull()
      .references(() => transactions.id),
    /** Null when the other leg isn't visible to us (e.g. LemFi side, or a card we don't sync). */
    toTransactionId: uuid("to_transaction_id").references(() => transactions.id),
    linkType: linkTypeEnum("link_type").notNull(),
    confidence: numeric("confidence", { precision: 3, scale: 2 }).notNull(), // 0.00 - 1.00
    source: categorySourceEnum("source").notNull(), // "rule" when auto-matched, "user" when confirmed
    ...timestamps,
  },
  (t) => [
    uniqueIndex("transaction_links_from_uq").on(t.fromTransactionId, t.linkType),
    index("transaction_links_to_idx").on(t.toTransactionId),
  ],
);

/** Two rows you said are not one transfer, so they are never paired or suggested again. */
export const transferRejections = pgTable(
  "transfer_rejections",
  {
    fromTransactionId: uuid("from_transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    toTransactionId: uuid("to_transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.fromTransactionId, t.toTransactionId] })],
);

// ---------------------------------------------------------------------------
// Remittances (LemFi)
// ---------------------------------------------------------------------------

export const remittances = pgTable("remittances", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** The bank debit that funded the transfer (kind = remittance). */
  fundingTransactionId: uuid("funding_transaction_id")
    .references(() => transactions.id)
    .unique(),
  provider: text("provider").notNull().default("lemfi"),
  providerReference: text("provider_reference").unique(),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
  sendAmountMinor: bigint("send_amount_minor", { mode: "number" }).notNull(), // GBP pence
  sendCurrency: char("send_currency", { length: 3 }).notNull().default("GBP"),
  feeMinor: bigint("fee_minor", { mode: "number" }).notNull().default(0),
  receiveAmountMinor: bigint("receive_amount_minor", { mode: "number" }), // PKR paisa
  receiveCurrency: char("receive_currency", { length: 3 }).notNull().default("PKR"),
  /** PKR per 1 GBP as quoted by the provider. */
  fxRate: numeric("fx_rate", { precision: 14, scale: 6 }),
  recipientName: text("recipient_name"),
  purpose: remittancePurposeEnum("purpose").notNull().default("home"),
  /** For purpose "loan": true when you were paying someone back rather than lending. */
  loanRepaying: boolean("loan_repaying").notNull().default(false),
  status: remittanceStatusEnum("status").notNull().default("completed"),
  source: text("source").notNull(), // "manual" | "lemfi_statement"
  notes: text("notes"),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// Budgets and recurring payments (Phase 4, defined now so the model is stable)
// ---------------------------------------------------------------------------

/** People you lend to or borrow from, once you have named, merged or added one by hand. */
export const loanPeople = pgTable("loan_people", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  ...timestamps,
});

/** Which person a name found on payments belongs to. Names not listed here stand for themselves. */
export const loanPersonNames = pgTable(
  "loan_person_names",
  {
    /** The name in lower case without punctuation (see nameKey in domain/loans). */
    nameKey: text("name_key").primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => loanPeople.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("loan_person_names_person_idx").on(t.personId)],
);

/** Loan entries added by hand, e.g. cash. Bank payments and transfers home are read from their own tables. */
export const loanEntries = pgTable(
  "loan_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    personId: uuid("person_id")
      .notNull()
      .references(() => loanPeople.id),
    type: loanTypeEnum("type").notNull(),
    entryDate: date("entry_date").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(), // GBP pence, always positive
    note: text("note"),
    ...timestamps,
  },
  (t) => [index("loan_entries_person_idx").on(t.personId), check("loan_entries_amount_positive", sql`${t.amountMinor} > 0`)],
);

/** What each Splitwise expense or settle-up means between you and one friend, by Splitwise's own ids. */
export const splitwiseShares = pgTable(
  "splitwise_shares",
  {
    expenseId: bigint("expense_id", { mode: "number" }).notNull(),
    friendId: bigint("friend_id", { mode: "number" }).notNull(),
    friendName: text("friend_name").notNull(),
    date: date("entry_date").notNull(),
    /** Above zero, it raised what they owe you. In the expense's own currency, never converted. */
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    description: text("description").notNull(),
    isPayment: boolean("is_payment").notNull(),
    wholeCost: boolean("whole_cost").notNull(),
    /** When it was last edited on Splitwise, so an older file doesn't undo a newer edit. */
    splitwiseUpdatedAt: timestamp("splitwise_updated_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.expenseId, t.friendId] }), check("splitwise_shares_amount_nonzero", sql`${t.amountMinor} <> 0`)],
);

export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    /** First day of the month the budget applies to; null month = default for every month. */
    month: date("month"),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    alertAtPercent: smallint("alert_at_percent").notNull().default(80),
    ...timestamps,
  },
  (t) => [uniqueIndex("budgets_category_month_uq").on(t.categoryId, t.month)],
);

/**
 * What you decided about a recurring payment. Series are found again on each visit (src/domain/recurring), so
 * a decision hangs on one payment and belongs to whichever series holds it.
 */
export const recurringChoices = pgTable("recurring_choices", {
  transactionId: uuid("transaction_id")
    .primaryKey()
    .references(() => transactions.id, { onDelete: "cascade" }),
  /** Null when only the name was changed. */
  kind: recurringKindEnum("kind"),
  name: text("name"),
  ...timestamps,
});

/** A card's balance from a statement you entered: what you owed at the end of that day. One per card. */
export const cardStatements = pgTable(
  "card_statements",
  {
    accountId: uuid("account_id")
      .primaryKey()
      .references(() => accounts.id, { onDelete: "cascade" }),
    statementDate: date("statement_date").notNull(),
    owedMinor: bigint("owed_minor", { mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [check("card_statements_owed", sql`${t.owedMinor} >= 0`)],
);

/** An account's balance at the end of a day, entered by hand because its bank gives none (e.g. CSV imports). */
export const accountBalances = pgTable(
  "account_balances",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    /** Below zero when overdrawn. */
    balanceMinor: bigint("balance_minor", { mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.accountId, t.day] })],
);

/** What an investment was worth on a day, entered by hand, in pounds. Rows with the same name are one investment. */
export const investmentValues = pgTable(
  "investment_values",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    day: date("day").notNull(),
    valueMinor: bigint("value_minor", { mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("investment_values_name_day_uq").on(t.name, t.day), check("investment_values_value", sql`${t.valueMinor} >= 0`)],
);

/** What each Splitwise expense cost and how much of it was yours. Settle-ups and expenses without you aren't kept. */
export const splitwiseBills = pgTable(
  "splitwise_bills",
  {
    expenseId: bigint("expense_id", { mode: "number" }).primaryKey(),
    date: date("entry_date").notNull(),
    costMinor: bigint("cost_minor", { mode: "number" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    paidMinor: bigint("paid_minor", { mode: "number" }).notNull(),
    owedMinor: bigint("owed_minor", { mode: "number" }).notNull(),
    category: text("category"),
    description: text("description").notNull(),
    splitwiseUpdatedAt: timestamp("splitwise_updated_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("splitwise_bills_date_idx").on(t.date), check("splitwise_bills_amounts", sql`${t.paidMinor} >= 0 and ${t.owedMinor} >= 0`)],
);

/**
 * Your word on whether a bank payment is a Splitwise bill: with an expense, it is that one; without, it is
 * none, so the whole payment counts. Payments without a row here are matched automatically.
 */
export const sharedBillLinks = pgTable(
  "shared_bill_links",
  {
    transactionId: uuid("transaction_id")
      .primaryKey()
      .references(() => transactions.id, { onDelete: "cascade" }),
    expenseId: bigint("expense_id", { mode: "number" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("shared_bill_links_expense_uq").on(t.expenseId)],
);

/** Not used: recurring payments are worked out from transactions instead of stored. */
export const recurringSeries = pgTable("recurring_series", {
  id: uuid("id").primaryKey().defaultRandom(),
  merchantId: uuid("merchant_id").references(() => merchants.id),
  accountId: uuid("account_id").references(() => accounts.id),
  name: text("name").notNull(),
  cadence: cadenceEnum("cadence").notNull(),
  expectedAmountMinor: bigint("expected_amount_minor", { mode: "number" }).notNull(),
  amountToleranceMinor: bigint("amount_tolerance_minor", { mode: "number" }).notNull().default(0),
  lastSeenOn: date("last_seen_on"),
  nextExpectedOn: date("next_expected_on"),
  isSubscription: boolean("is_subscription").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  confirmedByUser: boolean("confirmed_by_user").notNull().default(false),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// AI review batches (file-based AI categorisation, no API key needed)
// ---------------------------------------------------------------------------

export const reviewBatches = pgTable("review_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  exportedAt: timestamp("exported_at", { withTimezone: true }).notNull().defaultNow(),
  transactionCount: integer("transaction_count").notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }),
  appliedCount: integer("applied_count").notNull().default(0),
  rulesCreated: integer("rules_created").notNull().default(0),
});

/** A trip you define by dates. Spending abroad in that window is totalled per country. */
export const trips = pgTable(
  "trips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    ...timestamps,
  },
  (t) => [index("trips_start_idx").on(t.startDate), check("trips_dates_ordered", sql`${t.endDate} >= ${t.startDate}`)],
);

/**
 * Payments you added to a trip, such as flights booked at home. A payment is in one trip at most. Trips found
 * from your spending aren't stored, so `day` (a day inside the trip) says which one it is; `trip_id` is set for
 * your own trips.
 */
export const tripPayments = pgTable(
  "trip_payments",
  {
    transactionId: uuid("transaction_id")
      .primaryKey()
      .references(() => transactions.id, { onDelete: "cascade" }),
    tripId: uuid("trip_id").references(() => trips.id, { onDelete: "set null" }),
    day: date("day").notNull(),
    ...timestamps,
  },
  (t) => [index("trip_payments_trip_idx").on(t.tripId)],
);
