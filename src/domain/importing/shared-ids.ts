/**
 * Banks whose CSV exports carry the same transaction ids as their API. Only for these can an
 * imported account and a live connection safely share one account: overlapping rows merge by id.
 * Others (Starling exports have no ids) would double up, so they stay separate until cross-source
 * duplicate detection exists.
 */
const SHARED_ID_INSTITUTIONS = new Set(["monzo"]);

export function exportsShareProviderIds(institutionId: string): boolean {
  return SHARED_ID_INSTITUTIONS.has(institutionId);
}
