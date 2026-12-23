import { sql } from "drizzle-orm";
import { rawTransactions } from "../db/schema";

/**
 * The pot a transaction moved money to or from, as the provider names it: Monzo puts the pot's id in
 * `metadata.pot_id`, Starling the space's id in `counterPartyUid`. Only ids of pots we know are ever matched.
 */
export const potRef = sql<string | null>`coalesce(${rawTransactions.payload}->'metadata'->>'pot_id', ${rawTransactions.payload}->>'counterPartyUid')`;
