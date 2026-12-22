import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderPlus, LayoutGrid, List, MessageSquare, Pencil, ThumbsUp, Trash2, BadgeCheck } from 'lucide-react';
import { AdminPanelView } from './components/AdminPanelView';
import { AnnouncementBanner } from './components/AnnouncementBanner';
import { ChannelView } from './components/ChannelView';
import { CreatorStudioView } from './components/CreatorStudioView';
import { DeleteVideoModal } from './components/DeleteVideoModal';
import { EditVideoModal } from './components/EditVideoModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedFolderModal } from './components/FeedFolderModal';
import { FirebaseProvider, useAuth } from './components/FirebaseProvider';
import { Header } from './components/Header';
import { HeroSpotlight } from './components/HeroSpotlight';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { MiniPlayer } from './components/MiniPlayer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlaylistsView } from './components/PlaylistsView';
import { ProfileSwitcherModal } from './components/ProfileSwitcherModal';
import { QueueDrawer } from './components/QueueDrawer';
import { hasSafeModePin, SafeModePinModal, SafeModePinModalMode } from './components/SafeModePinModal';
import { SaveToPlaylistModal } from './components/SaveToPlaylistModal';
import { ShortsView } from './components/ShortsView';
import { Sidebar } from './components/Sidebar';
import { UploadModal } from './components/UploadModal';
import { VideoCard } from './components/VideoCard';
import { ViewingStatsView } from './components/ViewingStatsView';
import { WatchView } from './components/WatchView';
import { CURATED_VIDEOS } from './data/curatedVideos';
import { canDeleteVideo as canUserDeleteVideo, isAdminUser } from './lib/admin';
import { formatTimeAgo, makeSafeId } from './lib/format';
import {
  clearGuestLibrary,
  hasGuestLibraryData,
  loadAmbientPreference,
  loadAudioPreference,
  loadAutoplayPreference,
  loadChannelOverride,
  loadFeedDensity,
  loadGuestDislikes,
  loadGuestFeedFolders,
  loadGuestLibrary,
  loadHiddenVideoIds,
  loadMutedChannelIds,
  loadNotifReadAt,
  loadQueueIds,
  loadSafeMode,
  saveAmbientPreference,
  saveAudioPreference,
  saveAutoplayPreference,
  saveFeedDensity,
  saveGuestDislikes,
  saveGuestFeedFolders,
  saveGuestHistory,
  saveGuestLikes,
  saveGuestPlaylists,
  saveGuestSubscriptions,
  saveGuestWatchLater,
  saveHiddenVideoIds,
  saveMutedChannelIds,
  saveNotifReadAt,
  saveQueueIds,
  saveSafeMode,
} from './lib/guestStore';
import { I18nProvider, useI18n } from './lib/i18n';
import {
  clearProfileLibrary,
  DEFAULT_PROFILE_ID,
  loadActiveProfileId,
  loadProfileLibrary,
  loadViewerProfiles,
  saveActiveProfileId,
  saveProfileBucket,
  saveViewerProfiles,
} from './lib/profiles';
import { fuzzyFilterVideos } from './lib/search';
import {
  clearFeaturedHero,
  fetchFeaturedHero,
  fetchRecentCommunityFeed,
  fetchSiteAnnouncement,
  fetchVerifiedChannels,
  saveFeaturedHero,
  setChannelVerified,
} from './services/moderationService';
import { fetchWatchParty } from './services/partyService';
import {
  bulkUpdateVideos,
  createFeedFolderDoc,
  createPlaylistDoc,
  deleteFeedFolderDoc,
  deletePlaylistDoc,
  deletePublishedVideo,
  ensureVideoDocExists,
  fetchDeletedVideoIds,
  fetchFeedFolders,
  fetchMyVideos,
  fetchPublicVideos,
  fetchSharedPlaylist,
  fetchUserAudioPreferences,
  fetchUserDislikes,
  fetchUserLibrary,
  fetchVideoById,
  incrementVideoView,
  mergeGuestLibraryToFirestore,
  publishOrSyncSharedPlaylist,
  publishVideo,
  recordWatchHistory,
  removeHistoryItem,
  saveChannelProfile,
  saveUserAudioPreferences,
  toggleDislikeVideo,
  toggleLikeVideo,
  toggleSubscription,
  toggleWatchLater,
  updateFeedFolderDoc,
  updatePlaylistDoc,
  updatePublishedVideo,
  updateSharedPlaylistVideos,
} from './services/videoService';
import {
  fetchAutomationSettings,
  fetchClassificationJobs,
} from './services/automationService';
import {
  AppNotification,
  AppView,
  AutomationSettings,
  ChannelSummary,
  CommunityPost,
  DurationFilter,
  FeedDensity,
  FeedFolder,
  FeedSort,
  Playlist,
  SavedVideoItem,
  SharedPlaylist,
  SiteAnnouncement,
  SubscriptionItem,
  UserAudioPreferences,
  VIDEO_CATEGORIES,
  Video,
  VideoCategory,
  VideoVisibility,
  ViewerProfile,
} from './types';

const MATURE_CONTENT_RE = /(nsfw|mature|18\+|explicit|gore|adult|violent|violence|horror)/i;

function isMatureTagged(video: Video): boolean {
  const haystack = `${video.title} ${video.description} ${(video.tags ?? []).join(' ')}`;
  return MATURE_CONTENT_RE.test(haystack);
}

