import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { parseTagsInput } from '../lib/banners';
import { extractYouTubeId, parseDurationToSeconds } from '../lib/format';
import { ThumbnailTheme, VIDEO_CATEGORIES, Video, VideoCategory, VideoVisibility } from '../types';

interface EditVideoModalProps {
  video: Video;
  allVideos?: Video[];
  onClose: () => void;
  onSave: (
    videoId: string,
    updates: {
      title: string;
      description: string;
      category: Exclude<VideoCategory, 'All'>;
      thumbnailUrl: string;
      thumbnailTheme: ThumbnailTheme;
      videoUrl: string;
      embedType: Video['embedType'];
      duration: string;
      durationSeconds: number;
      visibility: VideoVisibility;
      tags?: string[];
      scheduledAtMs?: number;
      endScreenVideoIds?: string[];
      introEndSeconds?: number;
      altThumbnailUrl?: string;
    }
  ) => Promise<void>;
}

function toDateTimeLocalValue(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const THEMES: { id: ThumbnailTheme; label: string; swatch: string }[] = [
  { id: 'cinema', label: 'Cinema', swatch: 'bg-zinc-900' },
  { id: 'cosmos', label: 'Cosmos', swatch: 'bg-blue-900' },
  { id: 'systems', label: 'Systems', swatch: 'bg-emerald-900' },
  { id: 'culinary', label: 'Amber', swatch: 'bg-amber-800' },
  { id: 'skate', label: 'Crimson', swatch: 'bg-rose-900' },
  { id: 'midnight', label: 'Violet', swatch: 'bg-violet-900' },
];

export function EditVideoModal({ video, allVideos = [], onClose, onSave }: EditVideoModalProps) {
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description);
  const [category, setCategory] = useState<Exclude<VideoCategory, 'All'>>(video.category);
  const [duration, setDuration] = useState(video.duration);
  const [visibility, setVisibility] = useState<VideoVisibility>(video.visibility);
  const [scheduledAt, setScheduledAt] = useState(() =>
    toDateTimeLocalValue(video.scheduledAtMs ?? Date.now() + 3600_000)
  );
  const [endScreenIds, setEndScreenIds] = useState<string[]>(video.endScreenVideoIds ?? []);
  const [tagsInput, setTagsInput] = useState((video.tags ?? []).join(', '));
  const [videoUrl, setVideoUrl] = useState(video.videoUrl);
  const [thumbnailUrl, setThumbnailUrl] = useState(video.thumbnailUrl);
  const [altThumbnailUrl, setAltThumbnailUrl] = useState(video.altThumbnailUrl ?? '');
  const [introEndSeconds, setIntroEndSeconds] = useState(
    video.introEndSeconds ? String(video.introEndSeconds) : ''
  );
  const [thumbnailTheme, setThumbnailTheme] = useState<ThumbnailTheme>(
    video.thumbnailTheme === 'photo' ? 'cinema' : video.thumbnailTheme
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const endScreenCandidates = allVideos
    .filter((v) => v.id !== video.id && v.visibility === 'public')
    .slice(0, 20);

  const toggleEndScreen = (id: string) => {
    setEndScreenIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const selectableCategories = VIDEO_CATEGORIES.filter(
    (c): c is Exclude<VideoCategory, 'All'> => c !== 'All' && c !== 'Trending'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Title is required.');
      return;
    }

    let embedType: Video['embedType'] = video.embedType;
    let finalVideoUrl = videoUrl.trim();
    if (finalVideoUrl) {
      const ytId = extractYouTubeId(finalVideoUrl);
      if (ytId) {
        embedType = 'youtube';
        finalVideoUrl = `https://www.youtube.com/watch?v=${ytId}`;
      } else if (finalVideoUrl.startsWith('https://') || finalVideoUrl.startsWith('http://')) {
        embedType = 'mp4';
      } else {
        setError('Video URL must start with https:// or http:// (or be a YouTube URL).');
        return;
      }
    } else {
      embedType = 'storyboard';
    }

    const cleanThumb = thumbnailUrl.trim();
    if (
      cleanThumb &&
      !cleanThumb.startsWith('https://') &&
      !cleanThumb.startsWith('http://') &&
      !cleanThumb.startsWith('/src/assets/images/')
    ) {
      setError('Thumbnail URL must start with https:// or http://.');
      return;
    }

    const cleanAltThumb = altThumbnailUrl.trim();
    if (
      cleanAltThumb &&
      !cleanAltThumb.startsWith('https://') &&
      !cleanAltThumb.startsWith('http://') &&
      !cleanAltThumb.startsWith('/src/assets/images/')
    ) {
      setError('Thumbnail B URL must start with https:// or http://.');
      return;
    }

    let scheduledAtMs: number | undefined;
    if (visibility === 'scheduled') {
      const parsed = scheduledAt ? new Date(scheduledAt).getTime() : NaN;
      if (!Number.isFinite(parsed)) {
        setError('Please pick a valid scheduled publish date and time.');
        return;
      }
      scheduledAtMs = parsed;
    }

    setSaving(true);
    try {
      await onSave(video.id, {
        title: cleanTitle,
        description: description.trim(),
        category,
        thumbnailUrl: cleanThumb,
        thumbnailTheme: cleanThumb ? 'photo' : thumbnailTheme,
        videoUrl: finalVideoUrl,
        embedType,
        duration: duration.trim() || '03:00',
        durationSeconds: parseDurationToSeconds(duration),
        visibility,
        tags: parseTagsInput(tagsInput),
        scheduledAtMs,
        endScreenVideoIds: endScreenIds,
        introEndSeconds: Math.max(0, Math.min(600, Math.floor(Number(introEndSeconds) || 0))),
        altThumbnailUrl: cleanAltThumb,
      });
      onClose();
    } catch {
      setError('Could not save changes. Please try again.');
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
        aria-labelledby="edit-video-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white dark:bg-[#141418] border-b border-zinc-200 dark:border-zinc-800">
          <h2 id="edit-video-title" className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
            Edit video details
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Title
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

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Description (include mm:ss timestamps for clickable chapters)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={3000}
              rows={4}
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48] resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Exclude<VideoCategory, 'All'>)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              >
                {selectableCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Duration (mm:ss)
              </label>
              <input
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                maxLength={12}
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm font-mono-num text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Visibility
              </label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as VideoVisibility)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              >
                <option value="public">Public</option>
                <option value="unlisted">Unlisted (link only)</option>
                <option value="scheduled">Scheduled</option>
                <option value="draft">Draft (private)</option>
              </select>
            </div>
          </div>

          {visibility === 'scheduled' && (
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Scheduled publish date & time
              </label>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                required
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm font-mono-num text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
          )}

          {endScreenCandidates.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  End-screen recommendations (up to 3)
                </label>
                <span className="text-[11px] font-mono-num text-zinc-500">
                  {endScreenIds.length}/3 selected
                </span>
              </div>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200/70 dark:divide-zinc-800/70 bg-zinc-50/70 dark:bg-zinc-900/50">
                {endScreenCandidates.map((cand) => {
                  const checked = endScreenIds.includes(cand.id);
                  const disabled = !checked && endScreenIds.length >= 3;
                  return (
                    <label
                      key={cand.id}
                      className={`flex items-center gap-2.5 px-3 py-2 text-xs ${
                        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleEndScreen(cand.id)}
                        className="accent-[#e11d48] shrink-0"
                      />
                      <span className="truncate flex-1 text-zinc-800 dark:text-zinc-200">
                        {cand.title}
                      </span>
                      <span className="font-mono-num text-[11px] text-zinc-500 shrink-0">
                        {cand.duration}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Tags (comma-separated, up to 12)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="documentary, filmmaking, sound design"
              className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Video URL
            </label>
            <input
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Thumbnail A URL (active)
              </label>
              <input
                type="text"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="https://..."
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Thumbnail B URL (A/B compare)
              </label>
              <input
                type="text"
                value={altThumbnailUrl}
                onChange={(e) => setAltThumbnailUrl(e.target.value)}
                placeholder="https://... (optional)"
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
          </div>

          {(thumbnailUrl.trim() || altThumbnailUrl.trim()) && (
            <div className="rounded-xl p-3 bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="aspect-video rounded-lg overflow-hidden bg-zinc-200 dark:bg-zinc-800 border-2 border-[#e11d48]">
                  {thumbnailUrl.trim() ? (
                    <img src={thumbnailUrl.trim()} alt="Cover A" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[11px] text-zinc-400">Theme cover</div>
                  )}
                </div>
                <div className="text-[11px] font-semibold text-[#e11d48]">A · Active</div>
              </div>
              <button
                type="button"
                disabled={!altThumbnailUrl.trim()}
                onClick={() => {
                  const prevA = thumbnailUrl;
                  setThumbnailUrl(altThumbnailUrl);
                  setAltThumbnailUrl(prevA);
                }}
                className="text-left space-y-1 cursor-pointer disabled:cursor-default group"
              >
                <div className="aspect-video rounded-lg overflow-hidden bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 group-hover:border-[#e11d48]">
                  {altThumbnailUrl.trim() ? (
                    <img src={altThumbnailUrl.trim()} alt="Cover B" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[11px] text-zinc-400">Add URL B</div>
                  )}
                </div>
                <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 group-hover:text-[#e11d48]">
                  {altThumbnailUrl.trim() ? 'B · Click to swap' : 'B · Empty'}
                </div>
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Skip intro end timestamp (seconds — optional)
            </label>
            <input
              type="number"
              min={0}
              max={600}
              value={introEndSeconds}
              onChange={(e) => setIntroEndSeconds(e.target.value)}
              placeholder="e.g. 25"
              className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm font-mono-num text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          {!thumbnailUrl.trim() && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setThumbnailTheme(t.id)}
                  className={`flex flex-col items-center gap-1 p-2 rounded-lg border text-xs cursor-pointer ${
                    thumbnailTheme === t.id
                      ? 'border-[#e11d48] bg-zinc-100 dark:bg-zinc-800'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <span className={`w-full h-5 rounded ${t.swatch}`} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          )}

          {error && <p className="text-xs text-[#e11d48] font-medium">{error}</p>}

          <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
