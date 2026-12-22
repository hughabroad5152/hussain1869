import { useEffect, useRef, useState } from 'react';
import { Play, Scissors, X } from 'lucide-react';
import { formatClock } from '../lib/format';
import { getMediaErrorMessage, logMediaEvent, normalizeMediaUrl } from '../lib/mediaDiagnostics';
import { Video, VideoCategory } from '../types';

interface ClipTrimmerModalProps {
  video: Video;
  initialTime?: number;
  onClose: () => void;
  onCreateClip: (input: {
    title: string;
    description: string;
    category: Exclude<VideoCategory, 'All'>;
    thumbnailUrl: string;
    thumbnailTheme: Video['thumbnailTheme'];
    videoUrl: string;
    embedType: Video['embedType'];
    duration: string;
    durationSeconds: number;
    visibility: 'public' | 'unlisted';
    clipStartSeconds: number;
    clipEndSeconds: number;
    sourceVideoId: string;
    isShort: boolean;
    tags?: string[];
  }) => Promise<void>;
}

export function ClipTrimmerModal({
  video,
  initialTime = 0,
  onClose,
  onCreateClip,
}: ClipTrimmerModalProps) {
  const maxDur = Math.max(3, Math.floor(video.durationSeconds || 120));
  const defaultStart = Math.max(0, Math.min(maxDur - 3, Math.floor(initialTime)));
  const defaultEnd = Math.min(maxDur, defaultStart + Math.min(30, maxDur - defaultStart));

  const previewRef = useRef<HTMLVideoElement>(null);
  const [startSec, setStartSec] = useState(defaultStart);
  const [endSec, setEndSec] = useState(Math.max(defaultStart + 3, defaultEnd));
  const [title, setTitle] = useState(`${video.title.slice(0, 90)} (Short)`);
  const [visibility, setVisibility] = useState<'public' | 'unlisted'>('public');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const clipLen = Math.max(1, endSec - startSec);
  const normalizedSrc = normalizeMediaUrl(video.localBlobUrl || video.videoUrl);
  const activeSrc = normalizedSrc.url;

  const previewClip = () => {
    const el = previewRef.current;
    if (!el) return;
    el.currentTime = startSec;
    void el.play().catch((err) => {
      logMediaEvent('trimmer', 'warn', 'preview-play-rejected', video.id, {
        message: err instanceof Error ? err.message : String(err),
      });
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Give your clip a title.');
      return;
    }
    if (endSec - startSec < 3) {
      setError('Clip must be at least 3 seconds long.');
      return;
    }
    if (endSec - startSec > 180) {
      setError('Shorts clips can be up to 3 minutes (180 seconds) long.');
      return;
    }

    setSaving(true);
    try {
      await onCreateClip({
        title: cleanTitle,
        description: `Clipped from "${video.title}" (${formatClock(startSec)} – ${formatClock(endSec)}).`,
        category: video.category,
        thumbnailUrl: video.thumbnailUrl,
        thumbnailTheme: video.thumbnailTheme,
        videoUrl: video.videoUrl,
        embedType: video.embedType,
        duration: formatClock(clipLen),
        durationSeconds: clipLen,
        visibility,
        clipStartSeconds: startSec,
        clipEndSeconds: endSec,
        sourceVideoId: video.id,
        isShort: true,
        tags: [...(video.tags ?? []).slice(0, 8), 'short', 'clip'],
      });
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error && err.message && err.message.length < 180
          ? err.message
          : 'Could not publish clip. Sign in with Google and try again.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="clip-trimmer-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Scissors className="w-5 h-5 text-[#e11d48]" />
            <h2
              id="clip-trimmer-title"
              className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Create Short clip
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close clip trimmer"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {video.embedType === 'mp4' && activeSrc && (
            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black">
              {previewError ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-white/85 text-xs gap-2">
                  <p>{previewError}</p>
                  <a
                    href={activeSrc}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white font-medium"
                  >
                    Open video in new tab
                  </a>
                </div>
              ) : (
                <>
                  <video
                    ref={previewRef}
                    src={activeSrc}
                    preload="auto"
                    playsInline
                    controls
                    onTimeUpdate={(e) => {
                      if (e.currentTarget.currentTime >= endSec) {
                        e.currentTarget.pause();
                        e.currentTarget.currentTime = startSec;
                      }
                    }}
                    onError={(e) => {
                      const msg = getMediaErrorMessage(
                        e.currentTarget.error,
                        normalizedSrc.upgradedFromHttp
                      );
                      logMediaEvent('trimmer', 'error', 'preview-error', video.id, {
                        src: activeSrc,
                        message: msg,
                      });
                      setPreviewError(msg);
                    }}
                    className="w-full h-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={previewClip}
                    className="absolute top-3 right-3 z-10 h-8 px-3 rounded-lg bg-black/75 hover:bg-[#e11d48] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    Preview range
                  </button>
                </>
              )}
            </div>
          )}

          <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300">
              <span className="font-mono-num">
                Range: {formatClock(startSec)} – {formatClock(endSec)}
              </span>
              <span className="font-mono-num text-[#e11d48]">
                {clipLen}s {clipLen <= 60 ? '· Vertical Short' : '· Long clip'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs text-zinc-600 dark:text-zinc-400">
                <span className="block mb-1 font-medium">Start ({formatClock(startSec)})</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, endSec - 3)}
                  value={startSec}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setStartSec(next);
                    if (previewRef.current) previewRef.current.currentTime = next;
                  }}
                  className="w-full accent-[#e11d48] cursor-pointer"
                />
              </label>

              <label className="block text-xs text-zinc-600 dark:text-zinc-400">
                <span className="block mb-1 font-medium">End ({formatClock(endSec)})</span>
                <input
                  type="range"
                  min={Math.min(maxDur, startSec + 3)}
                  max={maxDur}
                  value={endSec}
                  onChange={(e) => setEndSec(Number(e.target.value))}
                  className="w-full accent-[#e11d48] cursor-pointer"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Clip title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              required
              className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <span>Visibility</span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'public' | 'unlisted')}
                className="h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 cursor-pointer"
              >
                <option value="public">Public (appears in Shorts)</option>
                <option value="unlisted">Unlisted (link only)</option>
              </select>
            </label>
          </div>

          {error && <p className="text-xs text-[#e11d48] font-medium">{error}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg text-sm text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-5 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Publishing...' : 'Publish Short'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
