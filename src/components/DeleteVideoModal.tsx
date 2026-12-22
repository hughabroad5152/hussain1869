import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { formatViews } from '../lib/format';
import { Video } from '../types';
import { ThumbnailArt } from './ThumbnailArt';

interface DeleteVideoModalProps {
  video: Video;
  isAdminAction?: boolean;
  onCancel: () => void;
  onConfirm: (video: Video) => Promise<void>;
}

export function DeleteVideoModal({
  video,
  isAdminAction = false,
  onCancel,
  onConfirm,
}: DeleteVideoModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleting, onCancel]);

  const handleConfirm = async () => {
    setError(null);
    setDeleting(true);
    try {
      await onConfirm(video);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not delete this video. Please try again.'
      );
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[3px]"
      onClick={() => {
        if (!deleting) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-video-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#e11d48]/12 text-[#e11d48] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="delete-video-modal-title"
                className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50"
              >
                Move video to Trash?
              </h2>
              {isAdminAction && (
                <p className="text-[11px] font-medium text-[#e11d48]">
                  Soft delete (recoverable)
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            aria-label="Close delete confirmation"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200/80 dark:border-zinc-800/80">
            <div className="relative w-24 aspect-video rounded-lg overflow-hidden shrink-0 bg-zinc-900">
              <ThumbnailArt
                src={video.thumbnailUrl}
                theme={video.thumbnailTheme}
                title={video.title}
                category={video.category}
              />
              <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono-num">
                {video.duration}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                {video.title}
              </div>
              <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {video.channelName} · {formatViews(video.viewsCount)}
              </div>
            </div>
          </div>

          <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
            This video will be hidden from viewers and moved safely into <strong>Admin Trash</strong>. Its cloud media file and database record are preserved so it cannot be accidentally lost. Permanent deletion requires explicit typed confirmation in Admin Panel → Deleted.
          </p>

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-[#e11d48]/10 border border-[#e11d48]/30 px-3 py-2 text-xs font-medium text-[#e11d48]"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              disabled={deleting}
              onClick={onCancel}
              className="w-full sm:w-auto h-10 px-4 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-sm font-medium hover:bg-zinc-300/80 dark:hover:bg-zinc-700 disabled:opacity-50 cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirm()}
              className="w-full sm:w-auto h-10 px-5 rounded-xl bg-[#e11d48] text-white text-sm font-semibold hover:bg-[#be123c] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
            >
              {deleting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Moving to Trash...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  Move to Trash
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
