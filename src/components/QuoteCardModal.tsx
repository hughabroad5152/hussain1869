import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Quote, X } from 'lucide-react';
import { formatClock } from '../lib/format';
import { Video } from '../types';

type CardStyle = 'noir' | 'crimson' | 'paper';

interface QuoteCardModalProps {
  video: Video;
  timestampSeconds: number;
  defaultQuote?: string;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

const STYLE_CONFIG: Record<
  CardStyle,
  { label: string; bgA: string; bgB: string; text: string; muted: string; accent: string }
> = {
  noir: {
    label: 'Noir',
    bgA: '#0b0b0e',
    bgB: '#18181f',
    text: '#f4f4f6',
    muted: '#a1a1aa',
    accent: '#e11d48',
  },
  crimson: {
    label: 'Crimson',
    bgA: '#3b0816',
    bgB: '#14080d',
    text: '#fff5f7',
    muted: '#fda4af',
    accent: '#fb7185',
  },
  paper: {
    label: 'Paper',
    bgA: '#faf9f6',
    bgB: '#efece6',
    text: '#141418',
    muted: '#52525b',
    accent: '#e11d48',
  },
};

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

export function QuoteCardModal({
  video,
  timestampSeconds,
  defaultQuote,
  onClose,
  onNotify,
}: QuoteCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [quoteText, setQuoteText] = useState(
    defaultQuote || `Key moment from "${video.title}"`
  );
  const [style, setStyle] = useState<CardStyle>('noir');
  const [atSec, setAtSec] = useState(Math.max(0, Math.floor(timestampSeconds)));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shareUrl = (() => {
    try {
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('v', video.id);
      if (atSec > 0) url.searchParams.set('t', String(atSec));
      return url.toString();
    } catch {
      return `/?v=${video.id}&t=${atSec}`;
    }
  })();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 1200;
    const h = 630;
    canvas.width = w;
    canvas.height = h;
    const cfg = STYLE_CONFIG[style];

    const drawCard = (img: HTMLImageElement | null) => {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, cfg.bgA);
      grad.addColorStop(1, cfg.bgB);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Decorative accent bar
      ctx.fillStyle = cfg.accent;
      ctx.fillRect(64, 68, 56, 6);

      // Right-side preview thumbnail card
      const tx = 710;
      const ty = 155;
      const tw = 426;
      const th = 240;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, 18);
      ctx.clip();
      if (img) {
        ctx.drawImage(img, tx, ty, tw, th);
      } else {
        const tg = ctx.createLinearGradient(tx, ty, tx + tw, ty + th);
        tg.addColorStop(0, '#e11d48');
        tg.addColorStop(1, '#1e1b4b');
        ctx.fillStyle = tg;
        ctx.fillRect(tx, ty, tw, th);
      }
      ctx.restore();

      // Timestamp badge on thumbnail
      const tsLabel = formatClock(atSec);
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.beginPath();
      ctx.roundRect(tx + tw - 88, ty + th - 42, 74, 28, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 16px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(tsLabel, tx + tw - 76, ty + th - 22);

      // Brand header
      ctx.fillStyle = cfg.muted;
      ctx.font = '600 20px system-ui, -apple-system, sans-serif';
      ctx.fillText('KINOFRAME · MOMENT QUOTE', 64, 118);

      // Main quote text
      ctx.fillStyle = cfg.text;
      ctx.font = '700 42px system-ui, -apple-system, sans-serif';
      const qLines = wrapText(ctx, `“${quoteText || video.title}”`, 590, 5);
      qLines.forEach((ln, idx) => {
        ctx.fillText(ln, 64, 210 + idx * 54);
      });

      // Video meta footer
      ctx.fillStyle = cfg.text;
      ctx.font = '600 24px system-ui, -apple-system, sans-serif';
      const titleLines = wrapText(ctx, video.title, 590, 1);
      ctx.fillText(titleLines[0] ?? video.title, 64, 520);

      ctx.fillStyle = cfg.muted;
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${video.channelName}  ·  ${formatClock(atSec)}`, 64, 558);

      // Channel avatar dot
      ctx.fillStyle = cfg.accent;
      ctx.beginPath();
      ctx.arc(724, 428, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText(video.channelName.slice(0, 1).toUpperCase(), 718, 434);
      ctx.fillStyle = cfg.muted;
      ctx.font = '500 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(video.channelHandle, 752, 434);
    };

    let cancelled = false;
    if (video.thumbnailUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!cancelled) drawCard(img);
      };
      img.onerror = () => {
        if (!cancelled) drawCard(null);
      };
      img.src = video.thumbnailUrl;
    } else {
      drawCard(null);
    }
    return () => {
      cancelled = true;
    };
  }, [video, quoteText, style, atSec]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `kinoframe-quote-${video.id}-${atSec}s.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onNotify?.('Quote card downloaded as PNG.');
    } catch {
      onNotify?.('Could not export card image due to cross-origin thumbnail restrictions.');
    }
  };

  const handleCopyText = async () => {
    const copyStr = `“${quoteText}”\n— ${video.title} (${video.channelName}) at ${formatClock(atSec)}\n${shareUrl}`;
    if (!navigator.clipboard?.writeText) {
      onNotify?.('Clipboard access is not available in this browser.');
      return;
    }
    try {
      await navigator.clipboard.writeText(copyStr);
      setCopied(true);
      onNotify?.('Quote and timestamp link copied.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.('Could not copy quote. Please copy manually.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quote-card-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <h2
            id="quote-card-title"
            className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2"
          >
            <Quote className="w-4 h-4 text-[#e11d48]" />
            Create shareable quote card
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

        <div className="p-5 space-y-4">
          <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950">
            <canvas ref={canvasRef} className="w-full h-auto block" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_160px] gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Quote or highlight line
              </label>
              <textarea
                value={quoteText}
                onChange={(e) => setQuoteText(e.target.value)}
                maxLength={220}
                rows={2}
                placeholder="Type a memorable line or takeaway..."
                className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48] resize-none"
              />
            </div>
            <div className="space-y-2">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Timestamp (sec)
                </label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(1, video.durationSeconds)}
                  value={atSec}
                  onChange={(e) => setAtSec(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm font-mono-num focus:outline-none focus:border-[#e11d48]"
                />
              </div>
              <div className="flex gap-1">
                {(['noir', 'crimson', 'paper'] as CardStyle[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStyle(s)}
                    className={`flex-1 h-8 rounded-md text-xs font-medium cursor-pointer border ${
                      style === s
                        ? 'border-[#e11d48] bg-[#e11d48] text-white'
                        : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {STYLE_CONFIG[s].label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={handleCopyText}
              className="h-9 px-3.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy quote & link'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="h-9 px-4 rounded-lg bg-[#e11d48] text-white text-xs font-medium flex items-center gap-1.5 hover:bg-[#be123c] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
