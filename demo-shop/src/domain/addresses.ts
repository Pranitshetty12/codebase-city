export interface BillingParty {
  name: string;
  company: string | null;
}

/** The name printed on an invoice. */
export function billingName(party: BillingParty): string {
  return party.company ? `${party.company.trim()} (${party.name})` : party.name;
}
