import type { Metadata } from 'next';
import { GetStarted } from './get-started';

export const metadata: Metadata = { title: 'Get started · Join Debo' };

/** /get-started: every "Get started" button on the front page opens this. Business owner or staff?
 *  With ?signin=1 (every "Sign in" link) the same two choices open the sign-in forms instead. */
export default async function Page({ searchParams }: { searchParams: Promise<{ signin?: string }> }) {
  const { signin } = await searchParams;
  return <GetStarted signIn={signin !== undefined} />;
}
