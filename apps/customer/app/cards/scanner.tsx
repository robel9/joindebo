'use client';

import { useEffect, useRef } from 'react';
// jsQR is the staff app's QR reader too (apps/staff/app/camera.tsx).
import jsQR from 'jsqr';

/**
 * Main board "Scan QR code": point the camera at a shop's QR to open its page. Reads with the browser's
 * own BarcodeDetector where there is one (Chrome on Android) and with jsQR everywhere else (Windows,
 * iPhone). If the camera is refused or missing, onDenied goes back to the code.
 */
type Lfn = (k: string, v?: Record<string, string | number>, n?: number) => string;

/**
 * A QR's text from a video frame or a picture, with jsQR (browsers without a built-in reader: Windows,
 * iPhone). Large frames are scaled down to 800 px so reading stays quick.
 */
export function qrFromSource(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, src: CanvasImageSource, w: number, h: number): string | null {
  if (!w || !h) return null;
  const k = Math.min(1, 800 / Math.max(w, h));
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
}

/** A shop QR read from a photo (Find a shop "Choose a photo of the QR"). */
export async function qrFromPhoto(file: File): Promise<string | null> {
  const img = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return ctx ? qrFromSource(ctx, canvas, img, img.width, img.height) : null;
}

/** A shop code from what a QR holds: a link ending in /j/CODE, or the code itself. */
export function shopCodeFrom(text: string): string | null {
  const t = text.trim();
  const m = /\/j\/([A-Za-z0-9]{4,8})(?:[/?#]|$)/.exec(t) ?? /^([A-Za-z0-9]{4,8})$/.exec(t);
  return m ? m[1].toUpperCase() : null;
}

export function ShopScanner({ L, onCode, onDenied, onClose }: { L: Lfn; onCode: (code: string) => void; onDenied: () => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const done = useRef(false);
  const handler = useRef(onCode);
  handler.current = onCode;
  const denied = useRef(onDenied);
  denied.current = onDenied;

  useEffect(() => {
    type Detector = { detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> };
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    // No camera API (an old browser, or a page that is not https): the code instead.
    if (!navigator.mediaDevices?.getUserMedia) { denied.current(); return; }
    const detector = BD ? new BD({ formats: ['qr_code'] }) : null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const read = async (v: HTMLVideoElement): Promise<string | null> => {
      if (detector) return (await detector.detect(v))[0]?.rawValue ?? null;
      return ctx ? qrFromSource(ctx, canvas, v, v.videoWidth, v.videoHeight) : null;
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) { video.current.srcObject = s; video.current.play().catch(() => {}); }
        timer = window.setInterval(async () => {
          const v = video.current;
          if (done.current || !v || v.readyState < 2) return;
          try {
            const text = await read(v);
            const code = text ? shopCodeFrom(text) : null;
            if (code) { done.current = true; handler.current(code); }
          } catch { /* try the next frame */ }
        }, 300);
      })
      .catch(() => denied.current());
    return () => { stopped = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  const corner = (pos: React.CSSProperties) => <div style={{ position: 'absolute', width: 40, height: 40, boxSizing: 'border-box', ...pos }} />;
  return (
    <div role="dialog" aria-modal="true" aria-label={L('main.scanQr')} style={{ position: 'fixed', inset: 0, zIndex: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', color: '#fff', background: 'radial-gradient(circle at 50% 38%, #2e2e2e 0%, #0f0f0f 75%)', fontFamily: "'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif" }}>
      <video ref={video} muted playsInline aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.55 }} />
      <div style={{ position: 'relative', alignSelf: 'stretch', maxWidth: 390, width: '100%', margin: '0 auto', boxSizing: 'border-box', padding: '24px 13px 0', height: 68, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button type="button" onClick={onClose} aria-label={L('main.closeScanner')} style={{ width: 44, height: 44, padding: 0, border: 0, background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
        </button>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, letterSpacing: 0.7 }}>{L('main.scanQr')}</h2>
        <div style={{ width: 44, height: 44 }} />
      </div>
      <div style={{ position: 'relative', flex: 'none', width: 250, height: 250, marginTop: 110 }}>
        {corner({ top: 0, left: 0, borderTop: '4px solid #fff', borderLeft: '4px solid #fff', borderTopLeftRadius: 16 })}
        {corner({ top: 0, right: 0, borderTop: '4px solid #fff', borderRight: '4px solid #fff', borderTopRightRadius: 16 })}
        {corner({ bottom: 0, left: 0, borderBottom: '4px solid #fff', borderLeft: '4px solid #fff', borderBottomLeftRadius: 16 })}
        {corner({ bottom: 0, right: 0, borderBottom: '4px solid #fff', borderRight: '4px solid #fff', borderBottomRightRadius: 16 })}
        <div className="tc-scanline" style={{ position: 'absolute', left: 12, right: 12, top: 0, height: 2, background: '#fff', boxShadow: '0 0 12px rgba(255,255,255,0.8)' }} />
      </div>
      <p style={{ position: 'relative', flex: 'none', margin: '36px 44px 0', textAlign: 'center', fontSize: 14, lineHeight: '20px', color: '#d0d0d0' }}>{L('main.scannerHelp')}</p>
      <button type="button" onClick={onDenied} style={{ position: 'relative', flex: 'none', marginTop: 14, minHeight: 44, padding: '0 14px', border: 0, background: 'none', color: '#fff', font: "700 13px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", letterSpacing: 0.4, textDecoration: 'underline', cursor: 'pointer' }}>{L('main.cantScan')}</button>
    </div>
  );
}
