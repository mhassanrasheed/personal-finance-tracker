import { REMITTANCE_PURPOSES } from "@/domain/model/values";
import type { RemittancePurpose } from "@/domain/model/values";

/** Each purpose keeps its colour wherever it appears, in the fixed order of the purposes. */
export const PURPOSE_COLOUR = Object.fromEntries(REMITTANCE_PURPOSES.map((p, i) => [p, `var(--purpose-${i + 1})`])) as Record<RemittancePurpose, string>;

export { REMITTANCE_PURPOSES };
