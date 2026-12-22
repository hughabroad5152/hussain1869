import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileJson,
  FileSpreadsheet,
  Flame,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { BANNER_PRESETS } from '../lib/banners';
import { extractYouTubeId, formatCountCompact, formatTimeAgo } from '../lib/format';
import { loadChannelOverride, saveChannelOverride } from '../lib/guestStore';
import { checkCorsSupport, extractVimeoId } from '../lib/mediaDiagnostics';
import { computeWatchStreaks } from '../lib/streaks';
import {
  downloadAnalyticsCsv,
  exportChannelAnalyticsToNewSheet,
  syncChannelAnalyticsToExistingSheet,
  WorkspaceAuthError,
} from '../services/workspaceService';
import {
  ChannelSummary,
  SavedVideoItem,
  VIDEO_CATEGORIES,
  Video,
  VideoCategory,
  VideoVisibility,
} from '../types';
import { useAuth } from './FirebaseProvider';
import { ThumbnailArt } from './ThumbnailArt';

interface CreatorStudioViewProps {
  myVideos: Video[];
  channel: ChannelSummary;
  history?: SavedVideoItem[];
  allVideos?: Video[];
  onOpenUpload: () => void;
  onEditVideo: (video: Video) => void;
  onDeleteVideo: (video: Video) => void;
  onPlayVideo: (video: Video) => void;
  onBulkUpdateVideos?: (
    videoIds: string[],
    updates: { visibility?: VideoVisibility; category?: Exclude<VideoCategory, 'All'> }
  ) => Promise<void>;
  onExportBackupJson?: () => void;
  onSaveChannel: (data: {
    id: string;
    name: string;
    handle: string;
    avatarColor: string;
    bio: string;
    bannerStyle?: string;
    bannerUrl?: string;
    trailerVideoId?: string;
    tipUrl?: string;
  }) => Promise<void>;
  onNotify: (msg: string) => void;
}

const AVATAR_COLORS = [
  '#e11d48',
  '#0284c7',
  '#059669',
  '#7c3aed',
  '#b45309',
  '#475569',
  '#0f766e',
  '#db2777',
];

interface LinkedSheet {
  spreadsheetId: string;
  spreadsheetUrl: string;
  lastSyncedAt: number;
}

