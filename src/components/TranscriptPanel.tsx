import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Search, X } from 'lucide-react';
import { SubtitleCue } from '../lib/chapters';
import { formatClock } from '../lib/format';

interface TranscriptPanelProps {
  cues: SubtitleCue[];
  currentTime: number;
  onSeek: (seconds: number) => void;
  onClose: () => void;
}

export function TranscriptPanel({
  cues,
  currentTime,
  onSeek,
  onClose,
}: TranscriptPanelProps) {
  const [query, setQuery] = useState('');
  const activeRef = useRef<HTMLButtonElement>(null);

  const activeIndex = useMemo(() => {
    if (cues.length === 0) return -1;
    return cues.findIndex((c) => currentTime >= c.start && currentTime <= c.end);
  }, [cues, currentTime]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cues
      .map((cue, idx) => ({ cue, idx }))
      .filter(({ cue }) => !q || cue.text.toLowerCase().includes(q));
  }, [cues, query]);

  useEffect(() => {
    if (!query && activeRef.current) {
      activeRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeIndex, query]);

  return (
    <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          <FileText className="w-3.5 h-3.5 text-[#e11d48]" />
          <span>Transcript</span>
          <span className="font-mono-num text-zinc-400 font-normal">{cues.length}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close transcript"
          className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {cues.length > 0 && (
        <div className="px-3 py-2 border-b border-zinc-200/60 dark:border-zinc-800/70">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search in transcript..."
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48]"
            />
          </div>
        </div>
      )}

      <div className="max-h-72 overflow-y-auto divide-y divide-zinc-200/40 dark:divide-zinc-800/40">
        {cues.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Upload a <span className="font-medium">.VTT</span> or{' '}
            <span className="font-medium">.SRT</span> caption file from the player CC menu to follow along and jump to any line.
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No lines matching &ldquo;{query}&rdquo;.
          </div>
        ) : (
          filtered.map(({ cue, idx }) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${cue.start}-${idx}`}
                ref={isActive ? activeRef : undefined}
                type="button"
                onClick={() => onSeek(cue.start)}
                className={`w-full px-3.5 py-2 flex items-start gap-2.5 text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#e11d48]/10 text-zinc-950 dark:text-white'
                    : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                <span
                  className={`font-mono-num text-[11px] shrink-0 mt-0.5 ${
                    isActive ? 'text-[#e11d48] font-semibold' : 'text-zinc-400'
                  }`}
                >
                  {formatClock(cue.start)}
                </span>
                <span className="text-xs leading-relaxed whitespace-pre-line">{cue.text}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
