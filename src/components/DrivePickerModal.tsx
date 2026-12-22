import { useCallback, useEffect, useState } from 'react';
import { Film, HardDrive, RefreshCw, Search, X } from 'lucide-react';
import { formatTimeAgo } from '../lib/format';
import {
  DriveVideoFile,
  formatDriveSize,
  listDriveVideoFiles,
  WorkspaceAuthError,
} from '../services/workspaceService';
import { useAuth } from './FirebaseProvider';

interface DrivePickerModalProps {
  onClose: () => void;
  onSelect: (file: DriveVideoFile) => void;
}

export function DrivePickerModal({ onClose, onSelect }: DrivePickerModalProps) {
  const { workspaceToken, connectWorkspace, clearWorkspaceToken } = useAuth();
  const [files, setFiles] = useState<DriveVideoFile[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsReconnect, setNeedsReconnect] = useState(!workspaceToken);

  const loadFiles = useCallback(
    async (token: string, search: string) => {
      setLoading(true);
      setError(null);
      setNeedsReconnect(false);
      try {
        const list = await listDriveVideoFiles(token, search);
        setFiles(list);
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          clearWorkspaceToken();
          setNeedsReconnect(true);
          setError(err.message);
        } else {
          setError(err instanceof Error ? err.message : 'Failed to load Drive videos.');
        }
      } finally {
        setLoading(false);
      }
    },
    [clearWorkspaceToken]
  );

  useEffect(() => {
    if (workspaceToken) {
      void loadFiles(workspaceToken, '');
    } else {
      setNeedsReconnect(true);
    }
  }, [workspaceToken, loadFiles]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleConnect = async () => {
    const token = await connectWorkspace();
    if (token) {
      await loadFiles(token, query);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (workspaceToken) void loadFiles(workspaceToken, query);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="drive-picker-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-5 h-5 text-[#e11d48]" />
            <h2
              id="drive-picker-title"
              className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Import video from Google Drive
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive picker"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {needsReconnect || !workspaceToken ? (
          <div className="p-10 text-center flex flex-col items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center">
              <HardDrive className="w-6 h-6 text-[#e11d48]" />
            </div>
            <div className="max-w-sm">
              <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                Connect Google Drive
              </h3>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                Sign in with Google to browse your real video files in Google Drive and import them into KinoFrame.
              </p>
              {error && <p className="mt-2 text-xs text-[#e11d48] font-medium">{error}</p>}
            </div>
            <button
              type="button"
              onClick={() => void handleConnect()}
              className="h-10 px-4 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 shadow-sm cursor-pointer"
            >
              <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>Sign in with Google</span>
            </button>
          </div>
        ) : (
          <>
            <form
              onSubmit={handleSearch}
              className="px-5 py-3 flex items-center gap-2 border-b border-zinc-200/70 dark:border-zinc-800/70"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search video files in your Google Drive..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer"
              >
                Search
              </button>
              <button
                type="button"
                onClick={() => void loadFiles(workspaceToken, query)}
                aria-label="Refresh Drive videos"
                className="h-9 w-9 rounded-lg border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </form>

            <div className="flex-1 overflow-y-auto p-4">
              {error && (
                <div className="mb-3 px-3 py-2 rounded-lg bg-[#e11d48]/10 text-[#e11d48] text-xs font-medium flex items-center justify-between gap-2">
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => void loadFiles(workspaceToken, query)}
                    className="underline cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {loading ? (
                <div className="space-y-2.5">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-16 rounded-xl bg-zinc-100 dark:bg-zinc-900 animate-pulse"
                    />
                  ))}
                </div>
              ) : files.length === 0 ? (
                <div className="py-12 text-center">
                  <Film className="w-8 h-8 mx-auto text-zinc-400 mb-2" />
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    No matching video files found in your Google Drive.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {files.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => onSelect(file)}
                      className="w-full p-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 hover:border-[#e11d48] flex items-center gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-20 aspect-video rounded-lg overflow-hidden bg-zinc-900 flex items-center justify-center shrink-0">
                        {file.thumbnailLink ? (
                          <img
                            src={file.thumbnailLink}
                            alt={file.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-5 h-5 text-zinc-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {file.name}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-num mt-0.5">
                          {formatDriveSize(file.sizeBytes)}
                          {file.modifiedTime
                            ? ` · Modified ${formatTimeAgo(Date.parse(file.modifiedTime))}`
                            : ''}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[#e11d48] shrink-0 px-2">
                        Select
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
