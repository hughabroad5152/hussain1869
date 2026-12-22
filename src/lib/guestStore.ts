import { ChannelSummary, Playlist, SavedVideoItem, SubscriptionItem } from '../types';

const KEYS = {
  likes: 'kinoframe_guest_likes',
  watchLater: 'kinoframe_guest_watch_later',
  history: 'kinoframe_guest_history',
  subscriptions: 'kinoframe_guest_subscriptions',
  playlists: 'kinoframe_guest_playlists',
  commentLikes: 'kinoframe_comment_likes',
  autoplay: 'kinoframe_autoplay',
  ambient: 'kinoframe_ambient_mode',
  channelPrefs: 'kinoframe_channel_profile',
} as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function loadGuestLibrary(): {
  likes: SavedVideoItem[];
  watchLater: SavedVideoItem[];
  history: SavedVideoItem[];
  subscriptions: SubscriptionItem[];
  playlists: Playlist[];
} {
  return {
    likes: readJson<SavedVideoItem[]>(KEYS.likes, []),
    watchLater: readJson<SavedVideoItem[]>(KEYS.watchLater, []),
    history: readJson<SavedVideoItem[]>(KEYS.history, []),
    subscriptions: readJson<SubscriptionItem[]>(KEYS.subscriptions, []),
    playlists: readJson<Playlist[]>(KEYS.playlists, []),
  };
}

export function hasGuestLibraryData(): boolean {
  const g = loadGuestLibrary();
  return (
    g.likes.length > 0 ||
    g.watchLater.length > 0 ||
    g.history.length > 0 ||
    g.subscriptions.length > 0 ||
    g.playlists.length > 0
  );
}

export function clearGuestLibrary(): void {
  try {
    localStorage.removeItem(KEYS.likes);
    localStorage.removeItem(KEYS.watchLater);
    localStorage.removeItem(KEYS.history);
    localStorage.removeItem(KEYS.subscriptions);
    localStorage.removeItem(KEYS.playlists);
  } catch {
    // Ignore storage errors
  }
}

export function saveGuestLikes(items: SavedVideoItem[]): void {
  writeJson(KEYS.likes, items.slice(0, 200));
}

export function loadGuestDislikes(): SavedVideoItem[] {
  return readJson<SavedVideoItem[]>('kinoframe_guest_dislikes', []);
}

export function saveGuestDislikes(items: SavedVideoItem[]): void {
  writeJson('kinoframe_guest_dislikes', items.slice(0, 200));
}

export function saveGuestWatchLater(items: SavedVideoItem[]): void {
  writeJson(KEYS.watchLater, items.slice(0, 200));
}

export function saveGuestHistory(items: SavedVideoItem[]): void {
  writeJson(KEYS.history, items.slice(0, 120));
}

export function saveGuestSubscriptions(items: SubscriptionItem[]): void {
  writeJson(KEYS.subscriptions, items.slice(0, 120));
}

export function saveGuestPlaylists(items: Playlist[]): void {
  writeJson(KEYS.playlists, items.slice(0, 50));
}

export function loadLikedCommentIds(scope = 'guest'): string[] {
  return readJson<string[]>(`${KEYS.commentLikes}_${scope}`, []);
}

export function saveLikedCommentIds(ids: string[], scope = 'guest'): void {
  writeJson(`${KEYS.commentLikes}_${scope}`, ids.slice(0, 500));
}

