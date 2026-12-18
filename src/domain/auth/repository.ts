import type { NewPasskey, Passkey } from "./passkey";

/** Port: storage for passkeys. Implemented in src/data/auth. */
export interface PasskeyRepository {
  count(): Promise<number>;
  list(): Promise<Passkey[]>;
  findById(id: string): Promise<Passkey | null>;
  add(passkey: NewPasskey): Promise<void>;
  /** Save the new signature counter and when the passkey was used. */
  recordUse(id: string, counter: number, at: Date): Promise<void>;
}
