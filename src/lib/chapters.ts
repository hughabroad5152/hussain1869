import { parseDurationToSeconds } from './format';

export interface VideoChapter {
  label: string;
  start: number;
  end: number;
}

const CHAPTER_LINE_RE = /^(?:[-•*]\s*)?(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:[-–—:]\s*|\s+)(.+)$/;

export function parseChaptersFromDescription(
  description: string,
  durationSeconds: number
): VideoChapter[] {
  if (!description || !durationSeconds || durationSeconds <= 0) return [];
  const raw: { label: string; start: number }[] = [];
  const seen = new Set<number>();

  for (const line of description.split(/\r?\n/)) {
    const match = line.trim().match(CHAPTER_LINE_RE);
    if (!match) continue;
    const sec = parseDurationToSeconds(match[1]);
    const label = match[2].trim().slice(0, 80);
    if (!label || sec < 0 || sec >= durationSeconds || seen.has(sec)) continue;
    seen.add(sec);
    raw.push({ label, start: sec });
  }

  if (raw.length < 2) return [];
  raw.sort((a, b) => a.start - b.start);

  return raw.map((ch, idx) => ({
    label: ch.label,
    start: ch.start,
    end: idx < raw.length - 1 ? raw[idx + 1].start : durationSeconds,
  }));
}

export function getActiveChapter(
  chapters: VideoChapter[],
  currentTime: number
): VideoChapter | null {
  if (chapters.length === 0) return null;
  let active: VideoChapter | null = null;
  for (const ch of chapters) {
    if (currentTime >= ch.start) active = ch;
    else break;
  }
  return active ?? chapters[0];
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

function parseVttTimestamp(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] ?? 0;
}

export function parseSubtitleFileToVtt(content: string): {
  vttText: string;
  cues: SubtitleCue[];
} {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const vttBody = normalized.startsWith('WEBVTT')
    ? normalized
    : `WEBVTT\n\n${normalized.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`;

  const cues: SubtitleCue[] = [];
  const blocks = vttBody.split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;
    const [startRaw, endRaw] = lines[arrowIdx].split('-->');
    const start = parseVttTimestamp(startRaw);
    const end = parseVttTimestamp(endRaw.split(/\s+/)[0]);
    const text = lines
      .slice(arrowIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (text && end > start) {
      cues.push({ start, end, text });
    }
  }

  return { vttText: vttBody, cues };
}
