import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { PWAPlatform, usePWAInstall } from '../hooks/usePWAInstall';
import { useI18n } from '../lib/i18n';

const DISMISS_STORAGE_KEY = 'kinoframe_pwa_sidebar_dismissed';

interface SidebarPWABannerProps {
  expanded: boolean;
  onAction?: () => void;
}

const PLATFORM_TABS: { id: PWAPlatform; label: string }[] = [
  { id: 'ios', label: 'iPhone / iPad' },
  { id: 'android', label: 'Android' },
  { id: 'desktop', label: 'Desktop' },
];

function loadDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function SidebarPWABanner({ expanded, onAction }: SidebarPWABannerProps) {
  const { t } = useI18n();
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => loadDismissed());
  const [guideOpen, setGuideOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<PWAPlatform>(platform);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    setActiveTab(platform);
  }, [platform]);

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  if (isInstalled || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // Ignore storage failures
    }
  };

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      setInstalling(true);
      try {
        const accepted = await install();
        if (accepted) {
          onAction?.();
        }
      } finally {
        setInstalling(false);
      }
      return;
    }
    setActiveTab(platform);
    setGuideOpen(true);
  };

  const modal =
    guideOpen &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        onClick={() => setGuideOpen(false)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-guide-title"
      >
        <div
          className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-6 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-[#0b0b0e] shrink-0">
                <img
                  src="/pwa-192x192.png"
                  alt="KinoFrame app icon"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <h2
                  id="pwa-guide-title"
                  className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50 leading-tight"
                >
                  Install KinoFrame
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Full-screen app with offline shell access
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              aria-label="Close install guide"
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800">
            {PLATFORM_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-3 text-sm text-zinc-700 dark:text-zinc-300">
            {activeTab === 'ios' && (
              <ol className="space-y-3">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open KinoFrame in <strong className="font-semibold text-zinc-900 dark:text-zinc-100">Safari</strong>, then tap the{' '}
                    <strong className="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100">
                      <Share className="w-3.5 h-3.5 inline" /> Share
                    </strong>{' '}
                    button in the toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and select{' '}
                    <strong className="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100">
                      <PlusSquare className="w-3.5 h-3.5 inline" /> Add to Home Screen
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Tap <strong className="font-semibold text-zinc-900 dark:text-zinc-100">Add</strong> in the top-right corner to launch KinoFrame like a native app.
                  </span>
                </li>
              </ol>
            )}

            {activeTab === 'android' && (
              <ol className="space-y-3">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Tap the{' '}
                    <strong className="inline-flex items-center gap-0.5 font-semibold text-zinc-900 dark:text-zinc-100">
                      <MoreVertical className="w-3.5 h-3.5 inline" /> Menu
                    </strong>{' '}
                    button in Chrome or Edge.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Choose{' '}
                    <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Install app
                    </strong>{' '}
                    or{' '}
                    <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Add to Home screen
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Confirm <strong className="font-semibold text-zinc-900 dark:text-zinc-100">Install</strong> to add the KinoFrame icon to your app drawer.
                  </span>
                </li>
              </ol>
            )}

            {activeTab === 'desktop' && (
              <ol className="space-y-3">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    In <strong className="font-semibold text-zinc-900 dark:text-zinc-100">Chrome or Edge</strong>, look for the{' '}
                    <strong className="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100">
                      <Monitor className="w-3.5 h-3.5 inline" /> Install icon
                    </strong>{' '}
                    at the right side of the address bar.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Or open the browser menu and select{' '}
                    <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Install KinoFrame
                    </strong>
                    . On Safari, use <strong className="font-semibold text-zinc-900 dark:text-zinc-100">File → Add to Dock</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#e11d48]/12 text-[#e11d48] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Launch KinoFrame in its own standalone window with offline shell caching ready.
                  </span>
                </li>
              </ol>
            )}

            <div className="mt-4 flex items-center gap-2 rounded-xl bg-zinc-100 dark:bg-zinc-900/90 border border-zinc-200/70 dark:border-zinc-800 px-3 py-2.5 text-xs text-zinc-600 dark:text-zinc-400">
              <WifiOff className="w-4 h-4 text-[#e11d48] shrink-0" />
              <span>
                The app shell and cached artwork remain accessible even when your connection drops.
              </span>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-2">
            {isInstallable && (
              <button
                type="button"
                disabled={installing}
                onClick={() => void handlePrimaryClick()}
                className="flex-1 h-10 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {installing ? 'Installing...' : 'Install now'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className={`${
                isInstallable ? 'px-4' : 'w-full'
              } h-10 rounded-lg ${
                isInstallable
                  ? 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                  : 'bg-[#e11d48] text-white hover:bg-[#be123c]'
              } text-sm font-medium transition-colors cursor-pointer`}
            >
              {isInstallable ? 'Close' : 'Got it'}
            </button>
          </div>
        </div>
      </div>,
      document.body
    );

  if (!expanded) {
    return (
      <>
        <div className="mt-auto pt-3 border-t border-zinc-200/70 dark:border-zinc-800/70">
          <button
            type="button"
            onClick={() => void handlePrimaryClick()}
            title="Install KinoFrame for offline access"
            aria-label="Install KinoFrame app"
            className="w-full flex flex-col items-center gap-1 px-1 py-2.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-[#e11d48]/10 hover:text-[#e11d48] transition-colors cursor-pointer"
          >
            <Download className="w-[18px] h-[18px] shrink-0 text-[#e11d48]" />
            <span className="text-[11px] font-medium whitespace-nowrap">Install</span>
          </button>
        </div>
        {modal}
      </>
    );
  }

  return (
    <>
      <div className="mt-auto pt-3">
        <div className="relative rounded-xl border border-zinc-200/90 dark:border-zinc-800 bg-gradient-to-br from-white via-zinc-50 to-rose-50/70 dark:from-[#16161c] dark:via-[#141418] dark:to-[#221118] p-3.5 shadow-sm">
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install app banner"
            className="absolute top-2 right-2 p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-start gap-2.5 pr-4">
            <div className="w-9 h-9 rounded-lg bg-[#e11d48]/12 text-[#e11d48] flex items-center justify-center shrink-0">
              {platform === 'desktop' ? (
                <Download className="w-4.5 h-4.5" />
              ) : (
                <Smartphone className="w-4.5 h-4.5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-50 leading-tight">
                {t('installApp')}
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                {t('installDesc')}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={installing}
            onClick={() => void handlePrimaryClick()}
            className="mt-3 w-full h-8 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {installing
                ? 'Installing...'
                : isInstallable
                ? t('installBtn')
                : t('installGuide')}
            </span>
          </button>
        </div>
      </div>
      {modal}
    </>
  );
}
