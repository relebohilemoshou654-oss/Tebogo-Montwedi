// Cross-platform capability abstraction isolating Web/PWA, Android (Capacitor), and future iOS runtimes.

export type RuntimePlatform = 'web' | 'android-pwa' | 'ios-pwa' | 'capacitor-android' | 'capacitor-ios';

export function detectRuntimePlatform(): RuntimePlatform {
  if (typeof window === 'undefined') return 'web';
  const win = window as unknown as {
    Capacitor?: { getPlatform?: () => string; isNativePlatform?: () => boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) {
    const plat = win.Capacitor.getPlatform?.();
    if (plat === 'android') return 'capacitor-android';
    if (plat === 'ios') return 'capacitor-ios';
  }
  const ua = window.navigator.userAgent.toLowerCase();
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  if (/iphone|ipad|ipod/.test(ua) && isStandalone) return 'ios-pwa';
  if (/android/.test(ua) && isStandalone) return 'android-pwa';
  return 'web';
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function buildWhatsAppSupportUrl(phoneRaw: string, message: string): string {
  let digits = phoneRaw.replace(/[^0-9]/g, '');
  if (!digits) return '#';
  if (digits.length === 10 && digits.startsWith('0')) {
    digits = `27${digits.slice(1)}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
