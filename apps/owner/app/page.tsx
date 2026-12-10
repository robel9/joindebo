import { OwnerAuth } from './owner-auth';

/**
 * Business sign-in for owners and branch managers. The front page links here
 * with ?start=1, which skips the merchant landing page and the language wheel (sign-in opens;
 * with ?cat= from the business questions, the account form opens instead, without asking the kind
 * of business again; ?kind= carries what the owner typed for "Other").
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ start?: string; cat?: string; kind?: string }> }) {
  const { start, cat, kind } = await searchParams;
  return <OwnerAuth fromHome={Boolean(start)} initialCat={cat} initialKind={kind} />;
}
