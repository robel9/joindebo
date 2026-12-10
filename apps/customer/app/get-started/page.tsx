import type { Metadata } from 'next';
import { GetStarted } from './get-started';

export const metadata: Metadata = { title: 'Get started · Join Debo' };

/** /get-started: every "Get started" button on the front page opens this. Business owner or staff? */
export default function Page() {
  return <GetStarted />;
}
