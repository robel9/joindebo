import { ImageResponse } from 'next/og';

/**
 * The Debo mark (the two cards with the tick from brand/debo-logo.svg) on the brand green, as a PNG
 * for the install manifest and the iPhone home screen. "?maskable=1" leaves the safe margin that
 * Android cuts its own shape from; the plain icon has rounded corners.
 */
const MARK = '<g transform="scale(0.5)"><g transform="translate(-1 1)"><defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><rect width="200" height="200" fill="#fff"/><polyline points="58,118 82,142 122,92" fill="none" stroke="#000" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/></mask><mask id="n" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><rect width="200" height="200" fill="#fff"/><rect x="22" y="64" width="116" height="116" rx="28" fill="#000" stroke="#000" stroke-width="14"/></mask></defs><rect x="66" y="24" width="108" height="108" rx="26" fill="rgba(245,218,191,0.42)" mask="url(#n)"/><rect x="28" y="70" width="104" height="104" rx="24" fill="#F5DABF" mask="url(#m)"/></g></g>';
const svg = (maskable: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${maskable ? '-26 -26 152 152' : '0 0 100 100'}">` +
  `<rect x="-26" y="-26" width="152" height="152" rx="${maskable ? 0 : 22}" fill="#0F3D3A"/>` +
  `<g transform="translate(-1 -1)">${MARK}</g></svg>`;

export async function GET(req: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = Number((await params).size);
  const size = n === 180 || n === 192 || n === 512 ? n : 192;
  const maskable = new URL(req.url).searchParams.has('maskable');
  const src = `data:image/svg+xml;base64,${Buffer.from(svg(maskable)).toString('base64')}`;
  return new ImageResponse(
    (<img src={src} width={size} height={size} alt="" />),
    { width: size, height: size, headers: { 'Cache-Control': 'public, max-age=86400' } },
  );
}
