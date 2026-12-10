import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import { parseLegal } from '../legal/legal-doc';
import { LegalPage } from '../legal/legal-page';

export const metadata: Metadata = { title: 'Privacy policy · Join Debo' };
// Read at build time: the text lives in app/legal/privacy.en.md (docs/ is not in the site's build).
export const dynamic = 'force-static';

/** /privacy: the Privacy policy draft (DECISIONS 2026-12-10, Open list). Linked from the sign-up tick boxes. */
export default function Page() {
  return <LegalPage blocks={parseLegal(readFileSync(path.join(process.cwd(), 'app/legal/privacy.en.md'), 'utf8'))} />;
}
