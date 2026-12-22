import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, Maximize2, Pause, Play, RefreshCw, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import { extractYouTubeId } from '../lib/format';
import { loadAudioPreference, saveAudioPreference } from '../lib/guestStore';
import {
  extractVimeoId,
  getMediaErrorMessage,
  logMediaEvent,
  normalizeMediaUrl,
} from '../lib/mediaDiagnostics';
import { Video } from '../types';
import { ThumbnailArt } from './ThumbnailArt';

interface MiniPlayerProps {
  video: Video;
  initialTime?: number;
  onExpand: (resumeTime: number) => void;
  onNext?: () => void;
  onClose: () => void;
}

export function MiniPlayer({
  video,
  initialTime = 0,
  onExpand,
  onNext,
  onClose,
}: MiniPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [volume, setVolume] = useState<number>(() => loadAudioPreference().volume);
  const [muted, setMuted] = useState<boolean>(() => loadAudioPreference().muted);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const youtubeId =
    video.embedType === 'youtube' ? extractYouTubeId(video.videoUrl) : null;
  const rawActiveSrc = video.localBlobUrl || video.videoUrl;
  const normalized = normalizeMediaUrl(rawActiveSrc);
  const activeSrc = normalized.url;
  const webmSrc = video.webmUrl ? normalizeMediaUrl(video.webmUrl).url : '';
  const vimeoId = !youtubeId && activeSrc ? extractVimeoId(activeSrc) : null;

  const [useStoryboard, setUseStoryboard] = useState(
    video.embedType === 'storyboard' || (!activeSrc && !youtubeId && !vimeoId)
  );
  const [playing, setPlaying] = useState(
    video.embedType === 'storyboard' || (!activeSrc && !youtubeId && !vimeoId)
  );
  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(video.durationSeconds || 180);

  useEffect(() => {
    const storyboardOnly = video.embedType === 'storyboard' || (!activeSrc && !youtubeId && !vimeoId);
    setUseStoryboard(storyboardOnly);
    setCurrentTime(initialTime);
    setDuration(video.durationSeconds || 180);
    setPlaying(storyboardOnly);
    setPlaybackError(null);
    setAutoplayMutedNotice(false);
  }, [video.id, video.embedType, video.durationSeconds, activeSrc, youtubeId, vimeoId, initialTime]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || useStoryboard || youtubeId || vimeoId) return;
    el.volume = Math.max(0, Math.min(1, volume));
    el.muted = muted;
  }, [volume, muted, video.id, useStoryboard, youtubeId, vimeoId]);

  useEffect(() => {
    if (!useStoryboard || !playing || youtubeId || vimeoId) return;
    const id = window.setInterval(() => {
      setCurrentTime((prev) => {
        if (prev + 1 >= duration) {
          if (onNext) onNext();
          return duration;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [useStoryboard, playing, duration, youtubeId, vimeoId, onNext]);

  const togglePlay = () => {
    if (youtubeId || vimeoId) return;
    if (useStoryboard) {
      setPlaying((p) => !p);
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      setPlaybackError(null);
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
  };

  const toggleMute = () => {
    setAutoplayMutedNotice(false);
    setMuted((prev) => {
      const next = !prev;
      const nextVol = !next && volume === 0 ? 0.8 : volume;
      if (!next && volume === 0) setVolume(0.8);
      if (videoRef.current) {
        videoRef.current.muted = next;
        videoRef.current.volume = nextVol;
      }
      saveAudioPreference({ volume: nextVol, muted: next });
      return next;
    });
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      role="region"
      aria-label="Mini player"
      className="fixed bottom-20 lg:bottom-4 right-4 z-40 w-[300px] sm:w-[344px] rounded-xl overflow-hidden bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl"
    >
      {/* Video surface */}
      <div className="relative aspect-video w-full bg-black overflow-hidden">
        {youtubeId ? (
          <iframe
            src={`https://www.youtube.com/embed/${youtubeId}?rel=0&modestbranding=1&autoplay=1&playsinline=1`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            allowFullScreen
            className="w-full h-full border-0"
          />
        ) : vimeoId ? (
          <iframe
            src={`https://player.vimeo.com/video/${vimeoId}?autoplay=1&playsinline=1`}
            title={video.title}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        ) : playbackError ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center p-3 text-center bg-zinc-950 text-white">
            <AlertTriangle className="w-5 h-5 text-amber-400 mb-1" />
            <p className="text-[11px] text-white/85 line-clamp-2 mb-2">{playbackError}</p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPlaybackError(null);
                  setRetryNonce((n) => n + 1);
                }}
                className="h-7 px-2.5 rounded bg-[#e11d48] hover:bg-[#be123c] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
              {activeSrc && (
                <a
                  href={activeSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-7 px-2.5 rounded bg-white/15 hover:bg-white/25 text-[11px] font-medium flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  Open
                </a>
              )}
            </div>
          </div>
        ) : !useStoryboard && activeSrc ? (
          <video
            key={`${video.id}-${retryNonce}`}
            ref={videoRef}
            preload="auto"
            autoPlay
            playsInline
            muted={muted}
            onClick={togglePlay}
            onPlay={() => setPlaying(true)}
            onPlaying={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onCanPlay={() => logMediaEvent('mini', 'info', 'canplay', video.id, { src: activeSrc })}
            onStalled={() => logMediaEvent('mini', 'warn', 'stalled', video.id, { src: activeSrc })}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (el.duration && Number.isFinite(el.duration)) setDuration(el.duration);
              if (initialTime > 0 && initialTime < el.duration) {
                el.currentTime = initialTime;
              }
              el.volume = Math.max(0, Math.min(1, volume));
              el.muted = muted;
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
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onEnded={() => onNext?.()}
            onError={(e) => {
              const msg = getMediaErrorMessage(e.currentTarget.error, normalized.upgradedFromHttp);
              logMediaEvent('mini', 'error', 'error', video.id, { src: activeSrc, message: msg });
              setPlaybackError(msg);
              setPlaying(false);
            }}
            className="w-full h-full object-cover cursor-pointer"
          >
            {video.localBlobUrl ? (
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
                      logMediaEvent('mini', 'error', 'all-sources-failed', video.id, { src: activeSrc, webmSrc });
                      setPlaybackError(msg);
                      setPlaying(false);
                    }}
                  />
                )}
              </>
            )}
          </video>
        ) : (
          <div onClick={togglePlay} className="w-full h-full cursor-pointer overflow-hidden">
            <div className={`w-full h-full ${playing ? 'animate-ken-burns' : ''}`}>
              <ThumbnailArt
                src={video.thumbnailUrl}
                theme={video.thumbnailTheme}
                title={video.title}
                category={video.category}
              />
            </div>
          </div>
        )}

        {autoplayMutedNotice && !useStoryboard && !playbackError && (
          <button
            type="button"
            onClick={toggleMute}
            className="absolute top-2 left-2 z-20 h-7 px-2.5 rounded-full bg-black/80 hover:bg-[#e11d48] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <VolumeX className="w-3.5 h-3.5" />
            Unmute
          </button>
        )}

        {/* Top-right expand / close overlay */}
        <div className="absolute top-2 right-2 z-20 flex items-center gap-1">
          <button
            type="button"
            onClick={() => onExpand(Math.floor(currentTime))}
            aria-label="Expand player"
            title="Expand player"
            className="w-8 h-8 rounded-lg bg-black/70 hover:bg-black text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mini player"
            title="Close"
            className="w-8 h-8 rounded-lg bg-black/70 hover:bg-black text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Bottom hairline progress bar */}
        {!youtubeId && !vimeoId && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/20 z-10">
            <div
              className="h-full bg-[#e11d48] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Info & compact controls */}
      <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => onExpand(Math.floor(currentTime))}
          className="flex-1 min-w-0 text-left cursor-pointer group"
        >
          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate group-hover:text-[#e11d48] transition-colors">
            {video.title}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
            {video.channelName}
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          {!youtubeId && !useStoryboard && (
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute mini player' : 'Mute mini player'}
              title={muted ? 'Unmute' : 'Mute'}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-[#e11d48]" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          )}
          {!youtubeId && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {playing ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
          )}
          {onNext && (
            <button
              type="button"
              onClick={onNext}
              aria-label="Play next video"
              title="Next video"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