export function loadAutoplayPreference(): boolean {
  try {
    const val = localStorage.getItem(KEYS.autoplay);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function saveAutoplayPreference(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.autoplay, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function loadAmbientPreference(): boolean {
  try {
    const val = localStorage.getItem(KEYS.ambient);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function saveAmbientPreference(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.ambient, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function loadChannelOverride(channelId: string): Partial<ChannelSummary> | null {
  const all = readJson<Record<string, Partial<ChannelSummary>>>(KEYS.channelPrefs, {});
  return all[channelId] ?? null;
}

export function saveChannelOverride(
  channelId: string,
  data: Partial<ChannelSummary>
): void {
  const all = readJson<Record<string, Partial<ChannelSummary>>>(KEYS.channelPrefs, {});
  all[channelId] = { ...all[channelId], ...data };
  writeJson(KEYS.channelPrefs, all);
}

// --- Wave 4: Queue, Hidden/Muted, Guest Notes, Poll Votes, Post Likes, Read Notifs ---
const W4_KEYS = {
  queue: 'kinoframe_upnext_queue',
  hiddenVideos: 'kinoframe_hidden_videos',
  mutedChannels: 'kinoframe_muted_channels',
  guestNotes: 'kinoframe_guest_notes',
  pollVotes: 'kinoframe_poll_votes',
  postLikes: 'kinoframe_post_likes',
  notifReadAt: 'kinoframe_notif_read_at',
} as const;

export function loadQueueIds(): string[] {
  return readJson<string[]>(W4_KEYS.queue, []);
}

export function saveQueueIds(ids: string[]): void {
  writeJson(W4_KEYS.queue, ids.slice(0, 100));
}

export function loadHiddenVideoIds(): string[] {
  return readJson<string[]>(W4_KEYS.hiddenVideos, []);
}

export function saveHiddenVideoIds(ids: string[]): void {
  writeJson(W4_KEYS.hiddenVideos, ids.slice(0, 200));
}

export function loadMutedChannelIds(): string[] {
  return readJson<string[]>(W4_KEYS.mutedChannels, []);
}

export function saveMutedChannelIds(ids: string[]): void {
  writeJson(W4_KEYS.mutedChannels, ids.slice(0, 100));
}

export function loadGuestNotes(videoId: string): {
  id: string;
  userId: string;
  videoId: string;
  timestampSeconds: number;
  text: string;
  createdAtMs: number;
}[] {
  const all = readJson<
    Record<
      string,
      { id: string; userId: string; videoId: string; timestampSeconds: number; text: string; createdAtMs: number }[]
    >
  >(W4_KEYS.guestNotes, {});
  return all[videoId] ?? [];
}

export function saveGuestNotes(
  videoId: string,
  notes: {
    id: string;
    userId: string;
    videoId: string;
    timestampSeconds: number;
    text: string;
    createdAtMs: number;
  }[]
): void {
  const all = readJson<
    Record<
      string,
      { id: string; userId: string; videoId: string; timestampSeconds: number; text: string; createdAtMs: number }[]
    >
  >(W4_KEYS.guestNotes, {});
  all[videoId] = notes.slice(0, 100);
  writeJson(W4_KEYS.guestNotes, all);
}

export function loadPollVotes(): Record<string, number> {
  return readJson<Record<string, number>>(W4_KEYS.pollVotes, {});
}

export function savePollVote(postId: string, optionIdx: number): void {
  const all = loadPollVotes();
  all[postId] = optionIdx;
  writeJson(W4_KEYS.pollVotes, all);
}

export function loadLikedPostIds(scope = 'guest'): string[] {
  return readJson<string[]>(`${W4_KEYS.postLikes}_${scope}`, []);
}

export function saveLikedPostIds(ids: string[], scope = 'guest'): void {
  writeJson(`${W4_KEYS.postLikes}_${scope}`, ids.slice(0, 300));
}

export function loadNotifReadAt(scope = 'guest'): number {
  return readJson<number>(`${W4_KEYS.notifReadAt}_${scope}`, 0);
}

export function saveNotifReadAt(ms: number, scope = 'guest'): void {
  writeJson(`${W4_KEYS.notifReadAt}_${scope}`, ms);
}

export interface AudioPreference {
  volume: number;
  muted: boolean;
  boostPct: number;
  eqPreset: 'flat' | 'bass' | 'vocal' | 'cinema' | 'night';
  skipSeconds?: number;
}

const VALID_EQ = new Set(['flat', 'bass', 'vocal', 'cinema', 'night']);
const VALID_SKIP = new Set([5, 10, 15, 30]);

export function loadAudioPreference(): AudioPreference {
  const saved = readJson<Partial<AudioPreference>>('kinoframe_audio_pref', {});
  const rawVol = typeof saved.volume === 'number' && Number.isFinite(saved.volume) ? saved.volume : 0.8;
  const volume = Math.max(0, Math.min(1, rawVol));
  const muted = Boolean(saved.muted);
  const rawBoost =
    typeof saved.boostPct === 'number' && Number.isFinite(saved.boostPct) ? saved.boostPct : 100;
  const boostPct = Math.max(100, Math.min(200, Math.round(rawBoost)));
  const eqPreset =
    typeof saved.eqPreset === 'string' && VALID_EQ.has(saved.eqPreset)
      ? (saved.eqPreset as AudioPreference['eqPreset'])
      : 'flat';
  const skipSeconds =
    typeof saved.skipSeconds === 'number' && VALID_SKIP.has(saved.skipSeconds)
      ? saved.skipSeconds
      : 10;
  return { volume: volume === 0 && !muted ? 0.8 : volume, muted, boostPct, eqPreset, skipSeconds };
}

export function saveAudioPreference(pref: Partial<AudioPreference>): void {
  const current = loadAudioPreference();
  writeJson('kinoframe_audio_pref', {
    volume: Math.max(0, Math.min(1, pref.volume ?? current.volume)),
    muted: pref.muted !== undefined ? Boolean(pref.muted) : current.muted,
    boostPct: Math.max(100, Math.min(200, Math.round(pref.boostPct ?? current.boostPct))),
    eqPreset:
      pref.eqPreset && VALID_EQ.has(pref.eqPreset) ? pref.eqPreset : current.eqPreset,
    skipSeconds:
      pref.skipSeconds !== undefined && VALID_SKIP.has(pref.skipSeconds)
        ? pref.skipSeconds
        : current.skipSeconds ?? 10,
  });
}

// --- Wave 6: Search History, Feed Density, Guest Feed Folders, Premiere Reminders ---
const W6_KEYS = {
  searchHistory: 'kinoframe_search_history',
  feedDensity: 'kinoframe_feed_density',
  feedFolders: 'kinoframe_guest_feed_folders',
  premiereReminders: 'kinoframe_premiere_reminders',
} as const;

export function loadSearchHistory(): string[] {
  return readJson<string[]>(W6_KEYS.searchHistory, []).slice(0, 12);
}

export function saveSearchHistory(items: string[]): void {
  writeJson(W6_KEYS.searchHistory, items.slice(0, 12));
}

export function loadFeedDensity(): 'grid' | 'list' {
  try {
    return localStorage.getItem(W6_KEYS.feedDensity) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export function saveFeedDensity(density: 'grid' | 'list'): void {
  try {
    localStorage.setItem(W6_KEYS.feedDensity, density);
  } catch {
    // Ignore storage errors
  }
}

export function loadGuestFeedFolders(): {
  id: string;
  userId: string;
  name: string;
  channelIds: string[];
  createdAtMs: number;
  updatedAtMs: number;
}[] {
  return readJson(W6_KEYS.feedFolders, []);
}

export function saveGuestFeedFolders(
  folders: {
    id: string;
    userId: string;
    name: string;
    channelIds: string[];
    createdAtMs: number;
    updatedAtMs: number;
  }[]
): void {
  writeJson(W6_KEYS.feedFolders, folders.slice(0, 20));
}

export function loadPremiereReminders(): string[] {
  return readJson<string[]>(W6_KEYS.premiereReminders, []);
}

export function savePremiereReminders(videoIds: string[]): void {
  writeJson(W6_KEYS.premiereReminders, videoIds.slice(0, 100));
}

// --- Comfort, Accessibility & Safe Mode Preferences ---
export interface StoredSubtitleStyle {
  size: 'sm' | 'md' | 'lg' | 'xl';
  color: 'white' | 'yellow' | 'cyan';
  bg: 'dark' | 'translucent' | 'outline' | 'none';
}

export interface StoredVideoFilters {
  brightness: number;
  contrast: number;
}

const VALID_SUB_SIZE = new Set(['sm', 'md', 'lg', 'xl']);
const VALID_SUB_COLOR = new Set(['white', 'yellow', 'cyan']);
const VALID_SUB_BG = new Set(['dark', 'translucent', 'outline', 'none']);

export function loadSubtitleStyle(): StoredSubtitleStyle {
  const saved = readJson<Partial<StoredSubtitleStyle>>('kinoframe_sub_style', {});
  return {
    size: saved.size && VALID_SUB_SIZE.has(saved.size) ? saved.size : 'md',
    color: saved.color && VALID_SUB_COLOR.has(saved.color) ? saved.color : 'white',
    bg: saved.bg && VALID_SUB_BG.has(saved.bg) ? saved.bg : 'dark',
  };
}

export function saveSubtitleStyle(style: StoredSubtitleStyle): void {
  writeJson('kinoframe_sub_style', style);
}

export function loadVideoFilters(): StoredVideoFilters {
  const saved = readJson<Partial<StoredVideoFilters>>('kinoframe_video_filters', {});
  const brightness =
    typeof saved.brightness === 'number' && Number.isFinite(saved.brightness)
      ? Math.max(50, Math.min(150, Math.round(saved.brightness)))
      : 100;
  const contrast =
    typeof saved.contrast === 'number' && Number.isFinite(saved.contrast)
      ? Math.max(50, Math.min(150, Math.round(saved.contrast)))
      : 100;
  return { brightness, contrast };
}

export function saveVideoFilters(filters: StoredVideoFilters): void {
  writeJson('kinoframe_video_filters', {
    brightness: Math.max(50, Math.min(150, Math.round(filters.brightness))),
    contrast: Math.max(50, Math.min(150, Math.round(filters.contrast))),
  });
}

export function loadSafeMode(): boolean {
  try {
    return localStorage.getItem('kinoframe_safe_mode') === '1';
  } catch {
    return false;
  }
}

export function saveSafeMode(enabled: boolean): void {
  try {
    localStorage.setItem('kinoframe_safe_mode', enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}