function KinoFrameShell() {
  const { user, authReady, authError, clearAuthError, signIn } = useAuth();
  const { t } = useI18n();

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kinoframe_theme');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  const [autoplay, setAutoplay] = useState<boolean>(() => loadAutoplayPreference());
  const [syncedAudioPrefs, setSyncedAudioPrefs] = useState<UserAudioPreferences>(() => {
    const a = loadAudioPreference();
    return {
      volume: a.volume,
      muted: a.muted,
      boostPct: a.boostPct,
      eqPreset: a.eqPreset,
      ambientMode: loadAmbientPreference(),
      autoplay: loadAutoplayPreference(),
      skipSeconds: a.skipSeconds ?? 10,
    };
  });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [view, setView] = useState<AppView>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const vParam = params.get('v');
      const partyParam = params.get('party');
      const playlistParam = params.get('playlist');
      const inviteParam = params.get('invite');
      const validParty = partyParam && /^[a-zA-Z0-9_-]{1,128}$/.test(partyParam) ? partyParam : undefined;
      const validInvite = inviteParam && /^[a-zA-Z0-9_-]{4,64}$/.test(inviteParam) ? inviteParam : undefined;
      if (vParam && /^[a-zA-Z0-9_-]{1,128}$/.test(vParam)) {
        return { type: 'watch', videoId: vParam, partyId: validParty };
      }
      if (playlistParam && /^[a-zA-Z0-9_-]{1,128}$/.test(playlistParam)) {
        return { type: 'playlists', playlistId: playlistParam, invite: validInvite };
      }
    } catch {
      // Fallback to home
    }
    return { type: 'home' };
  });

  const [selectedCategory, setSelectedCategory] = useState<VideoCategory>('All');
  const [feedSort, setFeedSort] = useState<FeedSort>('newest');
  const [feedDensity, setFeedDensity] = useState<FeedDensity>(() => loadFeedDensity());
  const [durationFilter, setDurationFilter] = useState<DurationFilter>('all');
  const [searchFilterChip, setSearchFilterChip] = useState<
    'all' | 'short' | 'medium' | 'long' | 'mp4' | 'chapters'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [deleteTargetVideo, setDeleteTargetVideo] = useState<Video | null>(null);
  const [deletedVideoIds, setDeletedVideoIds] = useState<string[]>([]);
  const [playlistTargetVideo, setPlaylistTargetVideo] = useState<Video | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [queueIds, setQueueIds] = useState<string[]>(() => loadQueueIds());
  const [hiddenVideoIds, setHiddenVideoIds] = useState<string[]>(() => loadHiddenVideoIds());
  const [mutedChannelIds, setMutedChannelIds] = useState<string[]>(() => loadMutedChannelIds());
  const [notifReadAt, setNotifReadAt] = useState<number>(() => loadNotifReadAt());
  const [feedFolders, setFeedFolders] = useState<FeedFolder[]>(() => loadGuestFeedFolders());
  const [selectedFolderId, setSelectedFolderId] = useState<'all' | string>('all');
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FeedFolder | null>(null);
  const [sharedPlaylist, setSharedPlaylist] = useState<SharedPlaylist | null>(null);
  const [safeMode, setSafeMode] = useState<boolean>(() => loadSafeMode());
  const [hasSafePin, setHasSafePin] = useState<boolean>(() => hasSafeModePin());
  const [pinModalMode, setPinModalMode] = useState<SafeModePinModalMode | null>(null);
  const [profiles, setProfiles] = useState<ViewerProfile[]>(() => loadViewerProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() => loadActiveProfileId());
  const [profilesOpen, setProfilesOpen] = useState(false);
  const [pinnedHeroVideoId, setPinnedHeroVideoId] = useState<string>('');
  const [announcement, setAnnouncement] = useState<SiteAnnouncement | null>(null);
  const [verifiedChannelIds, setVerifiedChannelIds] = useState<Set<string>>(() => new Set());
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [pendingReviewCount, setPendingReviewCount] = useState<number>(0);
  const [automationSettings, setAutomationSettings] = useState<AutomationSettings | null>(null);

  const isLocalProfile = activeProfileId !== DEFAULT_PROFILE_ID;
  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0],
    [profiles, activeProfileId]
  );

  const [miniPlayer, setMiniPlayer] = useState<{
    videoId: string;
    currentTime: number;
  } | null>(null);
  const [resumeTime, setResumeTime] = useState<number>(() => {
    try {
      const t = Number(new URLSearchParams(window.location.search).get('t') ?? 0);
      return Number.isFinite(t) && t > 0 ? Math.floor(t) : 0;
    } catch {
      return 0;
    }
  });

  const [remoteVideos, setRemoteVideos] = useState<Video[]>([]);
  const [myRemoteVideos, setMyRemoteVideos] = useState<Video[]>([]);
  const [likes, setLikes] = useState<SavedVideoItem[]>(() => loadGuestLibrary().likes);
  const [dislikes, setDislikes] = useState<SavedVideoItem[]>(() => loadGuestDislikes());
  const [visibleFeedCount, setVisibleFeedCount] = useState<number>(12);
  const [watchLater, setWatchLater] = useState<SavedVideoItem[]>(
    () => loadGuestLibrary().watchLater
  );
  const [history, setHistory] = useState<SavedVideoItem[]>(() => loadGuestLibrary().history);
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>(
    () => loadGuestLibrary().subscriptions
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() => loadGuestLibrary().playlists);
  const [localBlobMap, setLocalBlobMap] = useState<Record<string, string>>({});
  const [localThumbMap, setLocalThumbMap] = useState<Record<string, string>>({});
  const [channelVersion, setChannelVersion] = useState(0);
  const mergedUidRef = useRef<string | null>(null);

  useEffect(() => {
    setVisibleFeedCount(12);
  }, [
    view.type,
    selectedCategory,
    searchQuery,
    feedSort,
    durationFilter,
    searchFilterChip,
    selectedFolderId,
  ]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('kinoframe_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [darkMode]);

  // Shareable URL sync (?v=, ?party=, ?playlist=, ?invite=)
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (view.type === 'watch') {
        url.searchParams.set('v', view.videoId);
        if (view.partyId) url.searchParams.set('party', view.partyId);
        else url.searchParams.delete('party');
        url.searchParams.delete('playlist');
        url.searchParams.delete('invite');
      } else if (view.type === 'playlists' && view.playlistId) {
        url.searchParams.set('playlist', view.playlistId);
        if (view.invite) url.searchParams.set('invite', view.invite);
        else url.searchParams.delete('invite');
        url.searchParams.delete('v');
        url.searchParams.delete('t');
        url.searchParams.delete('party');
      } else {
        url.searchParams.delete('v');
        url.searchParams.delete('t');
        url.searchParams.delete('party');
        url.searchParams.delete('playlist');
        url.searchParams.delete('invite');
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history API restrictions
    }
  }, [view]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (authError) {
      notify(authError);
      clearAuthError();
    }
  }, [authError, clearAuthError, notify]);

  // Global keyboard shortcut guide (?)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.tagName === 'SELECT'
      ) {
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setShortcutsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Load public videos + admin-deleted video tombstones + direct ?v= video
  useEffect(() => {
    let active = true;
    fetchPublicVideos()
      .then((list) => {
        if (active) setRemoteVideos(list);
      })
      .catch(() => {
        // Curated catalog remains visible
      });
    fetchDeletedVideoIds()
      .then((ids) => {
        if (active && ids.length > 0) setDeletedVideoIds(ids);
      })
      .catch(() => {});
    fetchSiteAnnouncement()
      .then((banner) => {
        if (active) setAnnouncement(banner);
      })
      .catch(() => {});
    fetchVerifiedChannels()
      .then((records) => {
        if (active) {
          setVerifiedChannelIds(new Set(records.map((r) => r.channelId)));
        }
      })
      .catch(() => {});
    fetchFeaturedHero()
      .then((cfg) => {
        if (active && cfg?.videoId) setPinnedHeroVideoId(cfg.videoId);
      })
      .catch(() => {});

    try {
      const params = new URLSearchParams(window.location.search);
      const vParam = params.get('v');
      const partyParam = params.get('party');
      if (vParam && /^[a-zA-Z0-9_-]{1,128}$/.test(vParam)) {
        fetchVideoById(vParam)
          .then((found) => {
            if (active && found) {
              setRemoteVideos((prev) =>
                prev.some((p) => p.id === found.id) ? prev : [found, ...prev]
              );
            }
          })
          .catch(() => {});
      } else if (partyParam && /^[a-zA-Z0-9_-]{1,128}$/.test(partyParam)) {
        fetchWatchParty(partyParam)
          .then(async (party) => {
            if (!active || !party?.videoId) return;
            const found = await fetchVideoById(party.videoId);
            if (active && found) {
              setRemoteVideos((prev) =>
                prev.some((p) => p.id === found.id) ? prev : [found, ...prev]
              );
            }
            if (active) {
              setView({ type: 'watch', videoId: party.videoId, partyId: party.id });
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore URL errors
    }

    return () => {
      active = false;
    };
  }, []);

  // Load creator's own videos (including draft, unlisted & scheduled)
  useEffect(() => {
    if (!authReady || !user) {
      setMyRemoteVideos([]);
      return;
    }
    let active = true;
    fetchMyVideos(user.uid)
      .then((mine) => {
        if (active) setMyRemoteVideos(mine);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authReady, user]);

  // Sync audio & playback preferences from Firestore when signed in
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    fetchUserAudioPreferences(user.uid)
      .then((prefs) => {
        if (!active || !prefs) return;
        setSyncedAudioPrefs(prefs);
        setAutoplay(prefs.autoplay);
        saveAudioPreference({
          volume: prefs.volume,
          muted: prefs.muted,
          boostPct: prefs.boostPct,
          eqPreset: prefs.eqPreset,
          skipSeconds: prefs.skipSeconds ?? 10,
        });
        saveAmbientPreference(prefs.ambientMode);
        saveAutoplayPreference(prefs.autoplay);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authReady, user]);

  // Load custom subscription feed folders (Firestore when signed in, localStorage for guests)
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setFeedFolders(loadGuestFeedFolders());
      return;
    }
    let active = true;
    fetchFeedFolders(user.uid)
      .then((folders) => {
        if (active) setFeedFolders(folders);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authReady, user]);

  // Load shared collaborative playlist when viewing an external invite link
  useEffect(() => {
    if (view.type !== 'playlists' || !view.playlistId) {
      setSharedPlaylist(null);
      return;
    }
    let active = true;
    fetchSharedPlaylist(view.playlistId)
      .then((sp) => {
        if (active) setSharedPlaylist(sp);
      })
      .catch(() => {
        if (active) setSharedPlaylist(null);
      });
    return () => {
      active = false;
    };
  }, [view.type, view.type === 'playlists' ? view.playlistId : undefined]);

  // Load library & merge local guest data into Firestore on Google sign-in
  useEffect(() => {
    if (!authReady) return;
    if (isLocalProfile) {
      const scoped = loadProfileLibrary(activeProfileId);
      setLikes(scoped.likes);
      setDislikes(scoped.dislikes);
      setWatchLater(scoped.watchLater);
      setHistory(scoped.history);
      setSubscriptions(scoped.subscriptions);
      setPlaylists(scoped.playlists);
      return;
    }
    if (!user) {
      mergedUidRef.current = null;
      const guest = loadGuestLibrary();
      setLikes(guest.likes);
      setDislikes(loadGuestDislikes());
      setWatchLater(guest.watchLater);
      setHistory(guest.history);
      setSubscriptions(guest.subscriptions);
      setPlaylists(guest.playlists);
      return;
    }

    let active = true;
    fetchUserDislikes(user.uid)
      .then((d) => {
        if (active) setDislikes(d);
      })
      .catch(() => {});
    fetchUserLibrary(user.uid)
      .then(async (cloudLib) => {
        if (!active) return;

        if (mergedUidRef.current !== user.uid && hasGuestLibraryData()) {
          mergedUidRef.current = user.uid;
          const guest = loadGuestLibrary();
          try {
            const count = await mergeGuestLibraryToFirestore(user.uid, guest, cloudLib);
            clearGuestLibrary();
            if (count > 0 && active) {
              const refreshed = await fetchUserLibrary(user.uid);
              if (!active) return;
              setLikes(refreshed.likes);
              setWatchLater(refreshed.watchLater);
              setHistory(refreshed.history);
              setSubscriptions(refreshed.subscriptions);
              setPlaylists(refreshed.playlists);
              notify(`Synced ${count} local ${count === 1 ? 'item' : 'items'} to your Google account.`);
              return;
            }
          } catch {
            // Proceed with cloud data
          }
        }

        setLikes(cloudLib.likes);
        setWatchLater(cloudLib.watchLater);
        setHistory(cloudLib.history);
        setSubscriptions(cloudLib.subscriptions);
        setPlaylists(cloudLib.playlists);
      })
      .catch(() => {
        // Logged in service layer
      });

    return () => {
      active = false;
    };
  }, [authReady, user, isLocalProfile, activeProfileId, notify]);

  const isAdmin = isAdminUser(user);
  const canDeleteVideo = useCallback(
    (video: Video) => canUserDeleteVideo(user, video),
    [user]
  );

  useEffect(() => {
    if (!authReady || !isAdmin) {
      setPendingReviewCount(0);
      setAutomationSettings(null);
      return;
    }
    let active = true;
    Promise.all([fetchClassificationJobs(), fetchAutomationSettings()])
      .then(([jobs, settings]) => {
        if (!active) return;
        setPendingReviewCount(jobs.filter((j) => j.status === 'needs_review').length);
        setAutomationSettings(settings);
      })
      .catch(() => {
        // Non-blocking background indicator for admin notification bell
      });
    return () => {
      active = false;
    };
  }, [authReady, isAdmin]);

  const remoteIdSet = useMemo(() => new Set(remoteVideos.map((v) => v.id)), [remoteVideos]);
  const deletedIdSet = useMemo(() => new Set(deletedVideoIds), [deletedVideoIds]);

  const allVideos = useMemo<Video[]>(() => {
    const mergedMap = new Map<string, Video>();
    for (const v of CURATED_VIDEOS) {
      if (!deletedIdSet.has(v.id)) mergedMap.set(v.id, v);
    }
    for (const rv of [...remoteVideos, ...myRemoteVideos]) {
      if (deletedIdSet.has(rv.id) || rv.isDeleted) continue;
      const existing = mergedMap.get(rv.id);
      const hasStaleCuratedUrl =
        Boolean(rv.isCurated) &&
        (!rv.videoUrl ||
          rv.videoUrl.includes('gtv-videos-bucket') ||
          rv.videoUrl.includes('bunny/trailer.mp4') ||
          rv.videoUrl.includes('sintel-2048-surround_512kb.mp4'));
      mergedMap.set(rv.id, {
        ...rv,
        videoUrl: hasStaleCuratedUrl && existing ? existing.videoUrl : rv.videoUrl,
        webmUrl: rv.webmUrl ?? existing?.webmUrl,
        thumbnailUrl: localThumbMap[rv.id] ?? rv.thumbnailUrl,
        thumbnailTheme: localThumbMap[rv.id] ? 'photo' : rv.thumbnailTheme,
        localBlobUrl: localBlobMap[rv.id] ?? rv.localBlobUrl,
      });
    }
    return Array.from(mergedMap.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [remoteVideos, myRemoteVideos, localBlobMap, localThumbMap, deletedIdSet]);

  const publicVideos = useMemo<Video[]>(
    () =>
      allVideos.filter(
        (v) =>
          v.visibility === 'public' &&
          !v.isDeleted &&
          v.uploadStatus !== 'pending_upload' &&
          v.uploadStatus !== 'failed'
      ),
    [allVideos]
  );

  // Load recent channel community posts for the Home feed
  const communityChannelKey = useMemo(() => {
    const ids = new Set<string>();
    for (const s of subscriptions) ids.add(s.channelId);
    for (const v of publicVideos) {
      if (ids.size >= 8) break;
      ids.add(v.channelId);
    }
    return Array.from(ids).slice(0, 8).join(',');
  }, [subscriptions, publicVideos]);

  useEffect(() => {
    if (!communityChannelKey) return;
    let active = true;
    fetchRecentCommunityFeed(communityChannelKey.split(','))
      .then((posts) => {
        if (active) setCommunityPosts(posts);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [communityChannelKey]);

  const likedIds = useMemo(() => new Set(likes.map((i) => i.videoId)), [likes]);
  const dislikedIds = useMemo(() => new Set(dislikes.map((i) => i.videoId)), [dislikes]);
  const watchLaterIds = useMemo(() => new Set(watchLater.map((i) => i.videoId)), [watchLater]);
  const subscribedIds = useMemo(
    () => new Set(subscriptions.map((s) => s.channelId)),
    [subscriptions]
  );
  const progressByVideoId = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of history) {
      if (h.progressSeconds && h.progressSeconds > 0) m.set(h.videoId, h.progressSeconds);
    }
    return m;
  }, [history]);

  const userChannel = useMemo<ChannelSummary>(() => {
    const cid = user
      ? `ch_${user.uid.slice(0, 20).replace(/[^a-zA-Z0-9_-]/g, '')}`
      : 'ch_creator';
    const override = loadChannelOverride(cid);
    const defaultName = user?.displayName || 'Creator Studio';
    return {
      id: cid,
      name: override?.name ?? defaultName,
      handle:
        override?.handle ??
        `@${defaultName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'creator'}`,
      avatarColor: override?.avatarColor ?? '#e11d48',
      bio: override?.bio ?? 'Independent creator sharing films and essays on KinoFrame.',
      bannerStyle: override?.bannerStyle ?? 'slate',
      bannerUrl: override?.bannerUrl ?? '',
      trailerVideoId: override?.trailerVideoId ?? '',
      tipUrl: override?.tipUrl ?? '',
      subscribersCount: 0,
    };
  }, [user, channelVersion]);

  const handleSaveChannel = useCallback(
    async (data: {
      id: string;
      name: string;
      handle: string;
      avatarColor: string;
      bio: string;
      bannerStyle?: string;
      bannerUrl?: string;
      trailerVideoId?: string;
      tipUrl?: string;
    }) => {
      await saveChannelProfile(data);
      setChannelVersion((v) => v + 1);
    },
    []
  );

  // Queue, hide, mute, notifications, bulk studio actions & JSON backup handlers
  const handleAddToQueue = useCallback(
    (video: Video) => {
      setQueueIds((prev) => {
        if (prev.includes(video.id)) {
          notify('Already in your Up next queue.');
          return prev;
        }
        const next = [...prev, video.id];
        saveQueueIds(next);
        notify('Added to Up next queue.');
        return next;
      });
    },
    [notify]
  );

  const handleMoveQueueItem = useCallback((fromIdx: number, toIdx: number) => {
    setQueueIds((prev) => {
      if (toIdx < 0 || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      saveQueueIds(next);
      return next;
    });
  }, []);

  const handleRemoveQueueItem = useCallback((videoId: string) => {
    setQueueIds((prev) => {
      const next = prev.filter((id) => id !== videoId);
      saveQueueIds(next);
      return next;
    });
  }, []);

  const handleClearQueue = useCallback(() => {
    setQueueIds([]);
    saveQueueIds([]);
    notify('Queue cleared.');
  }, [notify]);

  const handleShuffleQueue = useCallback(() => {
    setQueueIds((prev) => {
      if (prev.length < 2) return prev;
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      saveQueueIds(next);
      return next;
    });
    notify('Queue shuffled.');
  }, [notify]);

  const handleFillRelatedQueue = useCallback(() => {
    setQueueIds((prev) => {
      const existing = new Set(prev);
      const anchorId = view.type === 'watch' ? view.videoId : prev[0] ?? history[0]?.videoId;
      const anchor = anchorId ? allVideos.find((v) => v.id === anchorId) : undefined;
      const pool = publicVideos
        .filter((v) => !existing.has(v.id) && v.id !== anchorId)
        .sort((a, b) => {
          const aMatch = anchor && a.category === anchor.category ? 1 : 0;
          const bMatch = anchor && b.category === anchor.category ? 1 : 0;
          if (aMatch !== bMatch) return bMatch - aMatch;
          return (b.viewsCount ?? 0) - (a.viewsCount ?? 0);
        })
        .slice(0, 5);
      if (pool.length === 0) {
        notify('No more related videos available to add.');
        return prev;
      }
      const next = [...prev, ...pool.map((v) => v.id)];
      saveQueueIds(next);
      notify(`Added ${pool.length} related video${pool.length === 1 ? '' : 's'} to queue.`);
      return next;
    });
  }, [view, history, allVideos, publicVideos, notify]);

  const handleHideVideo = useCallback(
    (video: Video) => {
      setHiddenVideoIds((prev) => {
        if (prev.includes(video.id)) return prev;
        const next = [...prev, video.id];
        saveHiddenVideoIds(next);
        return next;
      });
      notify('Video hidden from your feed.');
    },
    [notify]
  );

  const handleMuteChannel = useCallback(
    (channelId: string, channelName: string) => {
      setMutedChannelIds((prev) => {
        if (prev.includes(channelId)) return prev;
        const next = [...prev, channelId];
        saveMutedChannelIds(next);
        return next;
      });
      notify(`Muted ${channelName} in your feed.`);
    },
    [notify]
  );

  const handleRestoreHiddenAndMuted = useCallback(() => {
    setHiddenVideoIds([]);
    setMutedChannelIds([]);
    saveHiddenVideoIds([]);
    saveMutedChannelIds([]);
    notify('Restored all hidden videos and muted channels.');
  }, [notify]);

  const handleToggleSafeMode = useCallback(() => {
    if (safeMode && hasSafeModePin()) {
      setPinModalMode('unlock');
      return;
    }
    setSafeMode((prev) => {
      const next = !prev;
      saveSafeMode(next);
      notify(next ? 'Safe Mode enabled: mature tags are hidden.' : 'Safe Mode turned off.');
      return next;
    });
  }, [safeMode, notify]);

  const handleSelectProfile = useCallback(
    (profileId: string) => {
      const target = profiles.find((p) => p.id === profileId);
      if (!target) return;
      setActiveProfileId(profileId);
      saveActiveProfileId(profileId);
      if (target.kidMode) {
        setSafeMode(true);
        saveSafeMode(true);
      }
      setProfilesOpen(false);
      notify(`Switched to profile: ${target.name}${target.kidMode ? ' (Safe Mode ON)' : ''}`);
    },
    [profiles, notify]
  );

  const handleCreateProfile = useCallback(
    (input: { name: string; avatarColor: string; kidMode: boolean }) => {
      if (profiles.length >= 5) {
        notify('Maximum 5 profiles on one device.');
        return;
      }
      const nextProfile: ViewerProfile = {
        id: makeSafeId('prof'),
        name: input.name,
        avatarColor: input.avatarColor,
        kidMode: input.kidMode,
        createdAtMs: Date.now(),
      };
      const nextList = [...profiles, nextProfile];
      setProfiles(nextList);
      saveViewerProfiles(nextList);
      setActiveProfileId(nextProfile.id);
      saveActiveProfileId(nextProfile.id);
      if (nextProfile.kidMode) {
        setSafeMode(true);
        saveSafeMode(true);
      }
      setProfilesOpen(false);
      notify(`Created profile "${nextProfile.name}".`);
    },
    [profiles, notify]
  );

  const handleDeleteProfile = useCallback(
    (profileId: string) => {
      if (profileId === DEFAULT_PROFILE_ID) return;
      clearProfileLibrary(profileId);
      const nextList = profiles.filter((p) => p.id !== profileId);
      setProfiles(nextList);
      saveViewerProfiles(nextList);
      if (activeProfileId === profileId) {
        setActiveProfileId(DEFAULT_PROFILE_ID);
        saveActiveProfileId(DEFAULT_PROFILE_ID);
      }
      notify('Local profile removed.');
    },
    [profiles, activeProfileId, notify]
  );

  const handlePinHeroVideo = useCallback(
    async (video: Video | null) => {
      try {
        if (!video) {
          await clearFeaturedHero();
          setPinnedHeroVideoId('');
          notify('Unpinned Home Hero spotlight.');
          return;
        }
        await saveFeaturedHero(video.id, video.title);
        setPinnedHeroVideoId(video.id);
        notify(`Pinned "${video.title}" to Home Hero spotlight.`);
      } catch {
        notify('Could not update Home Hero spotlight. Check permissions and try again.');
      }
    },
    [notify]
  );

  const handleToggleVerifiedChannel = useCallback(
    async (channelId: string, channelName: string, verified: boolean) => {
      try {
        await setChannelVerified(channelId, channelName, verified);
        setVerifiedChannelIds((prev) => {
          const next = new Set(prev);
          if (verified) next.add(channelId);
          else next.delete(channelId);
          return next;
        });
        notify(verified ? `${channelName} is now verified.` : `Removed verification from ${channelName}.`);
      } catch {
        notify('Could not update creator verification badge. Please try again.');
      }
    },
    [notify]
  );

  const handleSelectTag = useCallback((tag: string) => {
    setSearchQuery(tag);
    setSelectedCategory('All');
    setView({ type: 'home' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleBulkUpdateVideos = useCallback(
    async (
      videoIds: string[],
      updates: { visibility?: VideoVisibility; category?: Exclude<VideoCategory, 'All'> }
    ) => {
      await bulkUpdateVideos(videoIds, updates);
      const idSet = new Set(videoIds);
      setMyRemoteVideos((prev) =>
        prev.map((v) => (idSet.has(v.id) ? { ...v, ...updates } : v))
      );
      setRemoteVideos((prev) => {
        if (updates.visibility && updates.visibility !== 'public') {
          return prev.filter((v) => !idSet.has(v.id));
        }
        return prev.map((v) => (idSet.has(v.id) ? { ...v, ...updates } : v));
      });
      notify(`Updated ${videoIds.length} ${videoIds.length === 1 ? 'video' : 'videos'}.`);
    },
    [notify]
  );

  const handleExportBackupJson = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      channel: userChannel,
      uploadedVideos: myRemoteVideos.map(({ localBlobUrl: _blob, ...rest }) => rest),
      watchHistory: history,
      likedVideos: likes,
      watchLater,
      subscriptions,
      playlists,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kinoframe-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Downloaded JSON backup of your library.');
  }, [userChannel, myRemoteVideos, history, likes, watchLater, subscriptions, playlists, notify]);

  const notifications = useMemo<AppNotification[]>(() => {
    const now = Date.now();
    const list: AppNotification[] = [];

    if (isAdmin && pendingReviewCount > 0) {
      list.push({
        id: `notif_admin_review_${pendingReviewCount}`,
        kind: 'review',
        title: `${pendingReviewCount} upload${pendingReviewCount === 1 ? '' : 's'} awaiting human approval`,
        subtitle: 'AI Automation Queue',
        channelName: 'Admin',
        createdAtMs: now,
        read: false,
      });
    }

    if (isAdmin && automationSettings) {
      const intervalDays = Math.max(1, automationSettings.integrityReminderDays || 7);
      const lastCheck = automationSettings.lastIntegrityCheckMs || 0;
      const isOverdue = !lastCheck || now - lastCheck >= intervalDays * 86_400_000;
      if (isOverdue) {
        list.push({
          id: `notif_admin_integrity_${lastCheck}`,
          kind: 'integrity',
          title: 'Scheduled media integrity check is due',
          subtitle: `Every ${intervalDays} days · Admin Storage`,
          channelName: 'Admin',
          createdAtMs: lastCheck || now,
          read: (lastCheck || now) <= notifReadAt,
        });
      }
    }

    if (user) {
      const commentAlerts = myRemoteVideos
        .filter((v) => (v.commentsCount ?? 0) > 0 && !v.isDeleted)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 4)
        .map((v) => {
          const ts = v.createdAtMs;
          const count = v.commentsCount ?? 0;
          return {
            id: `notif_cmt_${v.id}_${count}`,
            kind: 'comment' as const,
            title: `${count} comment${count === 1 ? '' : 's'} on "${v.title}"`,
            subtitle: 'Creator activity',
            videoId: v.id,
            channelId: v.channelId,
            channelName: v.channelName,
            createdAtMs: ts,
            read: ts <= notifReadAt,
          };
        });
      list.push(...commentAlerts);
    }

    const uploadAlerts = publicVideos
      .filter((v) => subscribedIds.has(v.channelId))
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 10)
      .map((v) => ({
        id: `notif_vid_${v.id}`,
        kind: 'upload' as const,
        title: `${v.channelName} uploaded "${v.title}"`,
        subtitle: v.category,
        videoId: v.id,
        channelId: v.channelId,
        channelName: v.channelName,
        avatarColor: v.channelAvatarColor,
        createdAtMs: v.createdAtMs,
        read: v.createdAtMs <= notifReadAt,
      }));
    list.push(...uploadAlerts);
    return list;
  }, [isAdmin, pendingReviewCount, automationSettings, user, myRemoteVideos, publicVideos, subscribedIds, notifReadAt]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const handleMarkAllRead = useCallback(() => {
    const now = Date.now();
    setNotifReadAt(now);
    saveNotifReadAt(now);
  }, []);

  const myUploadedVideos = useMemo(
    () => (user ? allVideos.filter((v) => v.ownerId === user.uid && !v.isCurated) : []),
    [allVideos, user]
  );

  const navigateWithMiniPlayer = useCallback(
    (next: AppView) => {
      if (view.type === 'watch' && next.type !== 'watch') {
        setMiniPlayer((prev) => ({
          videoId: view.videoId,
          currentTime: prev?.videoId === view.videoId ? prev.currentTime : 0,
        }));
      }
      setView(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [view]
  );

  const handlePlayVideo = useCallback(
    (video: Video, startAt = 0, playlistId?: string, partyId?: string) => {
      setMiniPlayer(null);
      setResumeTime(startAt);
      setView({ type: 'watch', videoId: video.id, playlistId, partyId });
      window.scrollTo({ top: 0, behavior: 'smooth' });

      const entry: SavedVideoItem = {
        videoId: video.id,
        userId: user?.uid ?? 'guest',
        title: video.title,
        channelName: video.channelName,
        thumbnailUrl: video.thumbnailUrl,
        thumbnailTheme: video.thumbnailTheme,
        duration: video.duration,
        category: video.category,
        progressSeconds: startAt,
        savedAtMs: Date.now(),
      };

      setHistory((prev) => {
        const next = [entry, ...prev.filter((p) => p.videoId !== video.id)];
        if (isLocalProfile) saveProfileBucket(activeProfileId, 'history', next);
        else if (!user) saveGuestHistory(next);
        return next;
      });

      if (user && !isLocalProfile) {
        void recordWatchHistory(video, startAt).catch(() => {});
        void incrementVideoView(video);
      }
    },
    [user, isLocalProfile, activeProfileId]
  );

  const handleSelectNotification = useCallback(
    (notif: AppNotification) => {
      const now = Date.now();
      setNotifReadAt(now);
      saveNotifReadAt(now);
      if (notif.kind === 'review' || notif.kind === 'integrity') {
        navigateWithMiniPlayer({ type: 'admin' });
        return;
      }
      if (notif.videoId) {
        const match = allVideos.find((v) => v.id === notif.videoId);
        if (match) {
          handlePlayVideo(match, 0);
          return;
        }
      }
      if (notif.channelId) {
        navigateWithMiniPlayer({ type: 'channel', channelId: notif.channelId });
      }
    },
    [allVideos, handlePlayVideo, navigateWithMiniPlayer]
  );

  const handleProgress = useCallback(
    (video: Video, seconds: number) => {
      setHistory((prev) => {
        const next = prev.map((h) =>
          h.videoId === video.id ? { ...h, progressSeconds: seconds, savedAtMs: Date.now() } : h
        );
        if (isLocalProfile) saveProfileBucket(activeProfileId, 'history', next);
        else if (!user) saveGuestHistory(next);
        return next;
      });
      if (user && !isLocalProfile) void recordWatchHistory(video, seconds).catch(() => {});
    },
    [user, isLocalProfile, activeProfileId]
  );

  const handleMinimizePlayer = useCallback((video: Video, currentTime: number) => {
    setMiniPlayer({ videoId: video.id, currentTime });
    setView({ type: 'home' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAudioPrefsChange = useCallback(
    (patch: Partial<UserAudioPreferences>) => {
      setSyncedAudioPrefs((prev) => {
        const next: UserAudioPreferences = { ...prev, ...patch };
        saveAudioPreference({
          volume: next.volume,
          muted: next.muted,
          boostPct: next.boostPct,
          eqPreset: next.eqPreset,
          skipSeconds: next.skipSeconds ?? 10,
        });
        saveAmbientPreference(next.ambientMode);
        saveAutoplayPreference(next.autoplay);
        if (user) {
          void saveUserAudioPreferences(user.uid, next).catch(() => {});
        }
        return next;
      });
    },
    [user]
  );

  const handleFeedDensityChange = useCallback((next: FeedDensity) => {
    setFeedDensity(next);
    saveFeedDensity(next);
  }, []);

  const handleSaveFeedFolder = useCallback(
    async (name: string, channelIds: string[], existingId?: string) => {
      if (!user) {
        setFeedFolders((prev) => {
          const now = Date.now();
          const next = existingId
            ? prev.map((f) =>
                f.id === existingId ? { ...f, name, channelIds, updatedAtMs: now } : f
              )
            : [
                {
                  id: makeSafeId('fld'),
                  userId: 'guest',
                  name,
                  channelIds,
                  createdAtMs: now,
                  updatedAtMs: now,
                },
                ...prev,
              ];
          saveGuestFeedFolders(next);
          return next;
        });
        notify(existingId ? 'Feed folder updated.' : `Created folder "${name}".`);
        return;
      }
      if (existingId) {
        await updateFeedFolderDoc(existingId, { name, channelIds });
        setFeedFolders((prev) =>
          prev.map((f) =>
            f.id === existingId ? { ...f, name, channelIds, updatedAtMs: Date.now() } : f
          )
        );
        notify('Feed folder updated.');
      } else {
        const created = await createFeedFolderDoc(name, channelIds);
        setFeedFolders((prev) => [created, ...prev]);
        notify(`Created folder "${name}".`);
      }
    },
    [user, notify]
  );

  const handleDeleteFeedFolder = useCallback(
    async (folderId: string) => {
      setFeedFolders((prev) => {
        const next = prev.filter((f) => f.id !== folderId);
        if (!user) saveGuestFeedFolders(next);
        return next;
      });
      if (selectedFolderId === folderId) setSelectedFolderId('all');
      if (user) await deleteFeedFolderDoc(folderId);
      notify('Feed folder deleted.');
    },
    [user, selectedFolderId, notify]
  );

  const handleToggleAutoplay = useCallback(() => {
    setAutoplay((prev) => {
      const next = !prev;
      handleAudioPrefsChange({ autoplay: next });
      return next;
    });
  }, [handleAudioPrefsChange]);

  const handleToggleLike = useCallback(
    async (video: Video) => {
      const currentlyLiked = likedIds.has(video.id);
      const currentlyDisliked = dislikedIds.has(video.id);
      const hasDoc = remoteIdSet.has(video.id);

      setLikes((prev) => {
        const next = currentlyLiked
          ? prev.filter((item) => item.videoId !== video.id)
          : [
              {
                videoId: video.id,
                userId: user?.uid ?? 'guest',
                title: video.title,
                channelName: video.channelName,
                thumbnailUrl: video.thumbnailUrl,
                thumbnailTheme: video.thumbnailTheme,
                duration: video.duration,
                category: video.category,
                savedAtMs: Date.now(),
              },
              ...prev,
            ];
        if (isLocalProfile) saveProfileBucket(activeProfileId, 'likes', next);
        else if (!user) saveGuestLikes(next);
        return next;
      });

      if (!currentlyLiked && currentlyDisliked) {
        setDislikes((prev) => {
          const next = prev.filter((item) => item.videoId !== video.id);
          if (isLocalProfile) saveProfileBucket(activeProfileId, 'dislikes', next);
          else if (!user) saveGuestDislikes(next);
          return next;
        });
      }

      if (user && !isLocalProfile && hasDoc) {
        setRemoteVideos((prev) =>
          prev.map((rv) =>
            rv.id === video.id
              ? {
                  ...rv,
                  likesCount: Math.max(0, rv.likesCount + (currentlyLiked ? -1 : 1)),
                  dislikesCount:
                    !currentlyLiked && currentlyDisliked
                      ? Math.max(0, (rv.dislikesCount ?? 0) - 1)
                      : rv.dislikesCount,
                }
              : rv
          )
        );
      }

      if (!user || isLocalProfile) {
        notify(
          currentlyLiked
            ? 'Removed from Liked videos.'
            : isLocalProfile
            ? `Saved to ${activeProfile?.name ?? 'profile'} likes.`
            : 'Saved to Liked videos on this device.'
        );
        return;
      }

      try {
        await toggleLikeVideo(video, currentlyLiked, hasDoc, currentlyDisliked);
        notify(currentlyLiked ? 'Removed from Liked videos.' : 'Added to Liked videos.');
      } catch {
        notify('Could not update like right now.');
      }
    },
    [user, isLocalProfile, activeProfileId, activeProfile?.name, likedIds, dislikedIds, remoteIdSet, notify]
  );

  const handleToggleDislike = useCallback(
    async (video: Video) => {
      const currentlyDisliked = dislikedIds.has(video.id);
      const currentlyLiked = likedIds.has(video.id);
      const hasDoc = remoteIdSet.has(video.id);

      setDislikes((prev) => {
        const next = currentlyDisliked
          ? prev.filter((item) => item.videoId !== video.id)
          : [
              {
                videoId: video.id,
                userId: user?.uid ?? 'guest',
                title: video.title,
                channelName: video.channelName,
                thumbnailUrl: video.thumbnailUrl,
                thumbnailTheme: video.thumbnailTheme,
                duration: video.duration,
                category: video.category,
                savedAtMs: Date.now(),
              },
              ...prev,
            ];
        if (isLocalProfile) saveProfileBucket(activeProfileId, 'dislikes', next);
        else if (!user) saveGuestDislikes(next);
        return next;
      });

      if (!currentlyDisliked && currentlyLiked) {
        setLikes((prev) => {
          const next = prev.filter((item) => item.videoId !== video.id);
          if (isLocalProfile) saveProfileBucket(activeProfileId, 'likes', next);
          else if (!user) saveGuestLikes(next);
          return next;
        });
      }

      if (user && !isLocalProfile && hasDoc) {
        setRemoteVideos((prev) =>
          prev.map((rv) =>
            rv.id === video.id
              ? {
                  ...rv,
                  dislikesCount: Math.max(
                    0,
                    (rv.dislikesCount ?? 0) + (currentlyDisliked ? -1 : 1)
                  ),
                  likesCount:
                    !currentlyDisliked && currentlyLiked
                      ? Math.max(0, rv.likesCount - 1)
                      : rv.likesCount,
                }
              : rv
          )
        );
      }

      if (!user || isLocalProfile) {
        notify(currentlyDisliked ? 'Dislike removed.' : 'Disliked on this device.');
        return;
      }

      try {
        await toggleDislikeVideo(video, currentlyDisliked, hasDoc, currentlyLiked);
        notify(currentlyDisliked ? 'Dislike removed.' : 'You disliked this video.');
      } catch {
        notify('Could not update dislike right now.');
      }
    },
    [user, isLocalProfile, activeProfileId, dislikedIds, likedIds, remoteIdSet, notify]
  );

  const handleToggleWatchLater = useCallback(
    async (video: Video) => {
      const saved = watchLaterIds.has(video.id);
      setWatchLater((prev) => {
        const next = saved
          ? prev.filter((i) => i.videoId !== video.id)
          : [
              {
                videoId: video.id,
                userId: user?.uid ?? 'guest',
                title: video.title,
                channelName: video.channelName,
                thumbnailUrl: video.thumbnailUrl,
                thumbnailTheme: video.thumbnailTheme,
                duration: video.duration,
                category: video.category,
                savedAtMs: Date.now(),
              },
              ...prev,
            ];
        if (isLocalProfile) saveProfileBucket(activeProfileId, 'watchLater', next);
        else if (!user) saveGuestWatchLater(next);
        return next;
      });

      if (!user || isLocalProfile) {
        notify(saved ? 'Removed from Watch later.' : 'Saved to Watch later on this device.');
        return;
      }

      try {
        await toggleWatchLater(video, saved);
        notify(saved ? 'Removed from Watch later.' : 'Saved to Watch later.');
      } catch {
        notify('Could not update Watch later.');
      }
    },
    [user, isLocalProfile, activeProfileId, watchLaterIds, notify]
  );

  const handleToggleSubscribe = useCallback(
    async (channel: { id: string; name: string; handle: string; avatarColor: string }) => {
      const subbed = subscribedIds.has(channel.id);
      setSubscriptions((prev) => {
        const next = subbed
          ? prev.filter((s) => s.channelId !== channel.id)
          : [
              {
                channelId: channel.id,
                userId: user?.uid ?? 'guest',
                channelName: channel.name,
                channelHandle: channel.handle,
                channelAvatarColor: channel.avatarColor,
                subscribedAtMs: Date.now(),
              },
              ...prev,
            ];
        if (isLocalProfile) saveProfileBucket(activeProfileId, 'subscriptions', next);
        else if (!user) saveGuestSubscriptions(next);
        return next;
      });

      if (!user || isLocalProfile) {
        notify(subbed ? `Unsubscribed from ${channel.name}.` : `Subscribed to ${channel.name}.`);
        return;
      }

      try {
        await toggleSubscription(channel, subbed);
        notify(subbed ? `Unsubscribed from ${channel.name}.` : `Subscribed to ${channel.name}.`);
      } catch {
        notify('Could not update subscription.');
      }
    },
    [user, isLocalProfile, activeProfileId, subscribedIds, notify]
  );

  // Playlists CRUD
  const handleCreatePlaylist = async (
    name: string,
    description = '',
    initialVideoId?: string
  ) => {
    const initialIds = initialVideoId ? [initialVideoId] : [];
    if (!user || isLocalProfile) {
      const created: Playlist = {
        id: makeSafeId('pl'),
        userId: user?.uid ?? 'guest',
        name,
        description,
        videoIds: initialIds,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
      setPlaylists((prev) => {
        const next = [created, ...prev];
        if (isLocalProfile) saveProfileBucket(activeProfileId, 'playlists', next);
        else saveGuestPlaylists(next);
        return next;
      });
      notify(`Created playlist "${name}".`);
      return;
    }
    const created = await createPlaylistDoc(name, description, initialIds);
    setPlaylists((prev) => [created, ...prev]);
    notify(`Created playlist "${name}".`);
  };

  const handleUpdatePlaylist = async (
    playlistId: string,
    updates: { name: string; description: string; videoIds: string[] }
  ) => {
    setPlaylists((prev) => {
      const next = prev.map((p) =>
        p.id === playlistId ? { ...p, ...updates, updatedAtMs: Date.now() } : p
      );
      if (isLocalProfile) saveProfileBucket(activeProfileId, 'playlists', next);
      else if (!user) saveGuestPlaylists(next);
      return next;
    });
    if (user && !isLocalProfile) await updatePlaylistDoc(playlistId, updates);
    notify('Playlist updated.');
  };

  const handleDeletePlaylist = async (playlistId: string) => {
    setPlaylists((prev) => {
      const next = prev.filter((p) => p.id !== playlistId);
      if (isLocalProfile) saveProfileBucket(activeProfileId, 'playlists', next);
      else if (!user) saveGuestPlaylists(next);
      return next;
    });
    if (user && !isLocalProfile) await deletePlaylistDoc(playlistId);
    notify('Playlist deleted.');
  };

  const handleToggleVideoInPlaylist = (playlistId: string, videoId: string) => {
    const target = playlists.find((p) => p.id === playlistId);
    if (!target) return;
    const exists = target.videoIds.includes(videoId);
    const nextIds = exists
      ? target.videoIds.filter((id) => id !== videoId)
      : [...target.videoIds, videoId];
    void handleUpdatePlaylist(playlistId, {
      name: target.name,
      description: target.description,
      videoIds: nextIds,
    });
  };

  const handleToggleCollaboration = async (playlist: Playlist) => {
    if (!user) {
      await signIn();
      return;
    }
    const nextCollab = !playlist.isCollaborative;
    try {
      const synced = await publishOrSyncSharedPlaylist(playlist, nextCollab);
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlist.id
            ? { ...p, isCollaborative: synced.isCollaborative, inviteCode: synced.inviteCode }
            : p
        )
      );
      setSharedPlaylist(synced);
      notify(
        nextCollab
          ? 'Collaboration enabled! Share the invite link to co-edit.'
          : 'Collaboration paused for this playlist.'
      );
    } catch {
      notify('Could not update collaboration settings.');
    }
  };

  const handleUpdateSharedPlaylistVideos = async (
    playlistId: string,
    inviteCode: string,
    videoIds: string[]
  ) => {
    if (!user) {
      await signIn();
      return;
    }
    try {
      await updateSharedPlaylistVideos(playlistId, inviteCode, videoIds);
      setSharedPlaylist((prev) =>
        prev && prev.id === playlistId ? { ...prev, videoIds, updatedAtMs: Date.now() } : prev
      );
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, videoIds, updatedAtMs: Date.now() } : p
        )
      );
      notify('Shared playlist updated.');
    } catch {
      notify('Could not update shared playlist. Verify your invite link.');
    }
  };

  const handlePublish = async (
    input: Parameters<typeof publishVideo>[0] & { localThumbDataUrl?: string }
  ) => {
    const created = await publishVideo(input);
    if (input.localBlobUrl) {
      setLocalBlobMap((prev) => ({ ...prev, [created.id]: input.localBlobUrl! }));
    }
    if (input.localThumbDataUrl) {
      setLocalThumbMap((prev) => ({ ...prev, [created.id]: input.localThumbDataUrl! }));
    }
    if (created.visibility === 'public') {
      setRemoteVideos((prev) => [created, ...prev]);
    }
    setMyRemoteVideos((prev) => [created, ...prev]);
    notify(
      created.visibility === 'draft'
        ? 'Draft saved to Creator Studio.'
        : created.visibility === 'unlisted'
        ? 'Unlisted video published (accessible via link).'
        : created.visibility === 'scheduled'
        ? 'Video scheduled in Creator Studio.'
        : 'Video published to your channel.'
    );
    setMiniPlayer(null);
    setResumeTime(0);
    setView({ type: 'watch', videoId: created.id });
  };

  const handleCreateClip = async (input: {
    title: string;
    description: string;
    category: Exclude<VideoCategory, 'All'>;
    thumbnailUrl: string;
    thumbnailTheme: Video['thumbnailTheme'];
    videoUrl: string;
    embedType: Video['embedType'];
    duration: string;
    durationSeconds: number;
    visibility: 'public' | 'unlisted';
    clipStartSeconds: number;
    clipEndSeconds: number;
    sourceVideoId: string;
    isShort: boolean;
    tags?: string[];
  }) => {
    const created = await publishVideo(input);
    if (created.visibility === 'public') {
      setRemoteVideos((prev) => [created, ...prev]);
    }
    setMyRemoteVideos((prev) => [created, ...prev]);
    notify('Short clip published to your channel!');
  };

  const handleSaveVideoEdit = async (
    videoId: string,
    updates: Parameters<typeof updatePublishedVideo>[1]
  ) => {
    const target = allVideos.find((v) => v.id === videoId);
    if (!remoteIdSet.has(videoId) && target) {
      await ensureVideoDocExists(target);
    }
    await updatePublishedVideo(videoId, updates);
    setRemoteVideos((prev) => {
      const exists = prev.some((rv) => rv.id === videoId);
      if (updates.visibility === 'public') {
        if (exists) {
          return prev.map((rv) => (rv.id === videoId ? { ...rv, ...updates } : rv));
        }
        return target ? [{ ...target, ...updates }, ...prev] : prev;
      }
      return prev.filter((rv) => rv.id !== videoId);
    });
    setMyRemoteVideos((prev) =>
      prev.map((rv) => (rv.id === videoId ? { ...rv, ...updates } : rv))
    );
    notify('Video updated.');
  };

  const handleRequestDeleteVideo = useCallback((video: Video) => {
    setDeleteTargetVideo(video);
  }, []);

  const handleConfirmDeleteVideo = async (video: Video) => {
    await deletePublishedVideo(video.id, {
      title: video.title,
      isCurated: video.isCurated,
      isAdmin,
      storageKey: video.storageKey,
      reason: isAdmin ? 'Moved to Trash by admin' : 'Moved to Trash by creator',
    });
    setDeletedVideoIds((prev) => (prev.includes(video.id) ? prev : [...prev, video.id]));
    setRemoteVideos((prev) => prev.filter((v) => v.id !== video.id));
    setMyRemoteVideos((prev) => prev.filter((v) => v.id !== video.id));
    if (localBlobMap[video.id]) {
      if (localBlobMap[video.id].startsWith('blob:')) {
        URL.revokeObjectURL(localBlobMap[video.id]);
      }
      setLocalBlobMap((prev) => {
        const next = { ...prev };
        delete next[video.id];
        return next;
      });
    }
    if (localThumbMap[video.id]) {
      setLocalThumbMap((prev) => {
        const next = { ...prev };
        delete next[video.id];
        return next;
      });
    }
    if (pinnedHeroVideoId === video.id) {
      setPinnedHeroVideoId('');
      if (isAdmin) void clearFeaturedHero().catch(() => {});
    }
    setLikes((prev) => {
      const next = prev.filter((i) => i.videoId !== video.id);
      if (isLocalProfile) saveProfileBucket(activeProfileId, 'likes', next);
      else if (!user) saveGuestLikes(next);
      return next;
    });
    setDislikes((prev) => {
      const next = prev.filter((i) => i.videoId !== video.id);
      if (isLocalProfile) saveProfileBucket(activeProfileId, 'dislikes', next);
      else if (!user) saveGuestDislikes(next);
      return next;
    });
    setWatchLater((prev) => {
      const next = prev.filter((i) => i.videoId !== video.id);
      if (isLocalProfile) saveProfileBucket(activeProfileId, 'watchLater', next);
      else if (!user) saveGuestWatchLater(next);
      return next;
    });
    setHistory((prev) => {
      const next = prev.filter((i) => i.videoId !== video.id);
      if (isLocalProfile) saveProfileBucket(activeProfileId, 'history', next);
      else if (!user) saveGuestHistory(next);
      return next;
    });
    setQueueIds((prev) => {
      const next = prev.filter((id) => id !== video.id);
      saveQueueIds(next);
      return next;
    });
    setPlaylists((prev) => {
      const next = prev.map((pl) => {
        if (!pl.videoIds.includes(video.id)) return pl;
        const nextIds = pl.videoIds.filter((id) => id !== video.id);
        if (user && !isLocalProfile) {
          void updatePlaylistDoc(pl.id, {
            name: pl.name,
            description: pl.description,
            videoIds: nextIds,
          }).catch(() => {});
        }
        return { ...pl, videoIds: nextIds, updatedAtMs: Date.now() };
      });
      if (isLocalProfile) saveProfileBucket(activeProfileId, 'playlists', next);
      else if (!user) saveGuestPlaylists(next);
      return next;
    });
    if (miniPlayer?.videoId === video.id) setMiniPlayer(null);
    setDeleteTargetVideo(null);
    notify('Video permanently deleted.');
    if (view.type === 'watch' && view.videoId === video.id) {
      setView({ type: 'home' });
    }
  };

  const handleShare = (video: Video, atSeconds?: number) => {
    const base = `${window.location.origin}/?v=${encodeURIComponent(video.id)}`;
    const url = atSeconds && atSeconds > 0 ? `${base}&t=${Math.floor(atSeconds)}` : base;
    if (navigator.clipboard) void navigator.clipboard.writeText(url).catch(() => {});
    notify(
      atSeconds && atSeconds > 0
        ? `Link copied starting at ${Math.floor(atSeconds / 60)}:${String(Math.floor(atSeconds % 60)).padStart(2, '0')}.`
        : 'Video link copied to clipboard.'
    );
  };

  const handleRemoveHistory = async (videoId: string) => {
    setHistory((prev) => {
      const next = prev.filter((h) => h.videoId !== videoId);
      if (isLocalProfile) saveProfileBucket(activeProfileId, 'history', next);
      else if (!user) saveGuestHistory(next);
      return next;
    });
    if (user && !isLocalProfile) {
      try {
        await removeHistoryItem(videoId);
      } catch {
        // Ignore silent failure
      }
    }
  };

  const hiddenVideoSet = useMemo(() => new Set(hiddenVideoIds), [hiddenVideoIds]);
  const mutedChannelSet = useMemo(() => new Set(mutedChannelIds), [mutedChannelIds]);
  const hiddenOrMutedCount = hiddenVideoIds.length + mutedChannelIds.length;

  const availableChannels = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; handle: string; avatarColor: string }
    >();
    for (const s of subscriptions) {
      map.set(s.channelId, {
        id: s.channelId,
        name: s.channelName,
        handle: s.channelHandle,
        avatarColor: s.channelAvatarColor,
      });
    }
    for (const v of publicVideos) {
      if (!map.has(v.channelId)) {
        map.set(v.channelId, {
          id: v.channelId,
          name: v.channelName,
          handle: v.channelHandle,
          avatarColor: v.channelAvatarColor,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [subscriptions, publicVideos]);

  const activeFolder = useMemo(
    () =>
      selectedFolderId !== 'all'
        ? feedFolders.find((f) => f.id === selectedFolderId) ?? null
        : null,
    [feedFolders, selectedFolderId]
  );

  const filteredFeedVideos = useMemo(() => {
    const q = searchQuery.trim();
    let list = view.type === 'uploads' ? [...myUploadedVideos] : [...publicVideos];

    if (view.type === 'home' || view.type === 'trending') {
      list = list.filter(
        (v) =>
          !hiddenVideoSet.has(v.id) &&
          !mutedChannelSet.has(v.channelId) &&
          (!safeMode || !isMatureTagged(v))
      );
    } else if (safeMode && view.type !== 'uploads') {
      list = list.filter((v) => !isMatureTagged(v));
    }

    if (view.type === 'subscriptions') list = list.filter((v) => subscribedIds.has(v.channelId));
    else if (view.type === 'liked') list = list.filter((v) => likedIds.has(v.id));
    else if (view.type === 'watchLater') list = list.filter((v) => watchLaterIds.has(v.id));

    if (activeFolder && (view.type === 'home' || view.type === 'subscriptions')) {
      const folderSet = new Set(activeFolder.channelIds);
      list = list.filter((v) => folderSet.has(v.channelId));
    }

    if (
      selectedCategory !== 'All' &&
      selectedCategory !== 'Trending' &&
      (view.type === 'home' || view.type === 'trending' || q.length > 0)
    ) {
      if (selectedCategory === 'Shorts') {
        list = list.filter(
          (v) => v.isShort || v.category === 'Shorts' || v.durationSeconds <= 90
        );
      } else {
        list = list.filter((v) => v.category === selectedCategory);
      }
    }

    // Apply unified quick filter chip across feeds and search
    if (searchFilterChip === 'short') list = list.filter((v) => v.durationSeconds < 240);
    else if (searchFilterChip === 'medium')
      list = list.filter((v) => v.durationSeconds >= 240 && v.durationSeconds <= 720);
    else if (searchFilterChip === 'long') list = list.filter((v) => v.durationSeconds > 720);
    else if (searchFilterChip === 'mp4') list = list.filter((v) => v.embedType === 'mp4');
    else if (searchFilterChip === 'chapters')
      list = list.filter((v) => /\b\d{1,2}:\d{2}\b/.test(v.description));

    if (q) {
      list = fuzzyFilterVideos(list, q);
      if (durationFilter === 'short') list = list.filter((v) => v.durationSeconds < 240);
      else if (durationFilter === 'medium')
        list = list.filter((v) => v.durationSeconds >= 240 && v.durationSeconds <= 720);
      else if (durationFilter === 'long') list = list.filter((v) => v.durationSeconds > 720);
      if (feedSort === 'popular' || selectedCategory === 'Trending') {
        list.sort((a, b) => b.viewsCount - a.viewsCount);
      } else if (feedSort === 'shortest') {
        list.sort((a, b) => a.durationSeconds - b.durationSeconds);
      } else if (feedSort === 'longest') {
        list.sort((a, b) => b.durationSeconds - a.durationSeconds);
      }
      return list;
    }

    if ((view.type === 'trending' || selectedCategory === 'Trending') && feedSort === 'newest') {
      list.sort((a, b) => b.viewsCount - a.viewsCount);
    } else if (feedSort === 'popular') {
      list.sort((a, b) => b.viewsCount - a.viewsCount);
    } else if (feedSort === 'shortest') {
      list.sort((a, b) => a.durationSeconds - b.durationSeconds);
    } else if (feedSort === 'longest') {
      list.sort((a, b) => b.durationSeconds - a.durationSeconds);
    } else {
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
    }

    return list;
  }, [
    publicVideos,
    view.type,
    selectedCategory,
    durationFilter,
    searchFilterChip,
    feedSort,
    searchQuery,
    subscribedIds,
    likedIds,
    watchLaterIds,
    myUploadedVideos,
    hiddenVideoSet,
    mutedChannelSet,
    activeFolder,
    safeMode,
  ]);

  const paginatedFeedVideos = useMemo(
    () => filteredFeedVideos.slice(0, visibleFeedCount),
    [filteredFeedVideos, visibleFeedCount]
  );

  const recentlyAddedShelf = useMemo(
    () =>
      publicVideos
        .filter(
          (v) =>
            !hiddenVideoSet.has(v.id) &&
            !mutedChannelSet.has(v.channelId) &&
            (!safeMode || !isMatureTagged(v))
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 8),
    [publicVideos, hiddenVideoSet, mutedChannelSet, safeMode]
  );

  const quickWatchesShelf = useMemo(
    () =>
      publicVideos
        .filter(
          (v) =>
            v.durationSeconds <= 300 &&
            !hiddenVideoSet.has(v.id) &&
            !mutedChannelSet.has(v.channelId) &&
            (!safeMode || !isMatureTagged(v))
        )
        .sort((a, b) => b.viewsCount - a.viewsCount)
        .slice(0, 8),
    [publicVideos, hiddenVideoSet, mutedChannelSet, safeMode]
  );

  const deepDivesShelf = useMemo(
    () =>
      publicVideos
        .filter(
          (v) =>
            v.durationSeconds > 300 &&
            !hiddenVideoSet.has(v.id) &&
            !mutedChannelSet.has(v.channelId) &&
            (!safeMode || !isMatureTagged(v))
        )
        .sort((a, b) => b.durationSeconds - a.durationSeconds || b.viewsCount - a.viewsCount)
        .slice(0, 8),
    [publicVideos, hiddenVideoSet, mutedChannelSet, safeMode]
  );

  const continueWatchingVideos = useMemo(() => {
    return history
      .filter((h) => (h.progressSeconds ?? 0) > 5)
      .map((h) => {
        const video = allVideos.find((v) => v.id === h.videoId);
        if (!video) return null;
        if (video.durationSeconds > 0 && (h.progressSeconds ?? 0) >= video.durationSeconds * 0.96) {
          return null;
        }
        return { video, progress: h.progressSeconds ?? 0 };
      })
      .filter((item): item is { video: Video; progress: number } => Boolean(item))
      .slice(0, 6);
  }, [history, allVideos]);

  const activeWatchVideo =
    view.type === 'watch'
      ? allVideos.find((v) => v.id === view.videoId) ?? allVideos[0]
      : null;

  const activeWatchPlaylist =
    view.type === 'watch' && view.playlistId
      ? playlists.find((p) => p.id === view.playlistId) ?? null
      : null;

  const upNextVideos = useMemo(() => {
    if (!activeWatchVideo) return [];
    if (activeWatchPlaylist) {
      return activeWatchPlaylist.videoIds
        .filter((id) => id !== activeWatchVideo.id)
        .map((id) => allVideos.find((v) => v.id === id))
        .filter((v): v is Video => Boolean(v));
    }

    const queuedVideos = queueIds
      .filter((id) => id !== activeWatchVideo.id)
      .map((id) => allVideos.find((v) => v.id === id))
      .filter((v): v is Video => Boolean(v));
    const queuedSet = new Set(queuedVideos.map((v) => v.id));

    const activeTags = new Set((activeWatchVideo.tags ?? []).map((t) => t.toLowerCase()));
    const rankedRest = allVideos
      .filter(
        (v) =>
          v.id !== activeWatchVideo.id &&
          !queuedSet.has(v.id) &&
          !hiddenVideoSet.has(v.id) &&
          !mutedChannelSet.has(v.channelId)
      )
      .map((v) => {
        let score = 0;
        for (const t of v.tags ?? []) {
          if (activeTags.has(t.toLowerCase())) score += 3;
        }
        if (v.category === activeWatchVideo.category) score += 2;
        if (v.channelId === activeWatchVideo.channelId) score += 1;
        return { v, score };
      })
      .sort((a, b) =>
        b.score !== a.score ? b.score - a.score : b.v.viewsCount - a.v.viewsCount
      )
      .map((x) => x.v);

    return [...queuedVideos, ...rankedRest];
  }, [allVideos, activeWatchVideo, activeWatchPlaylist, queueIds, hiddenVideoSet, mutedChannelSet]);

  const miniPlayerVideo = miniPlayer
    ? allVideos.find((v) => v.id === miniPlayer.videoId) ?? null
    : null;

  const miniNextVideo = useMemo(() => {
    if (!miniPlayerVideo || allVideos.length <= 1) return null;
    const idx = allVideos.findIndex((v) => v.id === miniPlayerVideo.id);
    return allVideos[(idx + 1) % allVideos.length];
  }, [allVideos, miniPlayerVideo]);

  const viewHeading: Record<string, { title: string; subtitle: string }> = {
    home: { title: t('recommendedTitle'), subtitle: t('recommendedSub') },
    trending: { title: t('trendingTitle'), subtitle: t('trendingSub') },
    subscriptions: {
      title: t('subscriptionsTitle'),
      subtitle: t('subscriptionsSub'),
    },
    history: { title: t('historyTitle'), subtitle: t('historySub') },
    liked: { title: t('likedTitle'), subtitle: t('likedSub') },
    watchLater: { title: t('watchLaterTitle'), subtitle: t('watchLaterSub') },
    uploads: { title: t('uploadsTitle'), subtitle: t('uploadsSub') },
    stats: { title: t('statsTitle'), subtitle: t('statsSub') },
  };

  const requiresSignIn = !user && view.type === 'uploads';
  const showHero =
    view.type === 'home' &&
    selectedCategory === 'All' &&
    !searchQuery.trim() &&
    allVideos.length > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f8f9] dark:bg-[#0b0b0e] text-[#111113] dark:text-[#f4f4f6]">
      <Header
        searchQuery={searchQuery}
        allVideos={allVideos}
        onSearchChange={(val) => {
          setSearchQuery(val);
          if (view.type === 'watch' || view.type === 'channel' || view.type === 'shorts') {
            navigateWithMiniPlayer({ type: 'home' });
          }
        }}
        onSearchSubmit={() => {
          if (view.type === 'watch' || view.type === 'channel' || view.type === 'shorts') {
            navigateWithMiniPlayer({ type: 'home' });
          }
        }}
        onSelectSuggestion={(video) => handlePlayVideo(video, 0)}
        onToggleSidebar={() => {
          if (window.innerWidth < 1024) setMobileMenuOpen((v) => !v);
          else setSidebarOpen((v) => !v);
        }}
        onNavigateHome={() => {
          navigateWithMiniPlayer({ type: 'home' });
          setSelectedCategory('All');
          setSearchQuery('');
        }}
        onOpenUpload={() => setUploadOpen(true)}
        onOpenStudio={() => navigateWithMiniPlayer({ type: 'studio' })}
        onOpenAdmin={() => navigateWithMiniPlayer({ type: 'admin' })}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        safeMode={safeMode}
        hasSafePin={hasSafePin}
        onToggleSafeMode={handleToggleSafeMode}
        onManageSafePin={() => setPinModalMode('manage')}
        activeProfile={activeProfile}
        onOpenProfiles={() => setProfilesOpen(true)}
        queueCount={queueIds.length}
        onOpenQueue={() => setQueueOpen(true)}
        notifications={notifications}
        unreadCount={unreadNotifCount}
        onMarkAllRead={handleMarkAllRead}
        onSelectNotification={handleSelectNotification}
      />

      <AnnouncementBanner announcement={announcement} />

      <div className="flex flex-1 min-w-0">
        <Sidebar
          activeView={view}
          isOpen={sidebarOpen}
          isMobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNavigate={navigateWithMiniPlayer}
          subscriptions={subscriptions}
          isAdmin={isAdmin}
        />

        <main className="flex-1 min-w-0 pb-20 lg:pb-0">
          {view.type === 'shorts' ? (
            <ShortsView
              videos={allVideos}
              likedIds={likedIds}
              watchLaterIds={watchLaterIds}
              onToggleLike={handleToggleLike}
              onToggleWatchLater={handleToggleWatchLater}
              onOpenWatch={(v) => handlePlayVideo(v, 0)}
              onOpenChannel={(channelId) =>
                navigateWithMiniPlayer({ type: 'channel', channelId })
              }
            />
          ) : view.type === 'admin' ? (
            <AdminPanelView
              allVideos={allVideos}
              verifiedChannelIds={verifiedChannelIds}
              announcement={announcement}
              pinnedHeroVideoId={pinnedHeroVideoId}
              onPlayVideo={(v) => handlePlayVideo(v, 0)}
              onOpenChannel={(channelId) =>
                navigateWithMiniPlayer({ type: 'channel', channelId })
              }
              onOpenUpload={() => setUploadOpen(true)}
              onEditVideo={(v) => setEditingVideo(v)}
              onDeleteVideo={handleRequestDeleteVideo}
              onRestoredVideo={(videoId) => {
                setDeletedVideoIds((prev) => prev.filter((id) => id !== videoId));
              }}
              onPinHeroVideo={handlePinHeroVideo}
              onToggleVerifiedChannel={handleToggleVerifiedChannel}
              onAnnouncementChange={setAnnouncement}
              onAdminUpdatedVideo={(videoId, updates) => {
                setRemoteVideos((prev) => {
                  if (updates.visibility && updates.visibility !== 'public') {
                    return prev.filter((v) => v.id !== videoId);
                  }
                  return prev.map((v) => (v.id === videoId ? { ...v, ...updates } : v));
                });
                setMyRemoteVideos((prev) =>
                  prev.map((v) => (v.id === videoId ? { ...v, ...updates } : v))
                );
              }}
              onNotify={notify}
            />
          ) : view.type === 'stats' ? (
            <ViewingStatsView
              history={history}
              likes={likes}
              watchLater={watchLater}
              subscriptions={subscriptions}
              allVideos={allVideos}
              onOpenChannel={(channelId) =>
                navigateWithMiniPlayer({ type: 'channel', channelId })
              }
              onPlayVideo={(v) => handlePlayVideo(v, progressByVideoId.get(v.id) ?? 0)}
            />
          ) : view.type === 'studio' ? (
            <CreatorStudioView
              myVideos={myUploadedVideos}
              channel={userChannel}
              history={history}
              allVideos={allVideos}
              onOpenUpload={() => setUploadOpen(true)}
              onEditVideo={(v) => setEditingVideo(v)}
              onDeleteVideo={handleRequestDeleteVideo}
              onPlayVideo={(v) => handlePlayVideo(v, 0)}
              onBulkUpdateVideos={handleBulkUpdateVideos}
              onExportBackupJson={handleExportBackupJson}
              onSaveChannel={handleSaveChannel}
              onNotify={notify}
            />
          ) : view.type === 'playlists' ? (
            <PlaylistsView
              playlists={playlists}
              allVideos={allVideos}
              selectedPlaylistId={view.playlistId}
              inviteCode={view.invite}
              sharedPlaylist={sharedPlaylist}
              onSelectPlaylist={(playlistId, invite) =>
                setView({ type: 'playlists', playlistId, invite })
              }
              onPlayVideo={(v, playlistId) => handlePlayVideo(v, 0, playlistId)}
              onOpenChannel={(channelId) =>
                navigateWithMiniPlayer({ type: 'channel', channelId })
              }
              onCreatePlaylist={handleCreatePlaylist}
              onUpdatePlaylist={handleUpdatePlaylist}
              onToggleCollaboration={handleToggleCollaboration}
              onUpdateSharedPlaylistVideos={handleUpdateSharedPlaylistVideos}
              onDeletePlaylist={handleDeletePlaylist}
              canDeleteVideo={canDeleteVideo}
              onDeleteVideo={handleRequestDeleteVideo}
            />
          ) : view.type === 'watch' && activeWatchVideo ? (
            <WatchView
              video={activeWatchVideo}
              upNext={upNextVideos}
              allVideos={allVideos}
              activePlaylist={activeWatchPlaylist}
              initialPartyId={view.partyId}
              progressByVideoId={progressByVideoId}
              initialTime={resumeTime}
              autoplay={autoplay}
              onToggleAutoplay={handleToggleAutoplay}
              syncedAudioPrefs={syncedAudioPrefs}
              onAudioPrefsChange={handleAudioPrefsChange}
              isLiked={likedIds.has(activeWatchVideo.id)}
              isDisliked={dislikedIds.has(activeWatchVideo.id)}
              isSavedWatchLater={watchLaterIds.has(activeWatchVideo.id)}
              isSubscribed={subscribedIds.has(activeWatchVideo.channelId)}
              isVerified={verifiedChannelIds.has(activeWatchVideo.channelId)}
              verifiedChannelIds={verifiedChannelIds}
              canManage={
                Boolean(user) &&
                activeWatchVideo.ownerId === user?.uid &&
                !activeWatchVideo.isCurated
              }
              canEdit={isAdmin}
              onPlayVideo={(v, playlistId, partyId) => handlePlayVideo(v, 0, playlistId, partyId)}
              onMinimizePlayer={handleMinimizePlayer}
              onOpenChannel={(channelId) =>
                navigateWithMiniPlayer({ type: 'channel', channelId })
              }
              onOpenSavePlaylist={(v) => setPlaylistTargetVideo(v)}
              onEditVideo={(v) => setEditingVideo(v)}
              onCreateClip={handleCreateClip}
              onToggleLike={handleToggleLike}
              onToggleDislike={handleToggleDislike}
              onToggleWatchLater={handleToggleWatchLater}
              onToggleSubscribe={handleToggleSubscribe}
              onDeleteVideo={handleRequestDeleteVideo}
              canDeleteVideo={canDeleteVideo}
              onShare={handleShare}
              onProgress={handleProgress}
              onAddToQueue={handleAddToQueue}
              onSelectTag={handleSelectTag}
              onHideVideo={handleHideVideo}
              onMuteChannel={handleMuteChannel}
              onPartyChange={(partyId) =>
                setView((prev) =>
                  prev.type === 'watch' ? { ...prev, partyId } : prev
                )
              }
              onPublishNow={(vid) =>
                void handleSaveVideoEdit(vid.id, {
                  title: vid.title,
                  description: vid.description,
                  category: vid.category,
                  thumbnailUrl: vid.thumbnailUrl,
                  thumbnailTheme: vid.thumbnailTheme,
                  videoUrl: vid.videoUrl,
                  embedType: vid.embedType,
                  duration: vid.duration,
                  durationSeconds: vid.durationSeconds,
                  visibility: 'public',
                })
              }
              onOpenShortcuts={() => setShortcutsOpen(true)}
              onNotify={notify}
            />
          ) : view.type === 'channel' ? (
            <ChannelView
              channelId={view.channelId}
              videos={publicVideos.filter((v) => v.channelId === view.channelId)}
              playlists={playlists}
              allVideos={allVideos}
              isSubscribed={subscribedIds.has(view.channelId)}
              isVerified={verifiedChannelIds.has(view.channelId)}
              watchLaterIds={watchLaterIds}
              progressByVideoId={progressByVideoId}
              onBack={() => navigateWithMiniPlayer({ type: 'home' })}
              onPlayVideo={(v, startAt = 0, playlistId) => handlePlayVideo(v, startAt, playlistId)}
              onOpenPlaylist={(playlistId) =>
                navigateWithMiniPlayer({ type: 'playlists', playlistId })
              }
              onToggleWatchLater={handleToggleWatchLater}
              onAddToQueue={handleAddToQueue}
              onHideVideo={handleHideVideo}
              onMuteChannel={handleMuteChannel}
              canDeleteVideo={canDeleteVideo}
              onDeleteVideo={handleRequestDeleteVideo}
              onToggleSubscribe={handleToggleSubscribe}
              onNotify={notify}
            />
          ) : (
            <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 pb-16">
              {(view.type === 'home' || view.type === 'trending') && (
                <div className="sticky top-16 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 bg-[#f8f8f9]/95 dark:bg-[#0b0b0e]/95 backdrop-blur-md border-b border-zinc-200/60 dark:border-zinc-800/60 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
                      {VIDEO_CATEGORIES.map((cat) => {
                        const active = selectedCategory === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setSelectedCategory(cat)}
                            className={`h-8 px-3.5 rounded-lg text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                              active
                                ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                                : 'bg-zinc-200/70 dark:bg-zinc-800/75 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300/75 dark:hover:bg-zinc-700/80'
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label="Sort videos"
                        value={feedSort}
                        onChange={(e) => setFeedSort(e.target.value as FeedSort)}
                        className="h-8 px-2.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none cursor-pointer"
                      >
                        <option value="newest">{t('sortNewest')}</option>
                        <option value="popular">{t('sortPopular')}</option>
                        <option value="shortest">{t('sortShortest')}</option>
                        <option value="longest">{t('sortLongest')}</option>
                      </select>

                      <div
                        className="hidden sm:flex items-center p-0.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800"
                        role="group"
                        aria-label="Feed layout"
                      >
                        <button
                          type="button"
                          onClick={() => handleFeedDensityChange('grid')}
                          aria-label="Grid view"
                          title="Grid view"
                          className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                            feedDensity === 'grid'
                              ? 'bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 shadow-sm'
                              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                          }`}
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedDensityChange('list')}
                          aria-label="Compact list view"
                          title="Compact list view"
                          className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                            feedDensity === 'list'
                              ? 'bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 shadow-sm'
                              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                          }`}
                        >
                          <List className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Quick filter chips & Subscription feed folders */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'short', label: 'Under 4 min' },
                        { id: 'medium', label: '4–12 min' },
                        { id: 'long', label: '12+ min' },
                        { id: 'mp4', label: 'HD / MP4' },
                        { id: 'chapters', label: 'Has chapters' },
                      ] as const
                    ).map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setSearchFilterChip(chip.id)}
                        className={`h-6 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          searchFilterChip === chip.id
                            ? 'bg-[#e11d48] text-white'
                            : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}

                    {view.type === 'home' && (
                      <>
                        <span className="h-4 w-px bg-zinc-300 dark:bg-zinc-700 mx-1 shrink-0" />
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId('all')}
                          className={`h-6 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedFolderId === 'all'
                              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {t('allFeeds')}
                        </button>
                        {feedFolders.map((folder) => {
                          const active = selectedFolderId === folder.id;
                          return (
                            <div key={folder.id} className="inline-flex items-center shrink-0">
                              <button
                                type="button"
                                onClick={() => setSelectedFolderId(folder.id)}
                                className={`h-6 pl-2.5 pr-1.5 rounded-l-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                                  active
                                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                                    : 'bg-zinc-200/60 dark:bg-zinc-800/70 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                                }`}
                              >
                                {folder.name}
                              </button>
                              <button
                                type="button"
                                aria-label={`Edit folder ${folder.name}`}
                                onClick={() => {
                                  setEditingFolder(folder);
                                  setFolderModalOpen(true);
                                }}
                                className={`h-6 px-1.5 rounded-r-md cursor-pointer ${
                                  active
                                    ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900'
                                    : 'bg-zinc-200/60 dark:bg-zinc-800/70 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                                }`}
                              >
                                <Pencil className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFolder(null);
                            setFolderModalOpen(true);
                          }}
                          className="h-6 px-2.5 rounded-md border border-dashed border-zinc-400/70 dark:border-zinc-700 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:border-[#e11d48] hover:text-[#e11d48] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <FolderPlus className="w-3 h-3" />
                          {t('folder')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {view.type === 'subscriptions' && (
                <div className="pt-4 flex items-center gap-2 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedFolderId('all')}
                    className={`h-7 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedFolderId === 'all'
                        ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                        : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {t('allSubscriptions')}
                  </button>
                  {feedFolders.map((folder) => {
                    const active = selectedFolderId === folder.id;
                    return (
                      <div key={folder.id} className="inline-flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId(folder.id)}
                          className={`h-7 pl-3 pr-2 rounded-l-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                              : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {folder.name}
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit folder ${folder.name}`}
                          onClick={() => {
                            setEditingFolder(folder);
                            setFolderModalOpen(true);
                          }}
                          className={`h-7 px-2 rounded-r-lg cursor-pointer ${
                            active
                              ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-950'
                              : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                          }`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFolder(null);
                      setFolderModalOpen(true);
                    }}
                    className="h-7 px-3 rounded-lg border border-dashed border-zinc-400/70 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-[#e11d48] hover:text-[#e11d48] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    {t('newFolder')}
                  </button>
                </div>
              )}

              {showHero && (
                <HeroSpotlight
                  videos={publicVideos}
                  pinnedVideoId={pinnedHeroVideoId}
                  watchLaterIds={watchLaterIds}
                  onPlay={(v) => handlePlayVideo(v, progressByVideoId.get(v.id) ?? 0)}
                  onOpenChannel={(channelId) =>
                    navigateWithMiniPlayer({ type: 'channel', channelId })
                  }
                  onToggleWatchLater={handleToggleWatchLater}
                />
              )}

              {showHero && continueWatchingVideos.length > 0 && (
                <section className="mb-8">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                      {t('continueWatching')}
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigateWithMiniPlayer({ type: 'history' })}
                      className="text-xs font-medium text-zinc-500 hover:text-[#e11d48] cursor-pointer"
                    >
                      {t('viewHistory')}
                    </button>
                  </div>
                  <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                    {continueWatchingVideos.map(({ video, progress }) => (
                      <div key={video.id} className="w-[245px] sm:w-[270px] shrink-0">
                        <VideoCard
                          video={video}
                          isVerified={verifiedChannelIds.has(video.channelId)}
                          progressSeconds={progress}
                          onPlay={(v) => handlePlayVideo(v, progress)}
                          onOpenChannel={(channelId) =>
                            navigateWithMiniPlayer({ type: 'channel', channelId })
                          }
                          isSavedWatchLater={watchLaterIds.has(video.id)}
                          onToggleWatchLater={handleToggleWatchLater}
                          onAddToQueue={handleAddToQueue}
                          onHideVideo={handleHideVideo}
                          onMuteChannel={handleMuteChannel}
                          onDeleteVideo={canDeleteVideo(video) ? handleRequestDeleteVideo : undefined}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {showHero && searchFilterChip === 'all' && selectedFolderId === 'all' && recentlyAddedShelf.length >= 2 && (
                <section className="mb-7">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                        {t('recentlyAdded')}
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {t('recentlyAddedSub')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFeedSort('newest')}
                      className="text-xs font-medium text-zinc-500 hover:text-[#e11d48] cursor-pointer"
                    >
                      {t('sortNew')}
                    </button>
                  </div>
                  <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
                    {recentlyAddedShelf.map((video) => (
                      <div key={video.id} className="w-[230px] sm:w-[255px] shrink-0">
                        <VideoCard
                          video={video}
                          isVerified={verifiedChannelIds.has(video.channelId)}
                          progressSeconds={progressByVideoId.get(video.id) ?? 0}
                          onPlay={(v) => handlePlayVideo(v, progressByVideoId.get(v.id) ?? 0)}
                          onOpenChannel={(channelId) =>
                            navigateWithMiniPlayer({ type: 'channel', channelId })
                          }
                          isSavedWatchLater={watchLaterIds.has(video.id)}
                          onToggleWatchLater={handleToggleWatchLater}
                          onAddToQueue={handleAddToQueue}
                          onHideVideo={handleHideVideo}
                          onMuteChannel={handleMuteChannel}
                          onDeleteVideo={canDeleteVideo(video) ? handleRequestDeleteVideo : undefined}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {showHero && searchFilterChip === 'all' && selectedFolderId === 'all' && quickWatchesShelf.length >= 2 && (
                <section className="mb-7">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                        {t('quickWatches')}
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {t('quickWatchesSub')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSearchFilterChip('short')}
                      className="text-xs font-medium text-zinc-500 hover:text-[#e11d48] cursor-pointer"
                    >
                      {t('seeAll')}
                    </button>
                  </div>
                  <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
                    {quickWatchesShelf.map((video) => (
                      <div key={video.id} className="w-[230px] sm:w-[255px] shrink-0">
                        <VideoCard
                          video={video}
                          isVerified={verifiedChannelIds.has(video.channelId)}
                          progressSeconds={progressByVideoId.get(video.id) ?? 0}
                          onPlay={(v) => handlePlayVideo(v, progressByVideoId.get(v.id) ?? 0)}
                          onOpenChannel={(channelId) =>
                            navigateWithMiniPlayer({ type: 'channel', channelId })
                          }
                          isSavedWatchLater={watchLaterIds.has(video.id)}
                          onToggleWatchLater={handleToggleWatchLater}
                          onAddToQueue={handleAddToQueue}
                          onHideVideo={handleHideVideo}
                          onMuteChannel={handleMuteChannel}
                          onDeleteVideo={canDeleteVideo(video) ? handleRequestDeleteVideo : undefined}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {showHero && searchFilterChip === 'all' && selectedFolderId === 'all' && deepDivesShelf.length >= 2 && (
                <section className="mb-8">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                        {t('deepDives')}
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {t('deepDivesSub')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSearchFilterChip('medium')}
                      className="text-xs font-medium text-zinc-500 hover:text-[#e11d48] cursor-pointer"
                    >
                      {t('filterLonger')}
                    </button>
                  </div>
                  <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
                    {deepDivesShelf.map((video) => (
                      <div key={video.id} className="w-[230px] sm:w-[255px] shrink-0">
                        <VideoCard
                          video={video}
                          isVerified={verifiedChannelIds.has(video.channelId)}
                          progressSeconds={progressByVideoId.get(video.id) ?? 0}
                          onPlay={(v) => handlePlayVideo(v, progressByVideoId.get(v.id) ?? 0)}
                          onOpenChannel={(channelId) =>
                            navigateWithMiniPlayer({ type: 'channel', channelId })
                          }
                          isSavedWatchLater={watchLaterIds.has(video.id)}
                          onToggleWatchLater={handleToggleWatchLater}
                          onAddToQueue={handleAddToQueue}
                          onHideVideo={handleHideVideo}
                          onMuteChannel={handleMuteChannel}
                          onDeleteVideo={canDeleteVideo(video) ? handleRequestDeleteVideo : undefined}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {showHero && searchFilterChip === 'all' && selectedFolderId === 'all' && communityPosts.length > 0 && (
                <section className="mb-8">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-[#e11d48]" />
                        {t('fromCommunity')}
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {t('fromCommunitySub')}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
                    {communityPosts.map((post) => (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() =>
                          navigateWithMiniPlayer({ type: 'channel', channelId: post.channelId })
                        }
                        className="w-[260px] sm:w-[290px] shrink-0 text-left rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 hover:border-[#e11d48]/50 p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              <span className="truncate">{post.authorName}</span>
                              {verifiedChannelIds.has(post.channelId) && (
                                <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                              )}
                            </span>
                            <span className="text-[11px] text-zinc-400 shrink-0">
                              {formatTimeAgo(post.createdAtMs)}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed line-clamp-3">
                            {post.text}
                          </p>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <ThumbsUp className="w-3 h-3" />
                            {post.likesCount}
                          </span>
                          {post.pollOptions && post.pollOptions.length > 0 && (
                            <span className="font-medium text-[#e11d48]">
                              Poll · {post.pollOptions.length} choices
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {searchQuery.trim() && (
                <div className="pt-4 pb-1 flex flex-wrap items-center gap-2.5">
                  <select
                    aria-label="Filter by category"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value as VideoCategory)}
                    className="h-8 px-2.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    {VIDEO_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c === 'All' ? 'All categories' : c}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by duration"
                    value={durationFilter}
                    onChange={(e) => setDurationFilter(e.target.value as DurationFilter)}
                    className="h-8 px-2.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    <option value="all">Any duration</option>
                    <option value="short">Short (under 4 min)</option>
                    <option value="medium">Medium (4–12 min)</option>
                    <option value="long">Long (over 12 min)</option>
                  </select>
                  {(selectedCategory !== 'All' || durationFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('All');
                        setDurationFilter('all');
                      }}
                      className="text-xs font-medium text-[#e11d48] hover:text-[#be123c] px-2 cursor-pointer"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              )}

              {(view.type !== 'home' || searchQuery.trim()) && (
                <div className="pt-6 pb-2 flex items-end justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                      {searchQuery.trim()
                        ? `Results for "${searchQuery.trim()}"`
                        : viewHeading[view.type]?.title}
                    </h1>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                      {searchQuery.trim()
                        ? `${filteredFeedVideos.length} matching ${
                            filteredFeedVideos.length === 1 ? 'video' : 'videos'
                          }`
                        : viewHeading[view.type]?.subtitle}
                    </p>
                  </div>
                  {!user &&
                    (view.type === 'liked' ||
                      view.type === 'watchLater' ||
                      view.type === 'history' ||
                      view.type === 'subscriptions') && (
                      <button
                        type="button"
                        onClick={() => void signIn()}
                        className="text-xs font-medium text-[#e11d48] hover:text-[#be123c] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Sign in to sync across devices
                      </button>
                    )}
                </div>
              )}

              {requiresSignIn ? (
                <div className="mt-12 max-w-md mx-auto text-center py-12 px-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418]">
                  <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-zinc-50">
                    Sign in to publish videos
                  </h2>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                    Your published uploads live on your creator channel and sync across sessions.
                  </p>
                  <button
                    type="button"
                    onClick={() => void signIn()}
                    className="mt-5 h-10 px-5 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] transition-colors cursor-pointer"
                  >
                    Sign in with Google
                  </button>
                </div>
              ) : view.type === 'history' ? (
                history.length === 0 ? (
                  <p className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    Your watch history is empty. Start watching a video from the Home feed.
                  </p>
                ) : (
                  <div className="mt-5 space-y-3 max-w-3xl">
                    {history.map((item) => {
                      const match = allVideos.find((v) => v.id === item.videoId);
                      const fallbackVideo: Video = match ?? {
                        id: item.videoId,
                        title: item.title,
                        description: '',
                        category: (item.category as Exclude<VideoCategory, 'All'>) || 'Cinema',
                        thumbnailUrl: item.thumbnailUrl,
                        thumbnailTheme: item.thumbnailTheme,
                        videoUrl: '',
                        embedType: 'storyboard',
                        duration: item.duration,
                        durationSeconds: 300,
                        viewsCount: 0,
                        likesCount: 0,
                        commentsCount: 0,
                        channelId: 'ch_meridian_films',
                        channelName: item.channelName,
                        channelHandle: '@creator',
                        channelAvatarColor: '#e11d48',
                        ownerId: '',
                        visibility: 'public',
                        isCurated: false,
                        createdAtMs: item.savedAtMs,
                      };
                      return (
                        <div
                          key={item.videoId}
                          className="flex items-start justify-between gap-3 py-2 border-b border-zinc-200/70 dark:border-zinc-800/70"
                        >
                          <div className="flex-1 min-w-0">
                            <VideoCard
                              video={fallbackVideo}
                              compact
                              progressSeconds={item.progressSeconds ?? 0}
                              onPlay={(v) => handlePlayVideo(v, item.progressSeconds ?? 0)}
                              onOpenChannel={(channelId) =>
                                navigateWithMiniPlayer({ type: 'channel', channelId })
                              }
                            />
                            <div className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                              Watched {formatTimeAgo(item.savedAtMs)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRemoveHistory(item.videoId)}
                            aria-label="Remove from watch history"
                            className="p-2 rounded-lg text-zinc-400 hover:text-[#e11d48] hover:bg-zinc-200/50 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : filteredFeedVideos.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {view.type === 'uploads'
                      ? 'You have not published any videos yet.'
                      : view.type === 'subscriptions'
                      ? 'Subscribe to channels to see their latest videos here.'
                      : view.type === 'liked'
                      ? 'Videos you like will appear here.'
                      : view.type === 'watchLater'
                      ? 'Save videos to Watch later to queue them here.'
                      : 'No videos match your current filter.'}
                  </p>
                  {view.type === 'uploads' && (
                    <button
                      type="button"
                      onClick={() => setUploadOpen(true)}
                      className="mt-4 h-10 px-5 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] cursor-pointer"
                    >
                      Publish your first video
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="mb-4 flex items-center justify-between gap-3">
                    {showHero ? (
                      <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                        {activeFolder ? activeFolder.name : t('moreToWatch')}
                      </h2>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-3">
                      {hiddenOrMutedCount > 0 && (view.type === 'home' || view.type === 'trending') && (
                        <button
                          type="button"
                          onClick={handleRestoreHiddenAndMuted}
                          className="text-xs font-medium text-[#e11d48] hover:underline cursor-pointer"
                        >
                          Restore hidden & muted ({hiddenOrMutedCount})
                        </button>
                      )}
                      {view.type !== 'home' && view.type !== 'trending' && (
                        <div className="hidden sm:flex items-center p-0.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800">
                          <button
                            type="button"
                            onClick={() => handleFeedDensityChange('grid')}
                            aria-label="Grid view"
                            className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
                              feedDensity === 'grid'
                                ? 'bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 shadow-sm'
                                : 'text-zinc-500'
                            }`}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFeedDensityChange('list')}
                            aria-label="Compact list view"
                            className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
                              feedDensity === 'list'
                                ? 'bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 shadow-sm'
                                : 'text-zinc-500'
                            }`}
                          >
                            <List className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  {feedDensity === 'list' ? (
                    <div className="pt-1 space-y-3 max-w-4xl">
                      {paginatedFeedVideos.map((video) => (
                        <VideoCard
                          key={video.id}
                          video={video}
                          isVerified={verifiedChannelIds.has(video.channelId)}
                          compact
                          progressSeconds={progressByVideoId.get(video.id) ?? 0}
                          onPlay={(v) => handlePlayVideo(v, progressByVideoId.get(v.id) ?? 0)}
                          onOpenChannel={(channelId) =>
                            navigateWithMiniPlayer({ type: 'channel', channelId })
                          }
                          isSavedWatchLater={watchLaterIds.has(video.id)}
                          onToggleWatchLater={handleToggleWatchLater}
                          onAddToQueue={handleAddToQueue}
                          onHideVideo={handleHideVideo}
                          onMuteChannel={handleMuteChannel}
                          onDeleteVideo={canDeleteVideo(video) ? handleRequestDeleteVideo : undefined}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-x-4 gap-y-6">
                      {paginatedFeedVideos.map((video) => (
                        <VideoCard
                          key={video.id}
                          video={video}
                          isVerified={verifiedChannelIds.has(video.channelId)}
                          progressSeconds={progressByVideoId.get(video.id) ?? 0}
                          onPlay={(v) => handlePlayVideo(v, progressByVideoId.get(v.id) ?? 0)}
                          onOpenChannel={(channelId) =>
                            navigateWithMiniPlayer({ type: 'channel', channelId })
                          }
                          isSavedWatchLater={watchLaterIds.has(video.id)}
                          onToggleWatchLater={handleToggleWatchLater}
                          onAddToQueue={handleAddToQueue}
                          onHideVideo={handleHideVideo}
                          onMuteChannel={handleMuteChannel}
                          onDeleteVideo={canDeleteVideo(video) ? handleRequestDeleteVideo : undefined}
                        />
                      ))}
                    </div>
                  )}

                  {filteredFeedVideos.length > 0 && (
                    <div className="mt-8 flex flex-col items-center gap-3">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Showing {paginatedFeedVideos.length} of {filteredFeedVideos.length}{' '}
                        {filteredFeedVideos.length === 1 ? 'video' : 'videos'}
                      </p>
                      {visibleFeedCount < filteredFeedVideos.length && (
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleFeedCount((prev) =>
                              Math.min(prev + 12, filteredFeedVideos.length)
                            )
                          }
                          className="h-10 px-6 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] text-sm font-medium text-zinc-900 dark:text-zinc-100 hover:border-[#e11d48] hover:text-[#e11d48] transition-colors cursor-pointer"
                        >
                          {t('loadMore')}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </main>
      </div>

      {view.type !== 'watch' && view.type !== 'shorts' && miniPlayerVideo && (
        <MiniPlayer
          video={miniPlayerVideo}
          initialTime={miniPlayer?.currentTime ?? 0}
          onExpand={(time) => handlePlayVideo(miniPlayerVideo, time)}
          onNext={
            miniNextVideo
              ? () => setMiniPlayer({ videoId: miniNextVideo.id, currentTime: 0 })
              : undefined
          }
          onClose={() => setMiniPlayer(null)}
        />
      )}

      {uploadOpen && (
        <UploadModal
          allVideos={allVideos}
          onClose={() => setUploadOpen(false)}
          onPublish={handlePublish}
          onOpenExistingVideo={(existingVideo) => {
            setUploadOpen(false);
            handlePlayVideo(existingVideo, 0);
          }}
        />
      )}

      {editingVideo && (
        <EditVideoModal
          video={editingVideo}
          allVideos={allVideos}
          onClose={() => setEditingVideo(null)}
          onSave={handleSaveVideoEdit}
        />
      )}

      {deleteTargetVideo && (
        <DeleteVideoModal
          video={deleteTargetVideo}
          isAdminAction={
            isAdmin && (deleteTargetVideo.isCurated || deleteTargetVideo.ownerId !== user?.uid)
          }
          onCancel={() => setDeleteTargetVideo(null)}
          onConfirm={handleConfirmDeleteVideo}
        />
      )}

      {playlistTargetVideo && (
        <SaveToPlaylistModal
          video={playlistTargetVideo}
          playlists={playlists}
          onClose={() => setPlaylistTargetVideo(null)}
          onToggleVideoInPlaylist={handleToggleVideoInPlaylist}
          onCreatePlaylist={handleCreatePlaylist}
        />
      )}

      {queueOpen && (
        <QueueDrawer
          queueIds={queueIds}
          allVideos={allVideos}
          autoplay={autoplay}
          onToggleAutoplay={handleToggleAutoplay}
          onShuffleQueue={handleShuffleQueue}
          onFillRelatedQueue={handleFillRelatedQueue}
          onClose={() => setQueueOpen(false)}
          onPlayVideo={(v) => handlePlayVideo(v, 0)}
          onMoveItem={handleMoveQueueItem}
          onRemoveItem={handleRemoveQueueItem}
          onClearQueue={handleClearQueue}
        />
      )}

      {folderModalOpen && (
        <FeedFolderModal
          folder={editingFolder}
          channels={availableChannels}
          onClose={() => {
            setFolderModalOpen(false);
            setEditingFolder(null);
          }}
          onSave={handleSaveFeedFolder}
          onDelete={handleDeleteFeedFolder}
        />
      )}

      {shortcutsOpen && (
        <KeyboardShortcutsModal onClose={() => setShortcutsOpen(false)} />
      )}

      {profilesOpen && (
        <ProfileSwitcherModal
          profiles={profiles}
          activeProfileId={activeProfileId}
          isSignedIn={Boolean(user)}
          onSelectProfile={handleSelectProfile}
          onCreateProfile={handleCreateProfile}
          onDeleteProfile={handleDeleteProfile}
          onClose={() => setProfilesOpen(false)}
        />
      )}

      {pinModalMode && (
        <SafeModePinModal
          mode={pinModalMode}
          safeMode={safeMode}
          onUnlockSuccess={() => {
            setSafeMode(false);
            saveSafeMode(false);
            setPinModalMode(null);
            notify('Safe Mode unlocked and turned off.');
          }}
          onEnableSafeMode={() => {
            setSafeMode(true);
            saveSafeMode(true);
          }}
          onPinUpdated={() => setHasSafePin(hasSafeModePin())}
          onClose={() => setPinModalMode(null)}
          onNotify={notify}
        />
      )}

      <MobileBottomNav
        activeView={view}
        onNavigate={navigateWithMiniPlayer}
        onOpenUpload={() => setUploadOpen(true)}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] text-center px-4 py-2.5 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-sm font-medium shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <FirebaseProvider>
          <KinoFrameShell />
        </FirebaseProvider>
      </I18nProvider>
    </ErrorBoundary>
  );
}
