import { useEffect, useState } from 'react';
import { Check, ListPlus, X } from 'lucide-react';
import { Playlist, Video } from '../types';

interface SaveToPlaylistModalProps {
  video: Video;
  playlists: Playlist[];
  onClose: () => void;
  onToggleVideoInPlaylist: (playlistId: string, videoId: string) => void;
  onCreatePlaylist: (name: string, description: string, initialVideoId?: string) => Promise<void>;
}

export function SaveToPlaylistModal({
  video,
  playlists,
  onClose,
  onToggleVideoInPlaylist,
  onCreatePlaylist,
}: SaveToPlaylistModalProps) {
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !creating) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, creating]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    setCreating(true);
    try {
      await onCreatePlaylist(clean, '', video.id);
      setNewName('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={() => {
        if (!creating) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-pl-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
          <h2 id="save-pl-title" className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Save to playlist
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 max-h-60 overflow-y-auto space-y-1.5">
          {playlists.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3 text-center">
              No playlists yet. Create one below.
            </p>
          ) : (
            playlists.map((pl) => {
              const included = pl.videoIds.includes(video.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onToggleVideoInPlaylist(pl.id, video.id)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
                >
                  <span
                    className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 ${
                      included
                        ? 'bg-[#e11d48] border-[#e11d48] text-white'
                        : 'border-zinc-300 dark:border-zinc-600'
                    }`}
                  >
                    {included && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <span className="flex-1 truncate text-zinc-900 dark:text-zinc-100">
                    {pl.name}
                  </span>
                  <span className="text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
                    {pl.videoIds.length}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <form
          onSubmit={handleCreate}
          className="p-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={80}
            placeholder="New playlist name"
            className="flex-1 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
          />
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="h-9 px-3 rounded-lg bg-[#e11d48] text-white text-xs font-medium flex items-center gap-1.5 hover:bg-[#be123c] disabled:opacity-45 cursor-pointer shrink-0"
          >
            <ListPlus className="w-4 h-4" />
            Create
          </button>
        </form>
      </div>
    </div>
  );
}
