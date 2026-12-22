import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ThumbsUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatViews } from '../lib/format';
import { loadAudioPreference, saveAudioPreference } from '../lib/guestStore';
import { getMediaErrorMessage, logMediaEvent, normalizeMediaUrl } from '../lib/mediaDiagnostics';
import { Video } from '../types';
import { ThumbnailArt } from './ThumbnailArt';

interface ShortsViewProps {
  videos: Video[];
  likedIds: Set<string>;
  watchLaterIds: Set<string>;
  onToggleLike: (video: Video) => void;
  onToggleWatchLater: (video: Video) => void;
  onOpenWatch: (video: Video) => void;
  onOpenChannel: (channelId: string) => void;
}

export function ShortsView({
  videos,
  likedIds,
  watchLaterIds,
  onToggleLike,
  onToggleWatchLater,
  onOpenWatch,
  onOpenChannel,
}: ShortsViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [volume] = useState<number>(() => loadAudioPreference().volume);
  const [muted, setMuted] = useState<boolean>(() => loadAudioPreference().muted);

  const reel = videos.slice(0, 12);
  const current = reel[index % Math.max(1, reel.length)];
  const rawSrc = current ? current.localBlobUrl || current.videoUrl : '';
  const normalized = normalizeMediaUrl(rawSrc);
  const activeSrc = normalized.url;
  const webmSrc = current?.webmUrl ? normalizeMediaUrl(current.webmUrl).url : '';

  useEffect(() => {
    setPlaying(true);
    setPlaybackError(null);
    setIsBuffering(false);
    setAutoplayMutedNotice(false);
  }, [index]);

  const toggleMute = () => {
    setAutoplayMutedNotice(false);
    setMuted((prev) => {
      const next = !prev;
      const nextVol = !next && volume === 0 ? 0.8 : volume;
      saveAudioPreference({ volume: nextVol, muted: next });
      if (videoRef.current) {
        videoRef.current.muted = next;
        videoRef.current.volume = nextVol;
      }
      return next;
    });
  };

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !current || current.embedType !== 'mp4' || playbackError) return;
    el.volume = Math.max(0, Math.min(1, volume));
    el.muted = muted;
    if (playing) {
      void el.play().catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'NotAllowedError' && !el.muted) {
          el.muted = true;
          setMuted(true);
          setAutoplayMutedNotice(true);
          void el.play().catch(() => setPlaying(false));
        } else {
          setPlaying(false);
        }
      });
    } else {
      el.pause();
    }
  }, [current?.id, playing, muted, volume, playbackError, retryNonce]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setIndex((i) => Math.min(reel.length - 1, i + 1));
      } else if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reel.length, volume]);

  if (!current) {
    return (
      <div className="py-24 text-center text-sm text-zinc-500 dark:text-zinc-400">
        No short reels available right now.
      </div>
    );
  }

  const isLiked = likedIds.has(current.id);
  const isSaved = watchLaterIds.has(current.id);

  return (
    <div className="h-[calc(100vh-4rem)] w-full flex items-center justify-center gap-6 px-4 py-4 overflow-hidden">
      {/* Vertical 9:16 Stage */}
      <div className="relative h-full max-h-[760px] aspect-[9/16] rounded-2xl overflow-hidden bg-black shadow-2xl border border-zinc-800">
        {playbackError ? (
          <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-6 text-center bg-zinc-950 text-white">
            <AlertTriangle className="w-8 h-8 text-amber-400 mb-2" />
            <p className="text-xs text-white/85 leading-relaxed mb-4">{playbackError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlaybackError(null);
                  setRetryNonce((n) => n + 1);
                  setPlaying(true);
                }}
                className="h-9 px-3.5 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry stream
              </button>
              {activeSrc && (
                <a
                  href={activeSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open video
                </a>
              )}
            </div>
          </div>
        ) : current.embedType === 'mp4' && activeSrc ? (
          <video
            key={`${current.id}-${retryNonce}`}
            ref={videoRef}
            preload="auto"
            autoPlay
            loop
            playsInline
            muted={muted}
            onClick={() => setPlaying((p) => !p)}
            onPlay={() => setPlaying(true)}
            onPlaying={() => {
              setPlaying(true);
              setIsBuffering(false);
            }}
            onPause={() => setPlaying(false)}
            onWaiting={() => setIsBuffering(true)}
            onStalled={() => {
              setIsBuffering(true);
              logMediaEvent('shorts', 'warn', 'stalled', current.id, { src: activeSrc });
            }}
            onCanPlay={() => {
              setIsBuffering(false);
              logMediaEvent('shorts', 'info', 'canplay', current.id, { src: activeSrc });
            }}
            onError={(e) => {
              const msg = getMediaErrorMessage(e.currentTarget.error, normalized.upgradedFromHttp);
              logMediaEvent('shorts', 'error', 'error', current.id, { src: activeSrc, message: msg });
              setPlaybackError(msg);
              setIsBuffering(false);
              setPlaying(false);
            }}
            className="w-full h-full object-cover cursor-pointer"
          >
            {current.localBlobUrl ? (
              <source src={activeSrc} />
            ) : (
              <>
                <source
                  src={activeSrc}
                  type={/\.webm(\?|$)/i.test(activeSrc) ? 'video/webm' : undefined}
                />
                {webmSrc && (
                  <source
                    src={webmSrc}
                    type="video/webm"
                    onError={() => {
                      const msg = getMediaErrorMessage(videoRef.current?.error ?? null, normalized.upgradedFromHttp);
                      setPlaybackError(msg);
                      setIsBuffering(false);
                      setPlaying(false);
                    }}
                  />
                )}
              </>
            )}
          </video>
        ) : (
          <div
            onClick={() => setPlaying((p) => !p)}
            className="w-full h-full cursor-pointer overflow-hidden"
          >
            <div className={`w-full h-full ${playing ? 'animate-ken-burns' : ''}`}>
              <ThumbnailArt
                src={current.thumbnailUrl}
                theme={current.thumbnailTheme}
                title={current.title}
                category={current.category}
              />
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black/85 via-transparent to-black/35" />

        {isBuffering && !playbackError && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-white animate-spin drop-shadow" />
          </div>
        )}

        {autoplayMutedNotice && !playbackError && (
          <button
            type="button"
            onClick={toggleMute}
            className="absolute top-14 left-1/2 -translate-x-1/2 z-30 h-8 px-3.5 rounded-full bg-[#e11d48] text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap"
          >
            <VolumeX className="w-3.5 h-3.5" />
            Tap to unmute
          </button>
        )}

        {/* Top controls */}
        <div className="absolute top-3 inset-x-3 z-20 flex items-center justify-between text-white">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? 'Pause' : 'Play'}
            className="w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 flex items-center justify-center cursor-pointer"
          >
            {playing ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
          </button>
          <span className="text-xs font-mono-num bg-black/55 px-2.5 py-1 rounded-full">
            {index + 1} / {reel.length}
          </span>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#fb7185]" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {/* Bottom metadata */}
        <div className="absolute bottom-4 left-4 right-16 z-20 text-white">
          <button
            type="button"
            onClick={() => onOpenChannel(current.channelId)}
            className="flex items-center gap-2 mb-2 cursor-pointer"
          >
            <span
              className="w-8 h-8 rounded-full text-xs font-semibold flex items-center justify-center shrink-0"
              style={{ backgroundColor: current.channelAvatarColor || '#e11d48' }}
            >
              {current.channelName.slice(0, 1).toUpperCase()}
            </span>
            <span className="text-sm font-semibold hover:underline truncate">
              {current.channelName}
            </span>
          </button>
          <p className="text-sm font-medium leading-snug line-clamp-2">{current.title}</p>
          <div className="mt-1 text-xs text-white/75 font-mono-num">
            {formatViews(current.viewsCount)} · {current.category}
          </div>
        </div>

        {/* Right rail actions */}
        <div className="absolute bottom-4 right-3 z-20 flex flex-col gap-3 items-center text-white">
          <button
            type="button"
            onClick={() => onToggleLike(current)}
            aria-label="Like video"
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                isLiked ? 'bg-[#e11d48]' : 'bg-black/55 hover:bg-black/80'
              }`}
            >
              <ThumbsUp className={`w-4 h-4 ${isLiked ? 'fill-white' : ''}`} />
            </span>
            <span className="text-[11px]">{isLiked ? 'Liked' : 'Like'}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleWatchLater(current)}
            aria-label="Watch later"
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                isSaved ? 'bg-white text-black' : 'bg-black/55 hover:bg-black/80'
              }`}
            >
              <Clock className="w-4 h-4" />
            </span>
            <span className="text-[11px]">{isSaved ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenWatch(current)}
            aria-label="Open full watch page"
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 flex items-center justify-center">
              <ExternalLink className="w-4 h-4" />
            </span>
            <span className="text-[11px]">Full</span>
          </button>
        </div>
      </div>

      {/* Desktop up/down steppers */}
      <div className="hidden sm:flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
          aria-label="Previous short"
          className="w-11 h-11 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-35 flex items-center justify-center cursor-pointer"
        >
          <ChevronUp className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setIndex((i) => Math.min(reel.length - 1, i + 1))}
          disabled={index >= reel.length - 1}
          aria-label="Next short"
          className="w-11 h-11 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-35 flex items-center justify-center cursor-pointer"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
