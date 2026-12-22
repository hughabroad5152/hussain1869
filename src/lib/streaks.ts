import { SavedVideoItem } from '../types';

export interface WatchStreakStats {
  currentStreak: number;
  longestStreak: number;
  watchedToday: boolean;
  totalVideos: number;
  distinctDays: number;
  milestones: {
    id: string;
    label: string;
    description: string;
    unlocked: boolean;
    progressLabel: string;
  }[];
}

function dayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeWatchStreaks(
  history: SavedVideoItem[],
  likesCount = 0
): WatchStreakStats {
  const uniqueDays = Array.from(
    new Set(history.filter((h) => h.savedAtMs > 0).map((h) => dayKey(h.savedAtMs)))
  ).sort();

  const dayNumbers = uniqueDays.map((k) => {
    const [y, m, d] = k.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  });

  let longest = 0;
  let run = 0;
  for (let i = 0; i < dayNumbers.length; i++) {
    if (i === 0 || dayNumbers[i] === dayNumbers[i - 1] + 1) run++;
    else run = 1;
    if (run > longest) longest = run;
  }

  const todayMs = Date.now();
  const todayUtc = Math.floor(
    Date.UTC(
      new Date(todayMs).getFullYear(),
      new Date(todayMs).getMonth(),
      new Date(todayMs).getDate()
    ) / 86_400_000
  );
  const daySet = new Set(dayNumbers);
  const watchedToday = daySet.has(todayUtc);

  let current = 0;
  let cursor = watchedToday ? todayUtc : todayUtc - 1;
  while (daySet.has(cursor)) {
    current++;
    cursor--;
  }

  const totalVideos = history.length;
  const nightWatches = history.filter((h) => {
    const hr = new Date(h.savedAtMs).getHours();
    return hr >= 22 || hr < 5;
  }).length;

  return {
    currentStreak: current,
    longestStreak: longest,
    watchedToday,
    totalVideos,
    distinctDays: uniqueDays.length,
    milestones: [
      {
        id: 'first',
        label: 'First frame',
        description: 'Watch your first video',
        unlocked: totalVideos >= 1,
        progressLabel: `${Math.min(totalVideos, 1)}/1`,
      },
      {
        id: 'streak3',
        label: '3-day streak',
        description: 'Watch on 3 consecutive days',
        unlocked: longest >= 3,
        progressLabel: `${Math.min(longest, 3)}/3 days`,
      },
      {
        id: 'streak7',
        label: 'Week regular',
        description: 'Watch on 7 consecutive days',
        unlocked: longest >= 7,
        progressLabel: `${Math.min(longest, 7)}/7 days`,
      },
      {
        id: 'ten',
        label: 'Film buff',
        description: 'Watch 10 videos',
        unlocked: totalVideos >= 10,
        progressLabel: `${Math.min(totalVideos, 10)}/10`,
      },
      {
        id: 'curator',
        label: 'Supporter',
        description: 'Like 5 videos',
        unlocked: likesCount >= 5,
        progressLabel: `${Math.min(likesCount, 5)}/5`,
      },
      {
        id: 'night',
        label: 'Late screening',
        description: 'Watch a video after 10 PM',
        unlocked: nightWatches >= 1,
        progressLabel: `${Math.min(nightWatches, 1)}/1`,
      },
    ],
  };
}
