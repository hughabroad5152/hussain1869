import { Playlist, SavedVideoItem, SubscriptionItem, ViewerProfile } from '../types';

const PROFILES_KEY = 'kinoframe_viewer_profiles';
const ACTIVE_PROFILE_KEY = 'kinoframe_active_profile_id';

export const DEFAULT_PROFILE_ID = 'profile_main';

export const DEFAULT_PROFILE: ViewerProfile = {
  id: DEFAULT_PROFILE_ID,
  name: 'Main',
  avatarColor: '#e11d48',
  kidMode: false,
  isDefault: true,
  createdAtMs: 0,
};

export const PROFILE_AVATAR_COLORS = [
  '#e11d48',
  '#0284c7',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
];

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
    // Ignore storage quota issues
  }
}

export function loadViewerProfiles(): ViewerProfile[] {
  const list = readJson<ViewerProfile[]>(PROFILES_KEY, []);
  if (!Array.isArray(list) || list.length === 0) return [DEFAULT_PROFILE];
  const hasDefault = list.some((p) => p.id === DEFAULT_PROFILE_ID);
  return hasDefault ? list.slice(0, 5) : [DEFAULT_PROFILE, ...list.slice(0, 4)];
}

export function saveViewerProfiles(profiles: ViewerProfile[]): void {
  writeJson(PROFILES_KEY, profiles.slice(0, 5));
}

export function loadActiveProfileId(): string {
  try {
    const saved = localStorage.getItem(ACTIVE_PROFILE_KEY);
    if (!saved) return DEFAULT_PROFILE_ID;
    const profiles = loadViewerProfiles();
    return profiles.some((p) => p.id === saved) ? saved : DEFAULT_PROFILE_ID;
  } catch {
    return DEFAULT_PROFILE_ID;
  }
}

export function saveActiveProfileId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROFILE_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

export interface ScopedProfileLibrary {
  likes: SavedVideoItem[];
  dislikes: SavedVideoItem[];
  watchLater: SavedVideoItem[];
  history: SavedVideoItem[];
  subscriptions: SubscriptionItem[];
  playlists: Playlist[];
}

function scopeKey(profileId: string, bucket: string): string {
  return `kinoframe_profile_${profileId}_${bucket}`;
}

export function loadProfileLibrary(profileId: string): ScopedProfileLibrary {
  return {
    likes: readJson<SavedVideoItem[]>(scopeKey(profileId, 'likes'), []),
    dislikes: readJson<SavedVideoItem[]>(scopeKey(profileId, 'dislikes'), []),
    watchLater: readJson<SavedVideoItem[]>(scopeKey(profileId, 'watchLater'), []),
    history: readJson<SavedVideoItem[]>(scopeKey(profileId, 'history'), []),
    subscriptions: readJson<SubscriptionItem[]>(scopeKey(profileId, 'subscriptions'), []),
    playlists: readJson<Playlist[]>(scopeKey(profileId, 'playlists'), []),
  };
}

export function saveProfileBucket<K extends keyof ScopedProfileLibrary>(
  profileId: string,
  bucket: K,
  items: ScopedProfileLibrary[K]
): void {
  const max = bucket === 'playlists' ? 50 : bucket === 'history' || bucket === 'subscriptions' ? 120 : 200;
  writeJson(scopeKey(profileId, bucket), items.slice(0, max));
}

export function clearProfileLibrary(profileId: string): void {
  if (profileId === DEFAULT_PROFILE_ID) return;
  try {
    for (const b of ['likes', 'dislikes', 'watchLater', 'history', 'subscriptions', 'playlists']) {
      localStorage.removeItem(scopeKey(profileId, b));
    }
  } catch {
    // Ignore storage errors
  }
}
