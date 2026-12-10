import type { Metadata } from 'next';
import { BusinessSteps } from './business';

export const metadata: Metadata = { title: 'Your business · Join Debo' };

/** /get-started/business: three quick questions after "I'm a business owner", then the owner sign-up. */
export default function Page() {
  return <BusinessSteps />;
}
