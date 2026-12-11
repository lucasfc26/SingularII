import { useEffect, useState } from 'react';

/** QR code (data URL) for a text, regenerated when the text changes. The library loads on demand. */
export function useQrCode(text: string | undefined, size = 320) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!text) return setUrl(undefined);
    let alive = true;
    import('qrcode')
      .then((QRCode) => QRCode.toDataURL(text, { width: size, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#05060A', light: '#FFFFFF' } }))
      .then((u) => alive && setUrl(u))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [text, size]);
  return url;
}
