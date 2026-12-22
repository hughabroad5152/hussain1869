import { useState } from 'react';
import { AlertTriangle, Info, Megaphone, X } from 'lucide-react';
import { sanitizeOptionalUrl } from '../lib/format';
import { SiteAnnouncement } from '../types';

interface AnnouncementBannerProps {
  announcement: SiteAnnouncement | null;
}

export function AnnouncementBanner({ announcement }: AnnouncementBannerProps) {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  if (!announcement || !announcement.enabled || !announcement.message.trim()) {
    return null;
  }

  const key = `${announcement.updatedAtMs}:${announcement.message}`;
  if (dismissedKey === key) return null;

  const toneClasses =
    announcement.tone === 'warn'
      ? 'bg-amber-500/15 border-amber-500/30 text-amber-900 dark:text-amber-200'
      : announcement.tone === 'promo'
      ? 'bg-[#e11d48]/10 border-[#e11d48]/25 text-zinc-900 dark:text-rose-100'
      : 'bg-sky-500/10 border-sky-500/25 text-sky-950 dark:text-sky-100';

  const Icon =
    announcement.tone === 'warn'
      ? AlertTriangle
      : announcement.tone === 'promo'
      ? Megaphone
      : Info;

  const safeLinkUrl = announcement.linkUrl
    ? sanitizeOptionalUrl(announcement.linkUrl)
    : '';

  return (
    <div
      role="region"
      aria-label="Site announcement"
      className={`border-b px-4 sm:px-6 py-2 text-xs sm:text-[13px] ${toneClasses}`}
    >
      <div className="max-w-[1680px] mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="w-4 h-4 shrink-0" />
          <p className="font-medium truncate sm:whitespace-normal">{announcement.message}</p>
          {safeLinkUrl && announcement.linkLabel && (
            <a
              href={safeLinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 font-semibold underline underline-offset-2 hover:opacity-80"
            >
              {announcement.linkLabel}
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={() => setDismissedKey(key)}
          aria-label="Dismiss announcement"
          className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