function loadLinkedSheet(uid: string): LinkedSheet | null {
  try {
    const raw = localStorage.getItem(`kinoframe_sheet_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LinkedSheet;
    return parsed?.spreadsheetId ? parsed : null;
  } catch {
    return null;
  }
}

function saveLinkedSheet(uid: string, sheet: LinkedSheet | null): void {
  try {
    if (!sheet) localStorage.removeItem(`kinoframe_sheet_${uid}`);
    else localStorage.setItem(`kinoframe_sheet_${uid}`, JSON.stringify(sheet));
  } catch {
    // Ignore storage issues
  }
}

export function CreatorStudioView({
  myVideos,
  channel,
  history = [],
  allVideos = [],
  onOpenUpload,
  onEditVideo,
  onDeleteVideo,
  onPlayVideo,
  onBulkUpdateVideos,
  onExportBackupJson,
  onSaveChannel,
  onNotify,
}: CreatorStudioViewProps) {
  const { user, signIn, workspaceToken, connectWorkspace, clearWorkspaceToken } = useAuth();
  const [name, setName] = useState(channel.name);
  const [handle, setHandle] = useState(channel.handle);
  const [bio, setBio] = useState(channel.bio);
  const [avatarColor, setAvatarColor] = useState(channel.avatarColor);
  const [bannerStyle, setBannerStyle] = useState(channel.bannerStyle ?? 'slate');
  const [bannerUrl, setBannerUrl] = useState(channel.bannerUrl ?? '');
  const [trailerVideoId, setTrailerVideoId] = useState(channel.trailerVideoId ?? '');
  const [tipUrl, setTipUrl] = useState(channel.tipUrl ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | VideoVisibility>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkCategory, setBulkCategory] = useState<Exclude<VideoCategory, 'All'>>('Cinema');
  const [linkedSheet, setLinkedSheet] = useState<LinkedSheet | null>(null);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [confirmOverwriteSheet, setConfirmOverwriteSheet] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthResults, setHealthResults] = useState<
    { id: string; title: string; status: 'ok' | 'warn' | 'error'; detail: string }[] | null
  >(null);

  const runMediaHealthCheck = async () => {
    setCheckingHealth(true);
    const results: { id: string; title: string; status: 'ok' | 'warn' | 'error'; detail: string }[] = [];
    for (const v of myVideos) {
      const url = v.videoUrl.trim();
      if (!url) {
        results.push({ id: v.id, title: v.title, status: 'warn', detail: 'Storyboard only (no video URL)' });
        continue;
      }
      if (url.startsWith('http://')) {
        results.push({ id: v.id, title: v.title, status: 'warn', detail: 'Uses HTTP (auto-upgraded to HTTPS)' });
        continue;
      }
      if (extractYouTubeId(url) || extractVimeoId(url)) {
        results.push({ id: v.id, title: v.title, status: 'ok', detail: 'Valid embed link (YouTube/Vimeo)' });
        continue;
      }
      try {
        const corsOk = await checkCorsSupport(url);
        results.push({
          id: v.id,
          title: v.title,
          status: corsOk ? 'ok' : 'warn',
          detail: corsOk
            ? 'Reachable HTTPS with CORS (full EQ/boost)'
            : 'Reachable or opaque remote stream (native audio)',
        });
      } catch {
        results.push({ id: v.id, title: v.title, status: 'error', detail: 'Could not reach URL' });
      }
    }
    setHealthResults(results);
    setCheckingHealth(false);
    onNotify(`Checked media health for ${results.length} video${results.length === 1 ? '' : 's'}.`);
  };

  useEffect(() => {
    const cached = loadChannelOverride(channel.id);
    setName(cached?.name ?? channel.name);
    setHandle(cached?.handle ?? channel.handle);
    setBio(cached?.bio ?? channel.bio);
    setAvatarColor(cached?.avatarColor ?? channel.avatarColor);
    setBannerStyle(cached?.bannerStyle ?? channel.bannerStyle ?? 'slate');
    setBannerUrl(cached?.bannerUrl ?? channel.bannerUrl ?? '');
    setTrailerVideoId(cached?.trailerVideoId ?? channel.trailerVideoId ?? '');
    setTipUrl(cached?.tipUrl ?? channel.tipUrl ?? '');
  }, [channel]);

  useEffect(() => {
    if (user) setLinkedSheet(loadLinkedSheet(user.uid));
    else setLinkedSheet(null);
  }, [user]);

  const filteredVideos = useMemo(
    () =>
      visibilityFilter === 'all'
        ? myVideos
        : myVideos.filter((v) => v.visibility === visibilityFilter),
    [myVideos, visibilityFilter]
  );

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const v of myVideos) {
      totals.set(v.category, (totals.get(v.category) ?? 0) + v.viewsCount);
    }
    const maxCat = Math.max(1, ...Array.from(totals.values()));
    return Array.from(totals.entries())
      .map(([cat, views]) => ({ cat, views, pct: Math.max(6, Math.round((views / maxCat) * 100)) }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 5);
  }, [myVideos]);

  const watchStats = useMemo(() => {
    const videoById = new Map(allVideos.map((v) => [v.id, v]));
    let totalSeconds = 0;
    let completedCount = 0;
    const catSeconds = new Map<string, number>();

    for (const h of history) {
      const matched = videoById.get(h.videoId);
      const sec = Math.max(0, h.progressSeconds ?? 0);
      totalSeconds += sec;
      const cat = matched?.category ?? h.category ?? 'Cinema';
      catSeconds.set(cat, (catSeconds.get(cat) ?? 0) + Math.max(sec, 1));
      if (matched && matched.durationSeconds > 0 && sec >= matched.durationSeconds * 0.8) {
        completedCount += 1;
      }
    }

    const maxSec = Math.max(1, ...Array.from(catSeconds.values()));
    const categories = Array.from(catSeconds.entries())
      .map(([cat, secs]) => ({
        cat,
        minutes: Math.max(1, Math.round(secs / 60)),
        pct: Math.max(6, Math.round((secs / maxSec) * 100)),
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 5);

    const hours = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const formattedTime = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
    const completionRate =
      history.length > 0 ? Math.round((completedCount / history.length) * 100) : 0;

    return {
      totalWatched: history.length,
      formattedTime,
      completedCount,
      completionRate,
      categories,
    };
  }, [history, allVideos]);

  if (!user) {
    return (
      <div className="max-w-md mx-auto my-16 px-6 py-12 text-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418]">
        <h1 className="font-display text-xl font-semibold text-zinc-950 dark:text-zinc-50">
          Creator Studio
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Sign in with Google to manage your channel, edit videos, export analytics to Google Sheets, and track engagement metrics.
        </p>
        <button
          type="button"
          onClick={() => void signIn()}
          className="mt-5 h-10 px-5 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] cursor-pointer"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const totalViews = myVideos.reduce((s, v) => s + v.viewsCount, 0);
  const totalLikes = myVideos.reduce((s, v) => s + v.likesCount, 0);
  const totalComments = myVideos.reduce((s, v) => s + v.commentsCount, 0);
  const maxViews = Math.max(1, ...myVideos.map((v) => v.viewsCount));
  const chartVideos = [...myVideos].sort((a, b) => b.viewsCount - a.viewsCount).slice(0, 6);
  const engagementRate =
    totalViews > 0 ? (((totalLikes + totalComments) / totalViews) * 100).toFixed(1) : '0.0';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBanner = bannerUrl.trim();
    if (cleanBanner && !cleanBanner.startsWith('https://') && !cleanBanner.startsWith('http://')) {
      onNotify('Banner URL must start with https:// or http://.');
      return;
    }
    const cleanTip = tipUrl.trim();
    if (cleanTip && !cleanTip.startsWith('https://') && !cleanTip.startsWith('http://')) {
      onNotify('Tip jar URL must start with https:// or http://.');
      return;
    }
    setSavingProfile(true);
    try {
      const payload = {
        id: channel.id,
        name: name.trim() || 'Creator Studio',
        handle: handle.trim().startsWith('@') ? handle.trim() : `@${handle.trim() || 'creator'}`,
        bio: bio.trim(),
        avatarColor,
        bannerStyle,
        bannerUrl: cleanBanner,
        trailerVideoId,
        tipUrl: cleanTip,
      };
      saveChannelOverride(channel.id, payload);
      await onSaveChannel(payload);
      onNotify('Channel profile updated.');
    } catch {
      onNotify('Could not save channel profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredVideos.map((v) => v.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleIds));
    }
  };

  const applyBulkVisibility = async (visibility: VideoVisibility) => {
    if (!onBulkUpdateVideos || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      await onBulkUpdateVideos(Array.from(selectedIds), { visibility });
      setSelectedIds(new Set());
    } finally {
      setBulkBusy(false);
    }
  };

  const applyBulkCategory = async () => {
    if (!onBulkUpdateVideos || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      await onBulkUpdateVideos(Array.from(selectedIds), { category: bulkCategory });
      setSelectedIds(new Set());
    } finally {
      setBulkBusy(false);
    }
  };

  const ensureToken = async (): Promise<string | null> => {
    if (workspaceToken) return workspaceToken;
    return await connectWorkspace();
  };

  const handleCreateSheet = async () => {
    setSheetError(null);
    const token = await ensureToken();
    if (!token) return;
    setSyncingSheet(true);
    try {
      const result = await exportChannelAnalyticsToNewSheet(token, name || channel.name, myVideos);
      const next: LinkedSheet = {
        spreadsheetId: result.spreadsheetId,
        spreadsheetUrl: result.spreadsheetUrl,
        lastSyncedAt: Date.now(),
      };
      setLinkedSheet(next);
      saveLinkedSheet(user.uid, next);
      onNotify('Exported analytics to a new Google Sheet.');
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        clearWorkspaceToken();
      }
      setSheetError(err instanceof Error ? err.message : 'Could not export to Google Sheets.');
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleConfirmSyncExistingSheet = async () => {
    if (!linkedSheet) return;
    setConfirmOverwriteSheet(false);
    setSheetError(null);
    const token = await ensureToken();
    if (!token) return;
    setSyncingSheet(true);
    try {
      const result = await syncChannelAnalyticsToExistingSheet(
        token,
        linkedSheet.spreadsheetId,
        myVideos
      );
      const next: LinkedSheet = {
        ...linkedSheet,
        spreadsheetUrl: result.spreadsheetUrl,
        lastSyncedAt: Date.now(),
      };
      setLinkedSheet(next);
      saveLinkedSheet(user.uid, next);
      onNotify('Google Sheet updated with latest channel stats.');
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        clearWorkspaceToken();
      }
      setSheetError(err instanceof Error ? err.message : 'Could not update Google Sheet.');
    } finally {
      setSyncingSheet(false);
    }
  };

  const visibilityLabel: Record<VideoVisibility, string> = {
    public: 'Public',
    unlisted: 'Unlisted',
    draft: 'Draft',
    scheduled: 'Scheduled',
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
            Creator Studio
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Manage published, unlisted, and draft videos, view charts, and sync analytics to Google Sheets
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {onExportBackupJson && (
            <button
              type="button"
              onClick={onExportBackupJson}
              className="h-10 px-3.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-sm font-medium flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-zinc-700 whitespace-nowrap cursor-pointer"
            >
              <FileJson className="w-4 h-4" />
              Backup JSON
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              downloadAnalyticsCsv(myVideos, name || channel.name);
              onNotify('Downloaded CSV analytics report.');
            }}
            className="h-10 px-3.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-sm font-medium flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-zinc-700 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onOpenUpload}
            className="h-10 px-4 rounded-lg bg-[#e11d48] text-white text-sm font-medium flex items-center gap-2 hover:bg-[#be123c] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Upload video
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl p-5 bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" />
            Total views
          </div>
          <div className="mt-2 font-display text-2xl font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
            {formatCountCompact(totalViews)}
          </div>
        </div>
        <div className="rounded-xl p-5 bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
            <ThumbsUp className="w-3.5 h-3.5" />
            Total likes
          </div>
          <div className="mt-2 font-display text-2xl font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
            {formatCountCompact(totalLikes)}
          </div>
        </div>
        <div className="rounded-xl p-5 bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5" />
            Comments
          </div>
          <div className="mt-2 font-display text-2xl font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
            {formatCountCompact(totalComments)}
          </div>
        </div>
        <div className="rounded-xl p-5 bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Engagement rate
          </div>
          <div className="mt-2 font-display text-2xl font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
            {engagementRate}%
          </div>
        </div>
      </div>

      {/* Analytics Charts Row */}
      {myVideos.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6">
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50 mb-4">
              Top videos by views & engagement
            </h2>
            <div className="space-y-3">
              {chartVideos.map((v) => {
                const viewPct = Math.max(4, Math.round((v.viewsCount / maxViews) * 100));
                const engagePct =
                  v.viewsCount > 0
                    ? Math.min(viewPct, Math.max(2, Math.round(((v.likesCount + v.commentsCount) / maxViews) * 100)))
                    : 0;
                return (
                  <div key={v.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-zinc-800 dark:text-zinc-200 font-medium truncate">
                        {v.title}
                      </span>
                      <span className="font-mono-num text-zinc-500 dark:text-zinc-400 shrink-0">
                        {v.viewsCount} views · {v.likesCount + v.commentsCount} interactions
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden relative">
                      <div
                        className="absolute inset-y-0 left-0 bg-zinc-300 dark:bg-zinc-700 rounded-full"
                        style={{ width: `${viewPct}%` }}
                      />
                      {engagePct > 0 && (
                        <div
                          className="absolute inset-y-0 left-0 bg-[#e11d48] rounded-full"
                          style={{ width: `${engagePct}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex items-center gap-4 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
                Views
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#e11d48]" />
                Likes & comments
              </span>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50 mb-4">
              Views by category
            </h2>
            <div className="space-y-3">
              {categoryBreakdown.map((item) => (
                <div key={item.cat} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-700 dark:text-zinc-300">{item.cat}</span>
                    <span className="font-mono-num text-zinc-500 dark:text-zinc-400">
                      {item.views}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full bg-[#e11d48] rounded-full"
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Retention Curve & Engagement Insights */}
      {(() => {
        const streakStats = computeWatchStreaks(history);
        const videoMap = new Map(allVideos.map((v) => [v.id, v]));
        const completionRatios = history
          .map((h) => {
            const vid = videoMap.get(h.videoId);
            const dur = vid?.durationSeconds ?? 0;
            if (!dur || !h.progressSeconds) return null;
            return Math.max(0, Math.min(1, h.progressSeconds / dur));
          })
          .filter((r): r is number => r !== null);
        const checkpoints = [0, 20, 40, 60, 80, 100];
        const retentionPoints = checkpoints.map((pct) => {
          if (completionRatios.length === 0) return { pct, value: pct === 0 ? 100 : 0 };
          const ratio = pct / 100;
          const reached = completionRatios.filter((r) => r >= ratio).length;
          return { pct, value: Math.round((reached / completionRatios.length) * 100) };
        });
        const svgW = 520;
        const svgH = 140;
        const padX = 28;
        const padY = 16;
        const plotW = svgW - padX * 2;
        const plotH = svgH - padY * 2;
        const coords = retentionPoints.map((pt, i) => ({
          x: padX + (i / (checkpoints.length - 1)) * plotW,
          y: padY + plotH - (pt.value / 100) * plotH,
          ...pt,
        }));
        const linePath = coords
          .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`)
          .join(' ');
        const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${padY + plotH} L ${coords[0].x} ${padY + plotH} Z`;

        return (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6">
            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#e11d48]" />
                  Audience retention curve
                </h2>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {completionRatios.length > 0
                    ? `Across ${completionRatios.length} tracked watch sessions`
                    : 'Watch videos to build retention data'}
                </span>
              </div>
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-36 sm:h-40 overflow-visible"
                role="img"
                aria-label="Audience retention curve across playback checkpoints"
              >
                {[0, 50, 100].map((lvl) => {
                  const y = padY + plotH - (lvl / 100) * plotH;
                  return (
                    <g key={lvl}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={svgW - padX}
                        y2={y}
                        className="stroke-zinc-200 dark:stroke-zinc-800"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={padX - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-zinc-400 text-[9px] font-mono-num"
                      >
                        {lvl}%
                      </text>
                    </g>
                  );
                })}
                <path d={areaPath} fill="rgba(225, 29, 72, 0.14)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#e11d48"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {coords.map((c) => (
                  <g key={c.pct}>
                    <circle cx={c.x} cy={c.y} r="3.5" fill="#e11d48" />
                    <text
                      x={c.x}
                      y={svgH - 2}
                      textAnchor="middle"
                      className="fill-zinc-500 text-[9px] font-mono-num"
                    >
                      {c.pct}%
                    </text>
                  </g>
                ))}
              </svg>
            </section>

            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-500" />
                  Watch streak & milestones
                </h2>
                <span className="text-xs font-mono-num font-semibold text-amber-600 dark:text-amber-400">
                  {streakStats.currentStreak}d streak
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 p-2.5">
                  <div className="text-lg font-display font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
                    {streakStats.currentStreak}
                  </div>
                  <div className="text-[10px] text-zinc-500">Current</div>
                </div>
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 p-2.5">
                  <div className="text-lg font-display font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
                    {streakStats.longestStreak}
                  </div>
                  <div className="text-[10px] text-zinc-500">Longest</div>
                </div>
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 p-2.5">
                  <div className="text-lg font-display font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
                    {streakStats.distinctDays}
                  </div>
                  <div className="text-[10px] text-zinc-500">Active days</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {streakStats.milestones.slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-2.5 flex items-start gap-2 ${
                      m.unlocked
                        ? 'border-amber-500/40 bg-amber-500/10'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/40 opacity-70'
                    }`}
                  >
                    <Award
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        m.unlocked ? 'text-amber-500' : 'text-zinc-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {m.label}
                      </div>
                      <div className="text-[10px] text-zinc-500 font-mono-num">
                        {m.progressLabel}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        );
      })()}

      {/* Personal Watch Stats */}
      {watchStats.totalWatched > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#e11d48]" />
              Personal watch-time insights
            </h2>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Based on your watch history
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)] gap-6 items-start">
            <div className="grid grid-cols-3 md:grid-cols-1 gap-3">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800/70">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Time watched</div>
                <div className="mt-1 font-display text-lg font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
                  {watchStats.formattedTime}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800/70">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Videos watched</div>
                <div className="mt-1 font-display text-lg font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
                  {watchStats.totalWatched}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800/70">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Completion rate</div>
                <div className="mt-1 font-display text-lg font-bold font-mono-num text-zinc-950 dark:text-zinc-50">
                  {watchStats.completionRate}%
                </div>
              </div>
            </div>
            <div className="space-y-3">
              <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Top categories by watch time
              </div>
              {watchStats.categories.map((item) => (
                <div key={item.cat} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-800 dark:text-zinc-200 font-medium">{item.cat}</span>
                    <span className="font-mono-num text-zinc-500 dark:text-zinc-400">
                      {item.minutes} min
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full bg-[#e11d48] rounded-full"
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Main Split: Videos table + Sidebar (Sheets Sync + Channel Branding) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                Channel content
              </h2>
              {filteredVideos.length > 0 && onBulkUpdateVideos && (
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-[#e11d48] inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  {filteredVideos.every((v) => selectedIds.has(v.id))
                    ? 'Deselect all'
                    : 'Select all'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 overflow-x-auto no-scrollbar">
              {(['all', 'public', 'scheduled', 'unlisted', 'draft'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setVisibilityFilter(tab)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize cursor-pointer whitespace-nowrap ${
                    visibilityFilter === tab
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {/* Bulk actions toolbar */}
          {selectedIds.size > 0 && onBulkUpdateVideos && (
            <div className="px-5 py-2.5 bg-[#e11d48]/[0.06] dark:bg-[#e11d48]/[0.12] border-b border-zinc-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 font-mono-num">
                {selectedIds.size} selected
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['public', 'unlisted', 'draft'] as VideoVisibility[]).map((vis) => (
                  <button
                    key={vis}
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void applyBulkVisibility(vis)}
                    className="h-7 px-2.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 font-medium capitalize hover:border-[#e11d48] cursor-pointer disabled:opacity-50"
                  >
                    Set {vis}
                  </button>
                ))}
                <select
                  value={bulkCategory}
                  onChange={(e) => setBulkCategory(e.target.value as Exclude<VideoCategory, 'All'>)}
                  className="h-7 px-2 rounded-md bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs"
                >
                  {VIDEO_CATEGORIES.filter((c): c is Exclude<VideoCategory, 'All'> => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void applyBulkCategory()}
                  className="h-7 px-2.5 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-medium cursor-pointer disabled:opacity-50"
                >
                  Apply category
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="h-7 px-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {filteredVideos.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-4">
                {myVideos.length === 0
                  ? 'No videos uploaded yet. Publish your first video or import from Google Drive.'
                  : `No ${visibilityFilter} videos yet.`}
              </p>
              {myVideos.length === 0 && (
                <button
                  type="button"
                  onClick={onOpenUpload}
                  className="h-9 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer"
                >
                  Upload your first video
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
              {filteredVideos.map((v) => {
                const barPct = Math.max(4, Math.round((v.viewsCount / maxViews) * 100));
                const checked = selectedIds.has(v.id);
                return (
                  <div
                    key={v.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center gap-4 transition-colors ${
                      checked
                        ? 'bg-[#e11d48]/[0.04] dark:bg-[#e11d48]/[0.08]'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                    }`}
                  >
                    {onBulkUpdateVideos && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectId(v.id)}
                        aria-label={`Select ${v.title}`}
                        className="w-4 h-4 accent-[#e11d48] shrink-0 cursor-pointer"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onPlayVideo(v)}
                      className="relative w-32 aspect-video rounded-lg overflow-hidden shrink-0 bg-zinc-900 cursor-pointer"
                    >
                      <ThumbnailArt
                        src={v.thumbnailUrl}
                        theme={v.thumbnailTheme}
                        title={v.title}
                        category={v.category}
                      />
                      <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono-num">
                        {v.duration}
                      </span>
                    </button>

                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onPlayVideo(v)}
                        className="text-left text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#e11d48] truncate block max-w-full cursor-pointer"
                      >
                        {v.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span
                          className={
                            v.visibility === 'draft'
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : v.visibility === 'unlisted'
                              ? 'text-sky-600 dark:text-sky-400 font-medium'
                              : v.visibility === 'scheduled'
                              ? 'text-violet-600 dark:text-violet-400 font-medium inline-flex items-center gap-1'
                              : ''
                          }
                        >
                          {v.visibility === 'scheduled' && <CalendarClock className="w-3 h-3" />}
                          {visibilityLabel[v.visibility]}
                        </span>
                        {v.visibility === 'scheduled' && v.scheduledAtMs && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num text-[11px] text-violet-600 dark:text-violet-400">
                              {v.scheduledAtMs <= Date.now()
                                ? 'Ready to publish'
                                : new Date(v.scheduledAtMs).toLocaleString(undefined, {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                            </span>
                            {v.scheduledAtMs <= Date.now() && onBulkUpdateVideos && (
                              <button
                                type="button"
                                onClick={() => void onBulkUpdateVideos([v.id], { visibility: 'public' })}
                                className="px-2 py-0.5 rounded bg-[#e11d48] text-white text-[11px] font-medium hover:bg-[#be123c] cursor-pointer"
                              >
                                Publish now
                              </button>
                            )}
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{v.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTimeAgo(v.createdAtMs)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{v.viewsCount} views</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{v.likesCount} likes</span>
                      </div>
                      <div className="mt-2 h-1.5 w-full max-w-xs rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-[#e11d48] rounded-full"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayVideo(v)}
                        aria-label="Watch video"
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditVideo(v)}
                        aria-label="Edit video"
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteVideo(v)}
                        aria-label="Delete video"
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:text-[#e11d48] hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right column: Google Sheets Sync + Channel Customization */}
        <div className="space-y-6">
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-[#e11d48]" />
              <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                Google Sheets sync
              </h2>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Export your real channel analytics to Google Sheets or update your linked spreadsheet anytime.
            </p>

            {sheetError && (
              <p className="text-xs text-[#e11d48] font-medium">{sheetError}</p>
            )}

            {linkedSheet && (
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    Linked spreadsheet
                  </span>
                  <a
                    href={linkedSheet.spreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#e11d48] hover:text-[#be123c] font-medium"
                  >
                    Open
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="text-zinc-500 dark:text-zinc-400">
                  Last synced {formatTimeAgo(linkedSheet.lastSyncedAt)}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              {linkedSheet && (
                <button
                  type="button"
                  disabled={syncingSheet}
                  onClick={() => setConfirmOverwriteSheet(true)}
                  className="w-full h-9 rounded-lg bg-[#e11d48] text-white text-xs font-medium flex items-center justify-center gap-2 hover:bg-[#be123c] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingSheet ? 'animate-spin' : ''}`} />
                  {workspaceToken ? 'Sync latest stats to Sheet' : 'Reconnect & sync to Sheet'}
                </button>
              )}
              <button
                type="button"
                disabled={syncingSheet}
                onClick={() => void handleCreateSheet()}
                className="w-full h-9 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium flex items-center justify-center gap-2 hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {workspaceToken
                  ? 'Export to new Google Sheet'
                  : 'Connect Google & export Sheet'}
              </button>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#e11d48]" />
                <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  Media health
                </h2>
              </div>
              <button
                type="button"
                disabled={checkingHealth || myVideos.length === 0}
                onClick={() => void runMediaHealthCheck()}
                className="h-8 px-3 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-[11px] font-medium disabled:opacity-50 cursor-pointer"
              >
                {checkingHealth ? 'Checking...' : 'Run check'}
              </button>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Scan uploaded video URLs for HTTPS, embed validity, and CORS audio-boost compatibility.
            </p>
            {healthResults && (
              <div className="max-h-56 overflow-y-auto divide-y divide-zinc-200/70 dark:divide-zinc-800/70 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80">
                {healthResults.map((res) => (
                  <div key={res.id} className="px-3 py-2 flex items-start gap-2 text-xs">
                    {res.status === 'ok' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          res.status === 'error' ? 'text-[#e11d48]' : 'text-amber-500'
                        }`}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {res.title}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {res.detail}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5">
            <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 mb-4">
              Customize channel
            </h2>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center gap-3.5">
                <div
                  className="w-14 h-14 rounded-full text-white font-display text-xl font-bold flex items-center justify-center shrink-0"
                  style={{ backgroundColor: avatarColor }}
                >
                  {(name || 'C').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {name || 'Creator Studio'}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {handle || '@creator'}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Avatar color
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {AVATAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setAvatarColor(hex)}
                      aria-label={`Select color ${hex}`}
                      className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                        avatarColor === hex
                          ? 'ring-2 ring-offset-2 ring-zinc-900 dark:ring-white dark:ring-offset-[#141418] scale-105'
                          : ''
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Channel name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Handle
                </label>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  maxLength={50}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Banner gradient
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {BANNER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setBannerStyle(preset.id)}
                      className={`h-8 rounded-lg bg-gradient-to-r ${preset.className} text-[11px] font-medium text-white/90 flex items-center justify-center cursor-pointer ${
                        bannerStyle === preset.id && !bannerUrl
                          ? 'ring-2 ring-offset-2 ring-[#e11d48] dark:ring-offset-[#141418]'
                          : 'opacity-85 hover:opacity-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Custom banner image URL (optional)
                </label>
                <input
                  type="url"
                  value={bannerUrl}
                  onChange={(e) => setBannerUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Tip jar link (optional)
                </label>
                <input
                  type="url"
                  value={tipUrl}
                  onChange={(e) => setTipUrl(e.target.value)}
                  placeholder="https://ko-fi.com/yourhandle"
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
                />
              </div>

              {myVideos.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Featured channel trailer
                  </label>
                  <select
                    value={trailerVideoId}
                    onChange={(e) => setTrailerVideoId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
                  >
                    <option value="">None</option>
                    {myVideos
                      .filter((v) => v.visibility === 'public')
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.title}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Bio
                </label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Tell viewers what your channel makes..."
                  className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48] resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full h-9 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-sm font-medium hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
              >
                {savingProfile ? 'Saving...' : 'Save channel profile'}
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Explicit confirmation dialog before modifying an existing Google Sheet */}
      {confirmOverwriteSheet && linkedSheet && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-sheet-sync-title"
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 space-y-4"
          >
            <h3
              id="confirm-sheet-sync-title"
              className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Update linked Google Sheet?
            </h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              This will replace the values in the first tab of your linked Google Sheet with the latest analytics rows for {myVideos.length}{' '}
              {myVideos.length === 1 ? 'video' : 'videos'}.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOverwriteSheet(false)}
                className="h-9 px-4 rounded-lg text-sm text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSyncExistingSheet()}
                className="h-9 px-4 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] cursor-pointer"
              >
                Confirm & update
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
