import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Check,
  Clock,
  EyeOff,
  ListPlus,
  MoreVertical,
  Trash2,
  VolumeX,
} from 'lucide-react';
import { formatClock, formatTimeAgo, formatViews } from '../lib/format';
import { normalizeMediaUrl } from '../lib/mediaDiagnostics';
import { Video } from '../types';
import { ThumbnailArt } from './ThumbnailArt';
import { VideoFramePoster } from './VideoFramePoster';

interface VideoCardProps {
  video: Video;
  onPlay: (video: Video) => void;
  onOpenChannel?: (channelId: string) => void;
  isVerified?: boolean;
  isSavedWatchLater?: boolean;
  onToggleWatchLater?: (video: Video) => void;
  onAddToQueue?: (video: Video) => void;
  onHideVideo?: (video: Video) => void;
  onMuteChannel?: (channelId: string, channelName: string) => void;
  onDeleteVideo?: (video: Video) => void;
  progressSeconds?: number;
  compact?: boolean;
}

export function VideoCard({
  video,
  onPlay,
  onOpenChannel,
  isVerified = false,
  isSavedWatchLater = false,
  onToggleWatchLater,
  onAddToQueue,
  onHideVideo,
  onMuteChannel,
  onDeleteVideo,
  progressSeconds = 0,
  compact = false,
}: VideoCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoverPreview, setHoverPreview] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [scrubPct, setScrubPct] = useState<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPreviewFailed(false);
  }, [video.id, video.videoUrl, video.localBlobUrl]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const previewSrc = normalizeMediaUrl(video.localBlobUrl || video.videoUrl).url;
  const canHoverPreview =
    !compact && !previewFailed && video.embedType === 'mp4' && Boolean(previewSrc);

  const startHoverPreview = () => {
    if (!canHoverPreview) return;
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => setHoverPreview(true), 250);
  };

  const stopHoverPreview = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoverPreview(false);
    setScrubPct(null);
  };

  const handlePreviewMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canHoverPreview) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setScrubPct(pct);
    const el = previewVideoRef.current;
    if (el && Number.isFinite(el.duration) && el.duration > 0) {
      try {
        el.currentTime = pct * el.duration;
      } catch {
        // Ignore seek errors before metadata loads
      }
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  const hasMenu = Boolean(
    onAddToQueue || onToggleWatchLater || onHideVideo || onMuteChannel || onDeleteVideo
  );

  const progressPct =
    progressSeconds > 0 && video.durationSeconds > 0
      ? Math.min(100, Math.max(4, Math.round((progressSeconds / video.durationSeconds) * 100)))
      : 0;

  const renderMenu = () =>
    hasMenu ? (
      <div className="relative shrink-0" ref={menuRef}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((v) => !v);
          }}
          aria-label={`More options for ${video.title}`}
          className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/80 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
        >
          <MoreVertical className="w-4 h-4" />
        </button>

        {menuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 mt-1 w-48 rounded-xl bg-white dark:bg-[#16161b] border border-zinc-200 dark:border-zinc-800 shadow-xl py-1.5 z-30"
          >
            {onAddToQueue && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onAddToQueue(video);
                }}
                className="w-full px-3 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
              >
                <ListPlus className="w-4 h-4 text-zinc-500" />
                Add to queue
              </button>
            )}
            {onToggleWatchLater && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleWatchLater(video);
                }}
                className="w-full px-3 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
              >
                {isSavedWatchLater ? (
                  <Check className="w-4 h-4 text-[#e11d48]" />
                ) : (
                  <Clock className="w-4 h-4 text-zinc-500" />
                )}
                {isSavedWatchLater ? 'Remove Watch later' : 'Save to Watch later'}
              </button>
            )}
            {onHideVideo && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onHideVideo(video);
                }}
                className="w-full px-3 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
              >
                <EyeOff className="w-4 h-4 text-zinc-500" />
                Hide this video
              </button>
            )}
            {onMuteChannel && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onMuteChannel(video.channelId, video.channelName);
                }}
                className="w-full px-3 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
              >
                <VolumeX className="w-4 h-4 text-zinc-500" />
                Mute channel
              </button>
            )}
            {onDeleteVideo && (
              <>
                <div className="my-1 border-t border-zinc-200/80 dark:border-zinc-800" />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeleteVideo(video);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-[#e11d48] hover:bg-[#e11d48]/10 flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete video
                </button>
              </>
            )}
          </div>
        )}
      </div>
    ) : null;

  if (compact) {
    return (
      <article className="group flex gap-3 items-start rounded-xl p-1 -m-1 hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50 transition-colors">
        <button
          type="button"
          onClick={() => onPlay(video)}
          className="relative w-40 sm:w-44 aspect-video shrink-0 rounded-lg overflow-hidden bg-zinc-200 dark:bg-zinc-900 cursor-pointer"
        >
          {video.embedType === 'mp4' && (video.localBlobUrl || previewSrc) ? (
            <VideoFramePoster
              videoUrl={video.localBlobUrl || previewSrc}
              title={video.title}
              theme={video.thumbnailTheme}
              category={video.category}
              fallbackSrc={video.thumbnailUrl}
              imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <ThumbnailArt
              src={video.thumbnailUrl}
              theme={video.thumbnailTheme}
              title={video.title}
              category={video.category}
              imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
            />
          )}
          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] font-medium font-mono-num">
            {video.duration}
          </span>
          {progressPct > 0 && (
            <span className="absolute inset-x-0 bottom-0 h-[3px] bg-white/25">
              <span
                className="block h-full bg-[#e11d48]"
                style={{ width: `${progressPct}%` }}
              />
            </span>
          )}
        </button>

        <div className="flex-1 min-w-0 py-0.5">
          <div className="flex items-start gap-1">
            <button
              type="button"
              onClick={() => onPlay(video)}
              className="flex-1 min-w-0 text-left text-sm font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug hover:text-[#e11d48] dark:hover:text-[#fb7185] transition-colors cursor-pointer"
            >
              {video.title}
            </button>
            {renderMenu()}
          </div>
          <button
            type="button"
            onClick={() => onOpenChannel?.(video.channelId)}
            className="mt-1 block text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 truncate cursor-pointer"
          >
            {video.channelName}
          </button>
          <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 font-mono-num flex items-center gap-1.5 truncate">
            <span>{formatViews(video.viewsCount)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatTimeAgo(video.createdAtMs)}</span>
          </div>
          {onDeleteVideo && (
            <div className="mt-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteVideo(video);
                }}
                aria-label={`Delete ${video.title}`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[#e11d48] bg-[#e11d48]/10 hover:bg-[#e11d48] hover:text-white transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </article>
    );
  }

  return (
    <article className="group flex flex-col">
      <div
        onMouseEnter={startHoverPreview}
        onMouseMove={handlePreviewMouseMove}
        onMouseLeave={stopHoverPreview}
        className="relative aspect-video w-full rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-900"
      >
        <button
          type="button"
          onClick={() => onPlay(video)}
          aria-label={`Play ${video.title}`}
          className="block w-full h-full cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e11d48]"
        >
          {video.embedType === 'mp4' && (video.localBlobUrl || previewSrc) ? (
            <VideoFramePoster
              videoUrl={video.localBlobUrl || previewSrc}
              title={video.title}
              theme={video.thumbnailTheme}
              category={video.category}
              fallbackSrc={video.thumbnailUrl}
              imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <ThumbnailArt
              src={video.thumbnailUrl}
              theme={video.thumbnailTheme}
              title={video.title}
              category={video.category}
              imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
            />
          )}
          {hoverPreview && canHoverPreview && (
            <video
              ref={previewVideoRef}
              key={video.id}
              src={previewSrc}
              preload="metadata"
              muted
              autoPlay
              loop
              playsInline
              onError={() => {
                setPreviewFailed(true);
                setHoverPreview(false);
              }}
              className="pointer-events-none absolute inset-0 w-full h-full object-cover"
            />
          )}
        </button>

        {hoverPreview && scrubPct !== null && video.durationSeconds > 0 && (
          <>
            <span className="pointer-events-none absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/85 text-white text-[11px] font-medium font-mono-num">
              {formatClock(scrubPct * video.durationSeconds)}
            </span>
            <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/30">
              <span
                className="block h-full bg-[#e11d48]"
                style={{ width: `${Math.round(scrubPct * 100)}%` }}
              />
            </span>
          </>
        )}

        {onToggleWatchLater && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatchLater(video);
            }}
            aria-label={isSavedWatchLater ? 'Remove from Watch later' : 'Save to Watch later'}
            title={isSavedWatchLater ? 'Saved to Watch later' : 'Watch later'}
            className="absolute top-2.5 right-2.5 w-8 h-8 rounded-lg bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-black cursor-pointer"
          >
            {isSavedWatchLater ? (
              <Check className="w-4 h-4 text-[#fb7185]" />
            ) : (
              <Clock className="w-4 h-4" />
            )}
          </button>
        )}

        {video.visibility === 'scheduled' &&
          video.scheduledAtMs &&
          video.scheduledAtMs <= Date.now() && (
            <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#e11d48] text-white text-[10px] font-bold uppercase tracking-wide inline-flex items-center gap-1 shadow">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              Live
            </span>
          )}

        <span className="pointer-events-none absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] font-medium font-mono-num">
          {video.duration}
        </span>

        {progressPct > 0 && (
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/30">
            <span
              className="block h-full bg-[#e11d48]"
              style={{ width: `${progressPct}%` }}
            />
          </span>
        )}
      </div>

      <div className="mt-3 flex gap-3 items-start">
        <button
          type="button"
          onClick={() => onOpenChannel?.(video.channelId)}
          aria-label={`Open channel ${video.channelName}`}
          className="w-9 h-9 rounded-full shrink-0 text-white text-sm font-semibold flex items-center justify-center mt-0.5 cursor-pointer hover:opacity-90 transition-opacity"
          style={{ backgroundColor: video.channelAvatarColor || '#e11d48' }}
        >
          {video.channelName.slice(0, 1).toUpperCase()}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-1">
            <button
              type="button"
              onClick={() => onPlay(video)}
              className="flex-1 min-w-0 text-left text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-2 hover:text-[#e11d48] dark:hover:text-[#fb7185] transition-colors cursor-pointer"
            >
              {video.title}
            </button>
            {renderMenu()}
          </div>

          <button
            type="button"
            onClick={() => onOpenChannel?.(video.channelId)}
            className="mt-1 inline-flex items-center gap-1 text-[13px] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors max-w-full cursor-pointer"
          >
            <span className="truncate">{video.channelName}</span>
            {isVerified && (
              <BadgeCheck
                className="w-3.5 h-3.5 text-sky-500 shrink-0"
                aria-label="Verified creator"
              />
            )}
          </button>

          <div className="text-[13px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 flex-wrap">
            <span className="font-mono-num">{formatViews(video.viewsCount)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatTimeAgo(video.createdAtMs)}</span>
          </div>
          {onDeleteVideo && (
            <div className="mt-2 flex items-center justify-end">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteVideo(video);
                }}
                aria-label={`Delete ${video.title}`}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-semibold text-[#e11d48] bg-[#e11d48]/10 hover:bg-[#e11d48] hover:text-white transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
