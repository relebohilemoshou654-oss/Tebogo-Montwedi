import React, { useState } from 'react';
import { Check, ChevronRight, Copy, Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { copyToClipboard } from '../platform/capabilities';

interface PWAInstallButtonProps {
  compact?: boolean;
  variant?: 'default' | 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  variant = 'default',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, installUrl, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (isInstalled) return null;

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonLabel = isInstallable
    ? compact || variant === 'header'
      ? 'Install'
      : isAndroid
      ? 'Install Android App'
      : 'Install App'
    : variant === 'header'
    ? 'Install'
    : isIOS
    ? 'Install iOS App'
    : isAndroid
    ? 'Install App'
    : 'Install App';

  return (
    <>
      {variant === 'card' ? (
        <button
          type="button"
          onClick={() => void handleAction()}
          className="dope-pill-row w-full rounded-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#00B7FF] transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#087BFF]/20 border border-[#00B7FF]/45 flex items-center justify-center text-[#00B7FF] shrink-0">
              {isInstallable ? <Download className="w-5 h-5" /> : <Smartphone className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold tracking-wider uppercase text-white">
                {isInstallable ? 'INSTALL ROBOT APP' : 'INSTALL ON ANDROID & iOS'}
              </p>
              <p className="text-xs text-[#C5D0DF] truncate">
                {isInstallable
                  ? 'Tap to install DOPE CLOUD TRADING on your device'
                  : isInIframe
                  ? 'Open app link in Chrome or Safari to install icon'
                  : isIOS
                  ? 'Tap Share → Add to Home Screen on iPhone'
                  : 'Add DOPE CLOUD TRADING to your home screen'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#00B7FF] shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleAction()}
          className={
            isInstallable
              ? 'dope-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px]'
              : 'inline-flex items-center gap-1.5 rounded-xl border border-[#087BFF]/45 bg-[#0A1224] px-3 py-2 text-xs font-semibold text-white hover:border-[#00B7FF] transition-colors whitespace-nowrap shrink-0 min-h-[38px]'
          }
        >
          {isInstallable ? (
            <Download className="w-3.5 h-3.5" />
          ) : (
            <Smartphone className="w-3.5 h-3.5 text-[#00B7FF]" />
          )}
          <span>{buttonLabel}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="dope-card-elevated w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="install-guide-title" className="font-display text-lg font-bold text-white">
                  Install DOPE CLOUD TRADING App
                </h3>
                <p className="mt-1 text-xs text-[#C5D0DF]">
                  Install the robot onto your Android, iPhone, or desktop home screen.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#C5D0DF] hover:bg-white/5 hover:text-white"
                aria-label="Close install guide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isInIframe && installUrl && (
              <div className="rounded-xl border border-[#00B7FF]/45 bg-[#087BFF]/15 p-4 space-y-3 text-xs">
                <p className="font-semibold text-white">
                  Open Direct App Link to Trigger Install
                </p>
                <p className="text-[#C5D0DF]">
                  Browser install prompts are blocked inside preview frames. Open the direct link in Chrome or Safari, then tap Install.
                </p>
                <a
                  href={installUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="dope-btn-primary w-full rounded-xl py-2.5 px-4 text-xs font-semibold inline-flex items-center justify-center gap-2 min-h-[42px]"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open Installable App in Browser</span>
                </a>
              </div>
            )}

            <div className="space-y-3 text-xs text-[#C5D0DF]">
              <div
                className={`rounded-xl border p-4 space-y-1.5 ${
                  isAndroid ? 'border-[#00B7FF]/50 bg-[#087BFF]/10' : 'border-[#087BFF]/25 bg-[#05070D]/80'
                }`}
              >
                <p className="font-semibold text-white">Android (Chrome / Edge / Samsung Internet)</p>
                <p>1. Open the app URL directly in Chrome on Android.</p>
                <p>
                  2. Tap <strong className="text-white">Install</strong> in the header or tap Chrome menu (⋮) →{' '}
                  <strong className="text-white">Install app</strong> /{' '}
                  <strong className="text-white">Add to Home screen</strong>.
                </p>
                <p>3. Launch DOPE CLOUD from your home screen icon.</p>
              </div>

              <div
                className={`rounded-xl border p-4 space-y-1.5 ${
                  isIOS ? 'border-[#00B7FF]/50 bg-[#087BFF]/10' : 'border-[#087BFF]/25 bg-[#05070D]/80'
                }`}
              >
                <p className="font-semibold text-white">iOS — iPhone &amp; iPad (Safari)</p>
                <p>
                  1. Open the app URL in <strong className="text-white">Safari</strong>.
                </p>
                <p>
                  2. Tap the <strong className="text-white">Share</strong> button at the bottom of Safari.
                </p>
                <p>
                  3. Scroll down and tap <strong className="text-white">Add to Home Screen</strong> →{' '}
                  <strong className="text-white">Add</strong>.
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#05070D]/70 p-3.5 space-y-2">
                <p className="font-semibold text-white">App Install Link</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate font-mono text-[11px] text-[#00B7FF] bg-[#0A1224] px-2.5 py-2 rounded-lg border border-white/10">
                    {installUrl}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(installUrl);
                      if (ok) {
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      }
                    }}
                    className="rounded-lg bg-[#087BFF] hover:bg-[#00B7FF] px-3 py-2 text-xs font-semibold text-white inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl border border-white/15 bg-[#05070D] py-2.5 text-xs font-semibold text-[#C5D0DF] hover:text-white min-h-[42px]"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};
