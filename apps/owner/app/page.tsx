import { OwnerAuth } from './owner-auth';

/**
 * Business sign-in for owners and branch managers. The front page links here
 * with ?start=1, which skips the merchant landing page and the language wheel (sign-in opens;
 * with ?cat= from the business questions, the account form opens instead, without asking the kind
 * of business again; ?kind= carries what the owner typed for "Other"). ?signin=1 ("I already have an
 * account" on /get-started/business) opens sign-in, or the app at once when still signed in.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ start?: string; signin?: string; cat?: string; kind?: string }> }) {
  const { start, signin, cat, kind } = await searchParams;
  return <OwnerAuth fromHome={Boolean(start)} signIn={Boolean(signin)} initialCat={cat} initialKind={kind} />;
}
