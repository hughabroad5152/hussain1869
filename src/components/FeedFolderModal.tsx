import { useEffect, useState } from 'react';
import { FolderPlus, Trash2, X } from 'lucide-react';
import { FeedFolder } from '../types';

interface FeedFolderModalProps {
  folder?: FeedFolder | null;
  channels: { id: string; name: string; handle: string; avatarColor: string }[];
  onClose: () => void;
  onSave: (name: string, channelIds: string[], existingId?: string) => Promise<void>;
  onDelete?: (folderId: string) => Promise<void>;
}

export function FeedFolderModal({
  folder = null,
  channels,
  onClose,
  onSave,
  onDelete,
}: FeedFolderModalProps) {
  const [name, setName] = useState(folder?.name ?? '');
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(folder?.channelIds ?? [])
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const toggle = (channelId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(channelId)) next.delete(channelId);
      else next.add(channelId);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('Enter a folder name.');
      return;
    }
    setSaving(true);
    try {
      await onSave(clean, Array.from(selected), folder?.id);
      onClose();
    } catch {
      setError('Could not save folder.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="feed-folder-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <h2
            id="feed-folder-title"
            className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2"
          >
            <FolderPlus className="w-4 h-4 text-[#e11d48]" />
            {folder ? 'Edit feed folder' : 'New feed folder'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Folder name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="e.g. Cinema & Essays"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Include channels
              </label>
              <span className="text-[11px] font-mono-num text-zinc-500">
                {selected.size} selected
              </span>
            </div>
            <div className="max-h-56 overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
              {channels.map((ch) => {
                const checked = selected.has(ch.id);
                return (
                  <label
                    key={ch.id}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900/70 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(ch.id)}
                      className="accent-[#e11d48] shrink-0"
                    />
                    <span
                      className="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                      style={{ backgroundColor: ch.avatarColor || '#e11d48' }}
                    >
                      {ch.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {ch.name}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {ch.handle}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {error && <p className="text-xs text-[#e11d48] font-medium">{error}</p>}

          <div className="pt-2 flex items-center justify-between gap-2 border-t border-zinc-200 dark:border-zinc-800">
            {folder && onDelete ? (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setError('');
                  setSaving(true);
                  try {
                    await onDelete(folder.id);
                    onClose();
                  } catch {
                    setError('Could not delete folder. Please try again.');
                  } finally {
                    setSaving(false);
                  }
                }}
                className="h-9 px-3 rounded-lg text-xs font-medium text-[#e11d48] hover:bg-[#e11d48]/10 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 px-4 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : folder ? 'Save folder' : 'Create folder'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
