import { useMemo } from 'react';
import { Award, BarChart3, Clock, Flame, Heart, PlayCircle, Tv } from 'lucide-react';
import { computeWatchStreaks } from '../lib/streaks';
import { useI18n } from '../lib/i18n';
import { SavedVideoItem, SubscriptionItem, Video } from '../types';

interface ViewingStatsViewProps {
  history: SavedVideoItem[];
  likes: SavedVideoItem[];
  watchLater: SavedVideoItem[];
  subscriptions: SubscriptionItem[];
  allVideos: Video[];
  onOpenChannel: (channelId: string) => void;
  onPlayVideo: (video: Video) => void;
}

function formatTotalWatchTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${Math.max(0, Math.round(seconds))}s`;
}

export function ViewingStatsView({
  history,
  likes,
  watchLater,
  subscriptions,
  allVideos,
  onOpenChannel,
  onPlayVideo,
}: ViewingStatsViewProps) {
  const { t } = useI18n();

  const stats = useMemo(() => {
    const videoById = new Map(allVideos.map((v) => [v.id, v]));
    let totalSeconds = 0;
    const categoryCounts = new Map<string, number>();
    const channelMap = new Map<
      string,
      { id: string; name: string; color: string; count: number; seconds: number }
    >();

    for (const item of history) {
      const matched = videoById.get(item.videoId);
      const sec =
        item.progressSeconds && item.progressSeconds > 0
          ? item.progressSeconds
          : Math.min(matched?.durationSeconds ?? 180, 180);
      totalSeconds += sec;

      const cat = item.category || matched?.category || 'Cinema';
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);

      const chId = matched?.channelId || '';
      const chName = item.channelName || matched?.channelName || 'Creator';
      const key = chId || chName;
      const existing = channelMap.get(key);
      if (existing) {
        existing.count += 1;
        existing.seconds += sec;
      } else {
        channelMap.set(key, {
          id: chId,
          name: chName,
          color: matched?.channelAvatarColor || '#e11d48',
          count: 1,
          seconds: sec,
        });
      }
    }

    const topCategories = Array.from(categoryCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const topChannels = Array.from(channelMap.values())
      .sort((a, b) => b.count - a.count || b.seconds - a.seconds)
      .slice(0, 5);

    const streaks = computeWatchStreaks(history, likes.length);

    return { totalSeconds, topCategories, topChannels, streaks, videoById };
  }, [history, likes.length, allVideos]);

  const maxCatCount = stats.topCategories[0]?.count ?? 1;

  return (
    <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-6 pb-16 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 flex items-center gap-2.5">
          <BarChart3 className="w-7 h-7 text-[#e11d48]" />
          {t('statsTitle')}
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t('statsSub')}</p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Clock className="w-4 h-4 text-[#e11d48]" />
            Watch time
          </div>
          <div className="mt-2 font-display text-2xl font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
            {formatTotalWatchTime(stats.totalSeconds)}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <PlayCircle className="w-4 h-4 text-sky-500" />
            Videos watched
          </div>
          <div className="mt-2 font-display text-2xl font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
            {history.length}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Flame className="w-4 h-4 text-amber-500" />
            Current streak
          </div>
          <div className="mt-2 font-display text-2xl font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
            {stats.streaks.currentStreak}d
            <span className="ml-2 text-xs font-normal text-zinc-500">
              Best {stats.streaks.longestStreak}d
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Heart className="w-4 h-4 text-rose-500" />
            Saved &amp; following
          </div>
          <div className="mt-2 font-display text-2xl font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
            {likes.length + watchLater.length}
            <span className="ml-2 text-xs font-normal text-zinc-500">
              {subscriptions.length} subs
            </span>
          </div>
        </div>
      </div>

      {/* Top Categories + Top Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
          <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 mb-4">
            Top categories
          </h2>
          {stats.topCategories.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
              Start watching videos to see your favorite categories here.
            </p>
          ) : (
            <div className="space-y-3">
              {stats.topCategories.map((cat) => {
                const pct = Math.max(8, Math.round((cat.count / maxCatCount) * 100));
                return (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-800 dark:text-zinc-200">
                        {cat.name}
                      </span>
                      <span className="font-mono-num text-zinc-500 dark:text-zinc-400">
                        {cat.count} {cat.count === 1 ? 'video' : 'videos'}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#e11d48] to-[#fb7185] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
          <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 mb-4 flex items-center gap-2">
            <Tv className="w-4 h-4 text-[#e11d48]" />
            Top channels
          </h2>
          {stats.topChannels.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
              Channels you watch most will appear here.
            </p>
          ) : (
            <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
              {stats.topChannels.map((ch) => (
                <button
                  key={ch.id || ch.name}
                  type="button"
                  disabled={!ch.id}
                  onClick={() => ch.id && onOpenChannel(ch.id)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 rounded-lg px-2 -mx-2 transition-colors cursor-pointer disabled:cursor-default"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-8 h-8 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                      style={{ backgroundColor: ch.color }}
                    >
                      {ch.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {ch.name}
                    </span>
                  </div>
                  <span className="text-xs font-mono-num text-zinc-500 dark:text-zinc-400 shrink-0">
                    {ch.count}× · {formatTotalWatchTime(ch.seconds)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Milestones */}
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
        <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 mb-4 flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-500" />
          Personal milestones
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {stats.streaks.milestones.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl border p-3.5 transition-colors ${
                m.unlocked
                  ? 'border-amber-500/40 bg-amber-500/[0.06]'
                  : 'border-zinc-200/80 dark:border-zinc-800/80 opacity-65'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {m.label}
                </span>
                <span
                  className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                    m.unlocked
                      ? 'bg-amber-500 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                  }`}
                >
                  {m.unlocked ? 'Unlocked' : 'Locked'}
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{m.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Recently watched quick replay */}
      {history.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
          <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 mb-3">
            Jump back in
          </h2>
          <div className="flex flex-wrap gap-2">
            {history.slice(0, 6).map((h) => {
              const vid = stats.videoById.get(h.videoId);
              if (!vid) return null;
              return (
                <button
                  key={h.videoId}
                  type="button"
                  onClick={() => onPlayVideo(vid)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-[#e11d48] hover:text-white text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer truncate max-w-[260px]"
                >
                  {vid.title}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
