import { Video } from '../types';

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > 2) return 3;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function tokenMatchScore(token: string, words: string[], haystack: string): number {
  if (!token) return 0;
  if (haystack.includes(token)) return token.length >= 4 ? 12 : 9;
  // Subsequence fuzzy check for short typos
  let best = 0;
  for (const w of words) {
    if (w.startsWith(token)) return 10;
    if (token.length >= 3 && Math.abs(w.length - token.length) <= 2) {
      const dist = levenshtein(token, w);
      if (dist === 1) best = Math.max(best, 7);
      else if (dist === 2 && token.length >= 5) best = Math.max(best, 4);
    }
  }
  return best;
}

export function scoreVideoSearch(video: Video, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;
  const title = video.title.toLowerCase();
  const channel = video.channelName.toLowerCase();
  const category = video.category.toLowerCase();
  const desc = video.description.toLowerCase();
  const tags = (video.tags ?? []).join(' ').toLowerCase();
  const combined = `${title} ${channel} ${category} ${tags} ${desc}`;

  if (title.includes(q)) return 40 + (title.startsWith(q) ? 10 : 0);
  if (channel.includes(q) || category.includes(q) || tags.includes(q)) return 28;

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 0;

  const titleWords = title.split(/[^a-z0-9]+/).filter(Boolean);
  const allWords = `${title} ${channel} ${category} ${tags}`.split(/[^a-z0-9]+/).filter(Boolean);

  let total = 0;
  for (const token of tokens) {
    const titleScore = tokenMatchScore(token, titleWords, title);
    const anyScore = tokenMatchScore(token, allWords, combined);
    const s = Math.max(titleScore * 1.4, anyScore);
    if (s <= 0) return 0;
    total += s;
  }
  return total;
}

export function fuzzyFilterVideos(videos: Video[], rawQuery: string): Video[] {
  const q = rawQuery.trim();
  if (!q) return videos;
  return videos
    .map((v) => ({ v, score: scoreVideoSearch(v, q) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.v);
}
