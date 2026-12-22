import { useEffect } from 'react';
import { ArrowDown, ArrowUp, ListMusic, Play, Shuffle, Sparkles, Trash2, X } from 'lucide-react';
import { Video } from '../types';
import { ThumbnailArt } from './ThumbnailArt';

interface QueueDrawerProps {
  queueIds: string[];
  allVideos: Video[];
  autoplay?: boolean;
  onToggleAutoplay?: () => void;
  onShuffleQueue?: () => void;
  onFillRelatedQueue?: () => void;
  onClose: () => void;
  onPlayVideo: (video: Video) => void;
  onMoveItem: (fromIdx: number, toIdx: number) => void;
  onRemoveItem: (videoId: string) => void;
  onClearQueue: () => void;
}

export function QueueDrawer({
  queueIds,
  allVideos,
  autoplay,
  onToggleAutoplay,
  onShuffleQueue,
  onFillRelatedQueue,
  onClose,
  onPlayVideo,
  onMoveItem,
  onRemoveItem,
  onClearQueue,
}: QueueDrawerProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const items = queueIds
    .map((id) => allVideos.find((v) => v.id === id))
    .filter((v): v is Video => Boolean(v));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Up next queue"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm h-full bg-white dark:bg-[#121216] border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col"
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ListMusic className="w-5 h-5 text-[#e11d48] shrink-0" />
            <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 truncate">
              Up next queue
            </h2>
            <span className="text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
              {items.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearQueue}
                className="h-8 px-2.5 rounded-lg text-xs text-zinc-500 hover:text-[#e11d48] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close queue"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {(onToggleAutoplay || onShuffleQueue || onFillRelatedQueue) && (
          <div className="px-4 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40 flex items-center justify-between gap-2 flex-wrap">
            {onToggleAutoplay && (
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(autoplay)}
                onClick={onToggleAutoplay}
                className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                    autoplay ? 'bg-[#e11d48]' : 'bg-zinc-300 dark:bg-zinc-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-0.5 ${
                      autoplay ? 'translate-x-4.5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
                Autoplay
              </button>
            )}
            <div className="flex items-center gap-1.5 ml-auto">
              {onShuffleQueue && items.length >= 2 && (
                <button
                  type="button"
                  onClick={onShuffleQueue}
                  className="h-7 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                >
                  <Shuffle className="w-3 h-3" />
                  Shuffle
                </button>
              )}
              {onFillRelatedQueue && (
                <button
                  type="button"
                  onClick={onFillRelatedQueue}
                  className="h-7 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-[#e11d48]" />
                  Add related
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {items.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <ListMusic className="w-9 h-9 mx-auto text-zinc-400" />
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Your queue is empty.</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-500">
                Use the menu button on any video card to add it to your Up next queue.
              </p>
              {onFillRelatedQueue && (
                <button
                  type="button"
                  onClick={onFillRelatedQueue}
                  className="mt-2 h-8 px-3.5 rounded-lg bg-[#e11d48] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#be123c] cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Fill with related videos
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  onPlayVideo(items[0]);
                  onClose();
                }}
                className="w-full h-9 rounded-lg bg-[#e11d48] text-white text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-[#be123c] cursor-pointer mb-3"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                Play queue from start
              </button>

              {items.map((video, idx) => (
                <div
                  key={video.id}
                  className="p-2 rounded-xl border border-zinc-200/70 dark:border-zinc-800/70 flex items-center gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onPlayVideo(video);
                      onClose();
                    }}
                    className="relative w-24 aspect-video rounded-lg overflow-hidden bg-zinc-900 shrink-0 cursor-pointer"
                  >
                    <ThumbnailArt
                      src={video.thumbnailUrl}
                      theme={video.thumbnailTheme}
                      title={video.title}
                      category={video.category}
                    />
                    <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono-num">
                      {video.duration}
                    </span>
                  </button>

                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        onPlayVideo(video);
                        onClose();
                      }}
                      className="text-left text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 hover:text-[#e11d48] cursor-pointer"
                    >
                      {video.title}
                    </button>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {video.channelName}
                    </div>
                  </div>

                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveItem(idx, idx - 1)}
                      aria-label="Move up"
                      className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => onMoveItem(idx, idx + 1)}
                      aria-label="Move down"
                      className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(video.id)}
                      aria-label="Remove from queue"
                      className="p-1 text-zinc-400 hover:text-[#e11d48] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
