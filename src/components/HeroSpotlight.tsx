import { useState } from 'react';
import { Check, Clock, Play } from 'lucide-react';
import { formatTimeAgo, formatViews } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { Video } from '../types';
import { ThumbnailArt } from './ThumbnailArt';

interface HeroSpotlightProps {
  videos: Video[];
  pinnedVideoId?: string;
  watchLaterIds: Set<string>;
  onPlay: (video: Video) => void;
  onOpenChannel: (channelId: string) => void;
  onToggleWatchLater: (video: Video) => void;
}

export function HeroSpotlight({
  videos,
  pinnedVideoId,
  watchLaterIds,
  onPlay,
  onOpenChannel,
  onToggleWatchLater,
}: HeroSpotlightProps) {
  const { t } = useI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const pinned = pinnedVideoId ? videos.find((v) => v.id === pinnedVideoId) : undefined;
  const featured = pinned
    ? [pinned, ...videos.filter((v) => v.id !== pinned.id)].slice(0, 3)
    : videos.slice(0, 3);
  if (featured.length === 0) return null;

  const video = featured[activeIndex % featured.length];
  const isPinned = Boolean(pinned && video.id === pinned.id);
  const isSaved = watchLaterIds.has(video.id);

  return (
    <section
      aria-label="Featured video"
      className="mt-5 mb-8 grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden bg-white dark:bg-[#131317] border border-zinc-200/80 dark:border-zinc-800/80 items-stretch"
    >
      {/* Left visual frame */}
      <button
        type="button"
        onClick={() => onPlay(video)}
        className="group relative lg:col-span-7 aspect-video lg:aspect-auto lg:min-h-[340px] w-full overflow-hidden bg-zinc-900 cursor-pointer text-left"
      >
        <ThumbnailArt
          src={video.thumbnailUrl}
          theme={video.thumbnailTheme}
          title={video.title}
          category={video.category}
          imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
        <span className="absolute bottom-4 left-4 w-12 h-12 rounded-full bg-[#e11d48] text-white flex items-center justify-center shadow-lg transition-transform duration-200 group-hover:scale-105">
          <Play className="w-5 h-5 fill-white ml-0.5" />
        </span>
        <span className="absolute bottom-4 right-4 px-2 py-0.5 rounded bg-black/80 text-white text-xs font-medium font-mono-num">
          {video.duration}
        </span>
      </button>

      {/* Right editorial details */}
      <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
        <div>
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-2 flex-wrap">
            <span className="text-[#e11d48] font-semibold">
              {isPinned ? t('pinnedByAdmin') : t('featured')}
            </span>
            <span aria-hidden="true">·</span>
            <span>{video.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{formatViews(video.viewsCount)}</span>
          </div>

          <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 leading-tight text-balance">
            {video.title}
          </h1>

          <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-3">
            {video.description}
          </p>

          <button
            type="button"
            onClick={() => onOpenChannel(video.channelId)}
            className="mt-4 inline-flex items-center gap-2.5 group cursor-pointer"
          >
            <span
              className="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
              style={{ backgroundColor: video.channelAvatarColor || '#e11d48' }}
            >
              {video.channelName.slice(0, 1).toUpperCase()}
            </span>
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-[#e11d48] transition-colors">
              {video.channelName}
            </span>
            <span aria-hidden="true" className="text-zinc-400 text-xs">
              ·
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {formatTimeAgo(video.createdAtMs)}
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => onPlay(video)}
              className="h-10 px-5 rounded-lg bg-[#e11d48] text-white text-sm font-medium flex items-center gap-2 hover:bg-[#be123c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-white" />
              {t('watchNow')}
            </button>
            <button
              type="button"
              onClick={() => onToggleWatchLater(video)}
              className={`h-10 px-4 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isSaved
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              {isSaved ? <Check className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
              {isSaved ? t('saved') : t('watchLater')}
            </button>
          </div>

          {featured.length > 1 && (
            <div className="flex items-center gap-2 pt-4 border-t border-zinc-200/70 dark:border-zinc-800/70">
              {featured.map((item, idx) => {
                const selected = idx === activeIndex % featured.length;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Show featured video ${idx + 1}: ${item.title}`}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      selected
                        ? 'w-7 bg-[#e11d48]'
                        : 'w-2.5 bg-zinc-300 dark:bg-zinc-700 hover:bg-zinc-400 dark:hover:bg-zinc-500'
                    }`}
                  />
                );
              })}
              <span className="ml-auto text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
                0{(activeIndex % featured.length) + 1} / 0{featured.length}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
