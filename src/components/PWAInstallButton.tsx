import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showIOSGuide]);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install KinoFrame app"
        className={
          className ||
          `h-9 px-3 rounded-lg bg-[#e11d48]/10 text-[#e11d48] hover:bg-[#e11d48] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
            compact ? 'px-2.5' : ''
          }`
        }
      >
        <Download className="w-4 h-4" />
        {!compact && <span>Install app</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Install KinoFrame on iPhone or iPad"
          className={
            className ||
            `h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-[#e11d48] hover:text-[#e11d48] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              compact ? 'px-2.5' : ''
            }`
          }
        >
          <Download className="w-4 h-4" />
          {!compact && <span>Install</span>}
        </button>

        {showIOSGuide &&
          createPortal(
            <div
              className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
              onClick={() => setShowIOSGuide(false)}
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-6 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3
                    id="ios-install-title"
                    className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50"
                  >
                    Install KinoFrame
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    aria-label="Close install instructions"
                    className="p-1 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <ol className="mt-3 space-y-2.5 text-sm text-zinc-600 dark:text-zinc-300 list-decimal list-inside">
                  <li>
                    Tap the{' '}
                    <strong className="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100">
                      <Share className="w-3.5 h-3.5 inline" /> Share
                    </strong>{' '}
                    button in Safari.
                  </li>
                  <li>
                    Scroll down and tap{' '}
                    <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Add to Home Screen
                    </strong>
                    .
                  </li>
                  <li>
                    Tap{' '}
                    <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Add
                    </strong>{' '}
                    to launch KinoFrame full-screen.
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-5 w-full h-10 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] transition-colors cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return null;
}
