import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Flag,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  Megaphone,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Tv,
  Unlock,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { isAdminUser } from '../lib/admin';
import {
  generateAdminPassword,
  generateAdminUsername,
  getPasswordStrength,
  hashAdminPassword,
  isValidAdminUsername,
  parseCopiedCredentials,
  verifyAdminCredentials,
} from '../lib/adminCredentials';
import { downloadCsv } from '../lib/csv';
import { formatCountCompact, formatTimeAgo, formatViews } from '../lib/format';
import { formatBytes } from '../lib/mediaInspection';
import {
  adminUpdateVideoMeta,
  deleteAdminCredentials,
  fetchAdminCredentials,
  fetchAllUsersForAdmin,
  fetchAllVideosForAdmin,
  fetchDeletedVideoRecords,
  fetchMediaAuditLogs,
  hardDeleteVideoFromAdmin,
  restoreDeletedVideoRecord,
  restoreSoftDeletedVideo,
  saveAdminCredentials,
  updateVideoIntegrityFlag,
} from '../services/adminService';
import {
  DEFAULT_AUTOMATION_SETTINGS,
  fetchAutomationSettings,
  saveAutomationSettings,
} from '../services/automationService';
import {
  clearSiteAnnouncement,
  deleteReportRecord,
  fetchReportsForAdmin,
  saveSiteAnnouncement,
  updateReportStatus,
} from '../services/moderationService';
import { fetchStorageStatus, runMediaIntegrityCheck } from '../services/storageService';
import { deletePublishedVideo } from '../services/videoService';
import {
  AdminCredentialsRecord,
  AdminUserRecord,
  AnnouncementTone,
  DeletedVideoRecord,
  MediaAuditLogRecord,
  MediaIntegrityCheckResult,
  ReportRecord,
  ReportStatus,
  SiteAnnouncement,
  StorageBackendStatus,
  VIDEO_CATEGORIES,
  Video,
  VideoCategory,
  VideoVisibility,
} from '../types';
import { AdminAutomationTab } from './AdminAutomationTab';
import { useAuth } from './FirebaseProvider';
import { ThumbnailArt } from './ThumbnailArt';

type AdminTab = 'videos' | 'reports' | 'users' | 'trash' | 'storage' | 'automation' | 'channels' | 'banner' | 'credentials';
type VideoFilter = 'all' | 'uploaded' | 'catalog' | 'public' | 'unlisted' | 'draft' | 'scheduled';

interface AdminPanelViewProps {
  allVideos: Video[];
  verifiedChannelIds?: Set<string>;
  announcement?: SiteAnnouncement | null;
  pinnedHeroVideoId?: string;
  onPlayVideo: (video: Video) => void;
  onOpenChannel: (channelId: string) => void;
  onOpenUpload: () => void;
  onEditVideo: (video: Video) => void;
  onDeleteVideo: (video: Video) => void;
  onRestoredVideo: (videoId: string) => void;
  onPinHeroVideo?: (video: Video | null) => Promise<void>;
  onToggleVerifiedChannel?: (
    channelId: string,
    channelName: string,
    verified: boolean
  ) => Promise<void>;
  onAnnouncementChange?: (next: SiteAnnouncement | null) => void;
  onAdminUpdatedVideo: (
    videoId: string,
    updates: { visibility?: VideoVisibility; category?: Exclude<VideoCategory, 'All'> }
  ) => void;
  onNotify: (msg: string) => void;
}

export function AdminPanelView({
  allVideos,
  verifiedChannelIds,
  announcement = null,
  pinnedHeroVideoId = '',
  onPlayVideo,
  onOpenChannel,
  onOpenUpload,
  onEditVideo,
  onDeleteVideo,
  onRestoredVideo,
  onPinHeroVideo,
  onToggleVerifiedChannel,
  onAnnouncementChange,
  onAdminUpdatedVideo,
  onNotify,
}: AdminPanelViewProps) {
  const { user, signingIn, signIn } = useAuth();
  const isVerifiedAdmin = isAdminUser(user);

  const [loadingCreds, setLoadingCreds] = useState(false);
  const [storedCreds, setStoredCreds] = useState<AdminCredentialsRecord | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('videos');

  // Lock screen login state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Generator state (used both in first-run claim and Credentials tab)
  const [genUsername, setGenUsername] = useState(() => generateAdminUsername());
  const [genPassword, setGenPassword] = useState(() => generateAdminPassword(16, true));
  const [passLength, setPassLength] = useState(16);
  const [includeSymbols, setIncludeSymbols] = useState(true);
  const [showGenPass, setShowGenPass] = useState(true);
  const [savingCreds, setSavingCreds] = useState(false);
  const [credsError, setCredsError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'user' | 'pass' | 'both' | null>(null);

  // Dashboard data state
  const [loadingData, setLoadingData] = useState(false);
  const [firestoreVideos, setFirestoreVideos] = useState<Video[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [reportFilter, setReportFilter] = useState<'all' | ReportStatus>('open');
  const [busyReportId, setBusyReportId] = useState<string | null>(null);
  const [busyChannelId, setBusyChannelId] = useState<string | null>(null);
  const [bannerEnabled, setBannerEnabled] = useState<boolean>(announcement?.enabled ?? false);
  const [bannerMessage, setBannerMessage] = useState<string>(announcement?.message ?? '');
  const [bannerTone, setBannerTone] = useState<AnnouncementTone>(announcement?.tone ?? 'info');
  const [bannerLinkLabel, setBannerLinkLabel] = useState<string>(announcement?.linkLabel ?? '');
  const [bannerLinkUrl, setBannerLinkUrl] = useState<string>(announcement?.linkUrl ?? '');
  const [savingBanner, setSavingBanner] = useState(false);
  const [userSearchText, setUserSearchText] = useState('');
  const [deletedRecords, setDeletedRecords] = useState<DeletedVideoRecord[]>([]);
  const [searchText, setSearchText] = useState('');
  const [videoFilter, setVideoFilter] = useState<VideoFilter>('all');
  const [updatingVideoId, setUpdatingVideoId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  // Storage, integrity verification, audit log & typed hard-delete state
  const [storageStatus, setStorageStatus] = useState<StorageBackendStatus | null>(null);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<MediaAuditLogRecord[]>([]);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [integrityResults, setIntegrityResults] = useState<MediaIntegrityCheckResult[]>([]);
  const [copiedPolicy, setCopiedPolicy] = useState<'cors' | 'lifecycle' | null>(null);
  const [hardDeleteTarget, setHardDeleteTarget] = useState<Video | null>(null);
  const [confirmKeyInput, setConfirmKeyInput] = useState('');
  const [hardDeleteReason, setHardDeleteReason] = useState('');
  const [hardDeleting, setHardDeleting] = useState(false);
  const [hardDeleteError, setHardDeleteError] = useState<string | null>(null);
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState<Exclude<VideoCategory, 'All'>>('Cinema');
  const [bulkVisibility, setBulkVisibility] = useState<VideoVisibility>('public');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [pendingReviewCount, setPendingReviewCount] = useState(0);
  const [integrityOverdue, setIntegrityOverdue] = useState(false);

  useEffect(() => {
    setBannerEnabled(announcement?.enabled ?? false);
    setBannerMessage(announcement?.message ?? '');
    setBannerTone(announcement?.tone ?? 'info');
    setBannerLinkLabel(announcement?.linkLabel ?? '');
    setBannerLinkUrl(announcement?.linkUrl ?? '');
  }, [announcement]);

  // Reset lock session when signed-out or user changes
  useEffect(() => {
    setUnlocked(false);
    setStoredCreds(null);
    setLoginPassword('');
    setLoginError(null);
    setConfirmReset(false);
  }, [user?.uid]);

  // Fetch admin credentials record once verified admin signs in
  useEffect(() => {
    if (!isVerifiedAdmin) return;
    let active = true;
    setLoadingCreds(true);
    fetchAdminCredentials()
      .then((rec) => {
        if (!active) return;
        setStoredCreds(rec);
        if (rec?.username) setLoginUsername(rec.username);
      })
      .catch(() => {
        if (active) setStoredCreds(null);
      })
      .finally(() => {
        if (active) setLoadingCreds(false);
      });
    return () => {
      active = false;
    };
  }, [isVerifiedAdmin, user?.uid]);

  const loadAdminData = useCallback(async () => {
    if (!isVerifiedAdmin || !unlocked) return;
    setLoadingData(true);
    try {
      const [remote, deleted, usersList, reportsList, logs] = await Promise.all([
        fetchAllVideosForAdmin(),
        fetchDeletedVideoRecords(),
        fetchAllUsersForAdmin(),
        fetchReportsForAdmin().catch(() => [] as ReportRecord[]),
        fetchMediaAuditLogs().catch(() => [] as MediaAuditLogRecord[]),
      ]);
      setFirestoreVideos(remote);
      setDeletedRecords(deleted);
      setAdminUsers(usersList);
      setReports(reportsList);
      setAuditLogs(logs);
    } catch {
      onNotify('Could not refresh all admin records.');
    } finally {
      setLoadingData(false);
    }
  }, [isVerifiedAdmin, unlocked, onNotify]);

  const loadStorageStatus = useCallback(async () => {
    setLoadingStorage(true);
    setStorageError(null);
    try {
      const [status, logs] = await Promise.all([
        fetchStorageStatus(),
        isVerifiedAdmin && unlocked
          ? fetchMediaAuditLogs().catch(() => [] as MediaAuditLogRecord[])
          : Promise.resolve([] as MediaAuditLogRecord[]),
      ]);
      setStorageStatus(status);
      if (isVerifiedAdmin && unlocked) setAuditLogs(logs);
    } catch (err) {
      setStorageError(err instanceof Error ? err.message : 'Could not check storage backend status.');
    } finally {
      setLoadingStorage(false);
    }
  }, [isVerifiedAdmin, unlocked]);

  const openReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'open').length,
    [reports]
  );

  const filteredReports = useMemo(() => {
    if (reportFilter === 'all') return reports;
    return reports.filter((r) => r.status === reportFilter);
  }, [reports, reportFilter]);

  const handleReportStatus = async (reportId: string, status: ReportStatus) => {
    setBusyReportId(reportId);
    try {
      await updateReportStatus(reportId, status);
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status, updatedAtMs: Date.now() } : r))
      );
      onNotify(`Report marked as ${status}.`);
    } catch {
      onNotify('Could not update report status.');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    setBusyReportId(reportId);
    try {
      await deleteReportRecord(reportId);
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      onNotify('Report removed.');
    } catch {
      onNotify('Could not delete report.');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBanner(true);
    try {
      const saved = await saveSiteAnnouncement({
        enabled: bannerEnabled,
        message: bannerMessage.trim(),
        tone: bannerTone,
        linkLabel: bannerLinkLabel.trim(),
        linkUrl: bannerLinkUrl.trim(),
      });
      onAnnouncementChange?.(saved);
      onNotify(saved.enabled ? 'Announcement banner published.' : 'Announcement banner saved (hidden).');
    } catch {
      onNotify('Could not save announcement banner.');
    } finally {
      setSavingBanner(false);
    }
  };

  const handleClearBanner = async () => {
    setSavingBanner(true);
    try {
      await clearSiteAnnouncement();
      setBannerEnabled(false);
      setBannerMessage('');
      setBannerLinkLabel('');
      setBannerLinkUrl('');
      onAnnouncementChange?.(null);
      onNotify('Announcement banner cleared.');
    } catch {
      onNotify('Could not clear announcement banner.');
    } finally {
      setSavingBanner(false);
    }
  };

  const handleToggleVerify = async (channelId: string, channelName: string) => {
    if (!onToggleVerifiedChannel) return;
    const currentlyVerified = verifiedChannelIds?.has(channelId) ?? false;
    setBusyChannelId(channelId);
    try {
      await onToggleVerifiedChannel(channelId, channelName, !currentlyVerified);
    } catch {
      onNotify('Could not update channel verification.');
    } finally {
      setBusyChannelId(null);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    if (!isVerifiedAdmin || !unlocked || activeTab !== 'trash') return;
    let active = true;
    Promise.all([fetchDeletedVideoRecords(), fetchAllVideosForAdmin()])
      .then(([records, remote]) => {
        if (!active) return;
        setDeletedRecords(records);
        setFirestoreVideos(remote);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isVerifiedAdmin, unlocked, activeTab]);

  useEffect(() => {
    if (!isVerifiedAdmin || !unlocked || activeTab !== 'storage') return;
    void loadStorageStatus();
  }, [isVerifiedAdmin, unlocked, activeTab, loadStorageStatus]);

  // Keep deletedRecords count accurate when a video is deleted from dashboard
  const deletedIdSet = useMemo(
    () => new Set(deletedRecords.map((r) => r.videoId)),
    [deletedRecords]
  );

  const softDeletedVideos = useMemo(
    () =>
      firestoreVideos
        .filter((v) => Boolean(v.isDeleted))
        .sort((a, b) => (b.deletedAtMs || b.createdAtMs) - (a.deletedAtMs || a.createdAtMs)),
    [firestoreVideos]
  );

  const softDeletedIdSet = useMemo(
    () => new Set(softDeletedVideos.map((v) => v.id)),
    [softDeletedVideos]
  );

  const catalogOnlyDeletedRecords = useMemo(
    () => deletedRecords.filter((rec) => !softDeletedIdSet.has(rec.videoId)),
    [deletedRecords, softDeletedIdSet]
  );

  const firestoreIdSet = useMemo(
    () => new Set(firestoreVideos.map((v) => v.id)),
    [firestoreVideos]
  );

  const mergedAdminVideos = useMemo(() => {
    const map = new Map<string, Video>();
    for (const v of allVideos) {
      if (!deletedIdSet.has(v.id) && !softDeletedIdSet.has(v.id) && !v.isDeleted) {
        map.set(v.id, v);
      }
    }
    for (const rv of firestoreVideos) {
      if (!deletedIdSet.has(rv.id) && !rv.isDeleted) {
        const existing = map.get(rv.id);
        map.set(rv.id, existing ? { ...existing, ...rv } : rv);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [allVideos, firestoreVideos, deletedIdSet, softDeletedIdSet]);

  const filteredVideos = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return mergedAdminVideos.filter((v) => {
      if (videoFilter === 'uploaded' && v.isCurated) return false;
      if (videoFilter === 'catalog' && !v.isCurated) return false;
      if (
        (videoFilter === 'public' ||
          videoFilter === 'unlisted' ||
          videoFilter === 'draft' ||
          videoFilter === 'scheduled') &&
        v.visibility !== videoFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.channelName.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q)
      );
    });
  }, [mergedAdminVideos, searchText, videoFilter]);

  const channelsSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        channelId: string;
        name: string;
        handle: string;
        avatarColor: string;
        videosCount: number;
        totalViews: number;
      }
    >();
    for (const v of mergedAdminVideos) {
      const existing = map.get(v.channelId);
      if (existing) {
        existing.videosCount += 1;
        existing.totalViews += v.viewsCount;
      } else {
        map.set(v.channelId, {
          channelId: v.channelId,
          name: v.channelName,
          handle: v.channelHandle,
          avatarColor: v.channelAvatarColor || '#e11d48',
          videosCount: 1,
          totalViews: v.viewsCount,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalViews - a.totalViews);
  }, [mergedAdminVideos]);

  const stats = useMemo(() => {
    let totalViews = 0;
    let totalLikes = 0;
    let uploadedCount = 0;
    let catalogCount = 0;
    for (const v of mergedAdminVideos) {
      totalViews += v.viewsCount;
      totalLikes += v.likesCount;
      if (v.isCurated) catalogCount += 1;
      else uploadedCount += 1;
    }
    return {
      totalVideos: mergedAdminVideos.length,
      uploadedCount,
      catalogCount,
      deletedCount: softDeletedVideos.length + catalogOnlyDeletedRecords.length,
      totalViews,
      totalLikes,
    };
  }, [mergedAdminVideos, softDeletedVideos, catalogOnlyDeletedRecords]);

  const handleCopy = async (key: 'user' | 'pass' | 'both', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
      onNotify(
        key === 'user'
          ? 'Username copied.'
          : key === 'pass'
          ? 'Password copied.'
          : 'Username and password copied.'
      );
    } catch {
      onNotify('Could not copy automatically. Please copy manually.');
    }
  };

  const handleRegeneratePassword = (len = passLength, symbols = includeSymbols) => {
    setGenPassword(generateAdminPassword(len, symbols));
    setShowGenPass(true);
    setCredsError(null);
  };

  const handleSaveCredentials = async (unlockAfter = false) => {
    setCredsError(null);
    const cleanUser = genUsername.trim();
    const cleanPass = genPassword.trim();
    if (!isValidAdminUsername(cleanUser)) {
      setCredsError('Username must be 3–40 characters using letters, numbers, dot, underscore, or hyphen.');
      return;
    }
    if (cleanPass.length < 12) {
      setCredsError('Password must be at least 12 characters long.');
      return;
    }

    setSavingCreds(true);
    try {
      const hashed = await hashAdminPassword(cleanPass);
      const saved = await saveAdminCredentials({
        username: cleanUser,
        ...hashed,
      });
      setStoredCreds(saved);
      setLoginUsername(cleanUser);
      setLoginError(null);
      if (unlockAfter) setUnlocked(true);
      onNotify('Admin username and password saved securely.');
    } catch (err) {
      setCredsError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not save credentials. Please try again.'
      );
    } finally {
      setSavingCreds(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storedCreds) return;
    setLoginError(null);
    setVerifying(true);
    try {
      const ok = await verifyAdminCredentials(loginUsername, loginPassword, storedCreds);
      if (ok) {
        setUnlocked(true);
        setLoginPassword('');
        setLoginError(null);
      } else {
        setLoginError(
          'Username or password did not match. Check extra spaces or capitalization, or reset credentials below to generate a new pair.'
        );
      }
    } catch {
      setLoginError('Could not verify credentials right now.');
    } finally {
      setVerifying(false);
    }
  };

  const handleResetCredentials = async () => {
    setSavingCreds(true);
    try {
      await deleteAdminCredentials();
      setStoredCreds(null);
      setUnlocked(false);
      setConfirmReset(false);
      setGenUsername(generateAdminUsername());
      setGenPassword(generateAdminPassword(passLength, includeSymbols));
      setShowGenPass(true);
      onNotify('Previous credentials cleared. Generate and save new credentials.');
    } catch {
      onNotify('Could not reset credentials right now.');
    } finally {
      setSavingCreds(false);
    }
  };

  const handleInlineMetaUpdate = async (
    video: Video,
    updates: { visibility?: VideoVisibility; category?: Exclude<VideoCategory, 'All'> }
  ) => {
    if (!firestoreIdSet.has(video.id)) {
      onNotify('Catalog video metadata is managed via Delete / Restore.');
      return;
    }
    setUpdatingVideoId(video.id);
    try {
      await adminUpdateVideoMeta(video.id, updates);
      setFirestoreVideos((prev) =>
        prev.map((v) => (v.id === video.id ? { ...v, ...updates } : v))
      );
      onAdminUpdatedVideo(video.id, updates);
      onNotify('Video updated.');
    } catch {
      onNotify('Could not update video.');
    } finally {
      setUpdatingVideoId(null);
    }
  };

  const handleRestore = async (record: DeletedVideoRecord) => {
    setRestoringId(record.videoId);
    try {
      await restoreDeletedVideoRecord(record.videoId);
      setDeletedRecords((prev) => prev.filter((r) => r.videoId !== record.videoId));
      onRestoredVideo(record.videoId);
      onNotify(`Restored "${record.title || record.videoId}".`);
    } catch {
      onNotify('Could not restore video.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleRestoreSoftDeleted = async (video: Video) => {
    setRestoringId(video.id);
    try {
      await restoreSoftDeletedVideo(video.id, video.title, video.storageKey || '');
      setFirestoreVideos((prev) =>
        prev.map((v) =>
          v.id === video.id
            ? { ...v, isDeleted: false, deletedAtMs: 0, deletedBy: '', trashReason: '', visibility: 'public' }
            : v
        )
      );
      setDeletedRecords((prev) => prev.filter((r) => r.videoId !== video.id));
      onRestoredVideo(video.id);
      const logs = await fetchMediaAuditLogs().catch(() => null);
      if (logs) setAuditLogs(logs);
      onNotify(`Restored "${video.title}" from Trash.`);
    } catch {
      onNotify('Could not restore video from Trash.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleOpenHardDelete = (video: Video) => {
    setHardDeleteTarget(video);
    setConfirmKeyInput('');
    setHardDeleteReason('');
    setHardDeleteError(null);
  };

  const handleConfirmHardDelete = async () => {
    if (!hardDeleteTarget) return;
    const requiredKey = hardDeleteTarget.storageKey || hardDeleteTarget.id;
    if (confirmKeyInput.trim() !== requiredKey) {
      setHardDeleteError(`Type the exact confirmation key: ${requiredKey}`);
      return;
    }
    if (hardDeleteReason.trim().length < 5) {
      setHardDeleteError('Enter an audit reason (at least 5 characters).');
      return;
    }
    setHardDeleting(true);
    setHardDeleteError(null);
    try {
      await hardDeleteVideoFromAdmin({
        video: hardDeleteTarget,
        confirmKey: confirmKeyInput.trim(),
        reason: hardDeleteReason.trim(),
      });
      setFirestoreVideos((prev) => prev.filter((v) => v.id !== hardDeleteTarget.id));
      setDeletedRecords((prev) => prev.filter((r) => r.videoId !== hardDeleteTarget.id));
      const logs = await fetchMediaAuditLogs().catch(() => null);
      if (logs) setAuditLogs(logs);
      onNotify(`Permanently deleted "${hardDeleteTarget.title}".`);
      setHardDeleteTarget(null);
    } catch (err) {
      setHardDeleteError(err instanceof Error ? err.message : 'Permanent delete failed.');
    } finally {
      setHardDeleting(false);
    }
  };

  const handleRunIntegrityCheck = async () => {
    const targets = mergedAdminVideos.slice(0, 50);
    if (targets.length === 0) {
      onNotify('No active videos to verify.');
      return;
    }
    setCheckingIntegrity(true);
    try {
      const { results } = await runMediaIntegrityCheck(
        targets.map((v) => ({
          videoId: v.id,
          storageKey: v.storageKey || undefined,
          expectedSizeBytes: v.fileSizeBytes || undefined,
          videoUrl: v.videoUrl || undefined,
        }))
      );
      setIntegrityResults(results);

      // Persist flags for Firestore-backed docs WITHOUT deleting anything
      const flaggedOrOkUpdates = new Map<string, MediaIntegrityCheckResult>();
      for (const r of results) {
        flaggedOrOkUpdates.set(r.videoId, r);
        if (!firestoreIdSet.has(r.videoId)) continue;
        if (r.status === 'missing') {
          await updateVideoIntegrityFlag(r.videoId, 'missing', r.checkedAtMs, r.error || 'Object missing from storage.', r.storageKey);
        } else if (r.status === 'corrupted') {
          await updateVideoIntegrityFlag(r.videoId, 'corrupted', r.checkedAtMs, r.error || 'Checksum or size mismatch.', r.storageKey);
        } else if (r.status === 'ok') {
          await updateVideoIntegrityFlag(r.videoId, 'ready', r.checkedAtMs, '', r.storageKey);
        }
      }

      setFirestoreVideos((prev) =>
        prev.map((v) => {
          const r = flaggedOrOkUpdates.get(v.id);
          if (!r) return v;
          if (r.status === 'missing') return { ...v, uploadStatus: 'missing', lastVerifiedAtMs: r.checkedAtMs, integrityError: r.error || 'Missing' };
          if (r.status === 'corrupted') return { ...v, uploadStatus: 'corrupted', lastVerifiedAtMs: r.checkedAtMs, integrityError: r.error || 'Corrupted' };
          if (r.status === 'ok') return { ...v, uploadStatus: 'ready', lastVerifiedAtMs: r.checkedAtMs, integrityError: '' };
          return v;
        })
      );

      const logs = await fetchMediaAuditLogs().catch(() => null);
      if (logs) setAuditLogs(logs);

      // Update scheduled integrity reminder timestamp
      try {
        const existingSettings = await fetchAutomationSettings();
        await saveAutomationSettings({
          ...(existingSettings
            ? {
                integrityReminderDays: existingSettings.integrityReminderDays,
                webhookUrl: existingSettings.webhookUrl,
                webhookEnabled: existingSettings.webhookEnabled,
                autoBackupVerify: existingSettings.autoBackupVerify,
                renameTemplate: existingSettings.renameTemplate,
              }
            : DEFAULT_AUTOMATION_SETTINGS),
          lastIntegrityCheckMs: Date.now(),
        });
        setIntegrityOverdue(false);
      } catch {
        // Non-fatal
      }

      const issues = results.filter((r) => r.status === 'missing' || r.status === 'corrupted').length;
      onNotify(
        issues > 0
          ? `Integrity check found ${issues} issue${issues === 1 ? '' : 's'} (flagged, nothing deleted).`
          : `Verified ${results.length} videos with no storage issues.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Integrity check failed.');
    } finally {
      setCheckingIntegrity(false);
    }
  };

  const handleCopyPolicy = async (kind: 'cors' | 'lifecycle', obj: Record<string, unknown>) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(obj, null, 2));
      setCopiedPolicy(kind);
      window.setTimeout(() => setCopiedPolicy(null), 1800);
      onNotify(kind === 'cors' ? 'CORS policy JSON copied.' : 'Versioning & lifecycle JSON copied.');
    } catch {
      onNotify('Clipboard unavailable — select and copy manually.');
    }
  };

  const handleExportAuditLogsCsv = () => {
    if (auditLogs.length === 0) {
      onNotify('No media audit logs to export.');
      return;
    }
    downloadCsv(
      `kinoframe-media-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Log ID', 'Timestamp', 'Action', 'Video ID', 'Storage Key', 'Actor Email', 'Reason', 'Detail'],
      auditLogs.map((l) => [
        l.id,
        new Date(l.createdAtMs).toISOString(),
        l.action,
        l.videoId,
        l.storageKey,
        l.actorEmail || l.actorId,
        l.reason,
        l.detail,
      ])
    );
    onNotify(`Exported ${auditLogs.length} audit log rows to CSV.`);
  };

  const toggleSelectVideo = (videoId: string) => {
    setSelectedVideoIds((prev) =>
      prev.includes(videoId) ? prev.filter((id) => id !== videoId) : [...prev, videoId]
    );
  };

  const handleBulkUpdateMeta = async (updates: {
    category?: Exclude<VideoCategory, 'All'>;
    visibility?: VideoVisibility;
  }) => {
    const dbTargets = selectedVideoIds.filter((id) => firestoreIdSet.has(id));
    if (dbTargets.length === 0) {
      onNotify('Select uploaded database videos to bulk edit category or visibility.');
      return;
    }
    setBulkBusy(true);
    try {
      let ok = 0;
      for (const id of dbTargets) {
        try {
          await adminUpdateVideoMeta(id, updates);
          onAdminUpdatedVideo(id, updates);
          ok += 1;
        } catch {
          // Continue remaining batch
        }
      }
      setFirestoreVideos((prev) =>
        prev.map((v) => (dbTargets.includes(v.id) ? { ...v, ...updates } : v))
      );
      setSelectedVideoIds([]);
      onNotify(`Updated ${ok} of ${dbTargets.length} selected videos.`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkTrash = async () => {
    if (selectedVideoIds.length === 0) return;
    setBulkBusy(true);
    try {
      let moved = 0;
      for (const id of selectedVideoIds) {
        const target = mergedAdminVideos.find((v) => v.id === id);
        if (!target) continue;
        try {
          await deletePublishedVideo(target.id, {
            title: target.title,
            isCurated: target.isCurated,
            isAdmin: true,
            storageKey: target.storageKey,
            reason: 'Bulk moved to Trash by admin',
          });
          moved += 1;
        } catch {
          // Continue remaining batch
        }
      }
      setSelectedVideoIds([]);
      await loadAdminData();
      onNotify(`Moved ${moved} video${moved === 1 ? '' : 's'} to Trash (recoverable).`);
    } finally {
      setBulkBusy(false);
    }
  };

  const strength = getPasswordStrength(genPassword);
  const editableCategories = VIDEO_CATEGORIES.filter(
    (c): c is Exclude<VideoCategory, 'All'> => c !== 'All' && c !== 'Trending'
  );

  const filteredUsers = useMemo(() => {
    const q = userSearchText.trim().toLowerCase();
    if (!q) return adminUsers;
    return adminUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [adminUsers, userSearchText]);

  const videosByOwnerId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of mergedAdminVideos) {
      if (!v.isCurated && v.ownerId) {
        counts.set(v.ownerId, (counts.get(v.ownerId) ?? 0) + 1);
      }
    }
    return counts;
  }, [mergedAdminVideos]);

  // Reusable Credentials Generator Card
  const renderGeneratorCard = (firstRun: boolean) => (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#e11d48]/12 text-[#e11d48] flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              {firstRun
                ? 'Generate your Admin Username & Password'
                : 'Generate new Admin Credentials'}
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              Created with cryptographic randomness. Only a salted PBKDF2-SHA256 hash is saved in the database.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            void handleCopy(
              'both',
              `Username: ${genUsername.trim()}\nPassword: ${genPassword}`
            )
          }
          className="h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer"
        >
          {copiedKey === 'both' ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-500" />
              Copied both
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Copy both
            </>
          )}
        </button>
      </div>

      {/* Username */}
      <div className="space-y-1.5">
        <label
          htmlFor="admin-gen-username"
          className="text-xs font-medium text-zinc-600 dark:text-zinc-300"
        >
          Admin Username
        </label>
        <div className="flex items-center gap-2">
          <input
            id="admin-gen-username"
            type="text"
            value={genUsername}
            onChange={(e) => {
              setGenUsername(e.target.value);
              setCredsError(null);
            }}
            spellCheck={false}
            autoComplete="off"
            className="flex-1 h-11 px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-[#e11d48]"
          />
          <button
            type="button"
            onClick={() => {
              setGenUsername(generateAdminUsername());
              setCredsError(null);
            }}
            title="Generate new username"
            aria-label="Generate new username"
            className="h-11 px-3 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopy('user', genUsername.trim())}
            title="Copy username"
            aria-label="Copy username"
            className="h-11 px-3 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 flex items-center justify-center cursor-pointer"
          >
            {copiedKey === 'user' ? (
              <Check className="w-4 h-4 text-emerald-500" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Password */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="admin-gen-password"
            className="text-xs font-medium text-zinc-600 dark:text-zinc-300"
          >
            Admin Password
          </label>
          <span
            className={`text-[11px] font-semibold ${
              strength.score >= 4
                ? 'text-emerald-600 dark:text-emerald-400'
                : strength.score === 3
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-[#e11d48]'
            }`}
          >
            {strength.label}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              id="admin-gen-password"
              type={showGenPass ? 'text' : 'password'}
              value={genPassword}
              onChange={(e) => {
                setGenPassword(e.target.value);
                setCredsError(null);
              }}
              spellCheck={false}
              autoComplete="new-password"
              className="w-full h-11 pl-3.5 pr-10 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-[#e11d48]"
            />
            <button
              type="button"
              onClick={() => setShowGenPass((s) => !s)}
              aria-label={showGenPass ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              {showGenPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleRegeneratePassword()}
            title="Generate new password"
            aria-label="Generate new password"
            className="h-11 px-3 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopy('pass', genPassword)}
            title="Copy password"
            aria-label="Copy password"
            className="h-11 px-3 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 flex items-center justify-center cursor-pointer"
          >
            {copiedKey === 'pass' ? (
              <Check className="w-4 h-4 text-emerald-500" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Strength bar */}
        <div className="grid grid-cols-4 gap-1.5 pt-1">
          {[1, 2, 3, 4].map((step) => (
            <div
              key={step}
              className={`h-1 rounded-full transition-colors ${
                step <= strength.score
                  ? strength.score >= 4
                    ? 'bg-emerald-500'
                    : strength.score === 3
                    ? 'bg-amber-500'
                    : 'bg-[#e11d48]'
                  : 'bg-zinc-200 dark:bg-zinc-800'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <div className="flex items-center gap-3 flex-1 min-w-[200px]">
          <label
            htmlFor="admin-pass-len"
            className="text-xs font-medium text-zinc-600 dark:text-zinc-400 whitespace-nowrap font-mono-num"
          >
            Length: {passLength}
          </label>
          <input
            id="admin-pass-len"
            type="range"
            min={12}
            max={28}
            value={passLength}
            onChange={(e) => {
              const nextLen = Number(e.target.value);
              setPassLength(nextLen);
              handleRegeneratePassword(nextLen, includeSymbols);
            }}
            className="flex-1 accent-[#e11d48] cursor-pointer"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeSymbols}
            onChange={(e) => {
              const nextSym = e.target.checked;
              setIncludeSymbols(nextSym);
              handleRegeneratePassword(passLength, nextSym);
            }}
            className="w-4 h-4 accent-[#e11d48] rounded"
          />
          Include symbols
        </label>
      </div>

      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800/80 rounded-xl px-3.5 py-2.5">
        Copy and save your username and password somewhere safe before clicking Save. After saving, this password is never displayed again in plaintext.
      </p>

      {credsError && (
        <div
          role="alert"
          className="rounded-lg bg-[#e11d48]/10 border border-[#e11d48]/30 px-3 py-2 text-xs font-medium text-[#e11d48]"
        >
          {credsError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => {
            setGenUsername(generateAdminUsername());
            handleRegeneratePassword();
          }}
          className="h-10 px-4 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-sm font-medium hover:bg-zinc-300/80 dark:hover:bg-zinc-700 flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Generate fresh pair
        </button>
        <button
          type="button"
          disabled={savingCreds}
          onClick={() => void handleSaveCredentials(firstRun)}
          className="h-10 px-5 rounded-xl bg-[#e11d48] text-white text-sm font-semibold hover:bg-[#be123c] disabled:opacity-60 flex items-center gap-2 cursor-pointer"
        >
          {savingCreds ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <ShieldCheck className="w-4 h-4" />
              {firstRun ? 'Save & open Admin Panel' : 'Save new credentials'}
            </>
          )}
        </button>
      </div>
    </div>
  );

  // State 1: Not signed in or not the authorized admin account
  if (!isVerifiedAdmin) {
    return (
      <div className="w-full max-w-lg mx-auto px-4 py-14 sm:py-20">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#e11d48]/12 text-[#e11d48] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50 tracking-tight">
              Admin Panel
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {user
                ? 'This account does not have administrator access. Sign in with the authorized admin Google account to manage KinoFrame.'
                : 'Sign in with the authorized administrator Google account to access the Admin Panel and manage credentials.'}
            </p>
          </div>
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signIn()}
            className="h-10 px-5 rounded-xl bg-[#e11d48] text-white text-sm font-semibold hover:bg-[#be123c] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
          >
            {signingIn ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Signing in...
              </>
            ) : (
              'Sign in with Google'
            )}
          </button>
        </div>
      </div>
    );
  }

  // State 2: Loading saved admin credential hash
  if (loadingCreds) {
    return (
      <div className="flex items-center justify-center py-28 text-zinc-500 dark:text-zinc-400 gap-2.5 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-[#e11d48]" />
        Checking Admin Panel lock...
      </div>
    );
  }

  // State 3: First-run credential setup & generator
  if (!storedCreds) {
    return (
      <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#e11d48] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50 tracking-tight">
              Admin Panel Setup
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Verified as {user?.email}
            </p>
          </div>
        </div>
        {renderGeneratorCard(true)}
      </div>
    );
  }

  // State 4: Locked — requires Admin Username & Password
  if (!unlocked) {
    return (
      <div className="w-full max-w-md mx-auto px-4 py-12 sm:py-16">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-6 sm:p-7 space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#e11d48]/12 text-[#e11d48] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50 tracking-tight">
              Unlock Admin Panel
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              Enter your admin username and password to open management tools.
            </p>
          </div>

          <form onSubmit={(e) => void handleUnlock(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-login-username"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-300"
              >
                Admin Username
              </label>
              <input
                id="admin-login-username"
                type="text"
                required
                value={loginUsername}
                onChange={(e) => {
                  setLoginUsername(e.target.value);
                  setLoginError(null);
                }}
                onPaste={(e) => {
                  const text = e.clipboardData.getData('text');
                  const parsed = parseCopiedCredentials(text);
                  if (parsed?.username || parsed?.password) {
                    e.preventDefault();
                    if (parsed.username) setLoginUsername(parsed.username);
                    if (parsed.password) setLoginPassword(parsed.password);
                    setLoginError(null);
                  }
                }}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="username"
                placeholder="kf_admin_..."
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-[#e11d48]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-login-password"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-300"
              >
                Admin Password
              </label>
              <div className="relative">
                <input
                  id="admin-login-password"
                  type={showLoginPass ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => {
                    setLoginPassword(e.target.value);
                    setLoginError(null);
                  }}
                  onPaste={(e) => {
                    const text = e.clipboardData.getData('text');
                    const parsed = parseCopiedCredentials(text);
                    if (parsed?.password) {
                      e.preventDefault();
                      if (parsed.username) setLoginUsername(parsed.username);
                      setLoginPassword(parsed.password);
                      setLoginError(null);
                    }
                  }}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="current-password"
                  placeholder="Enter admin password"
                  className="w-full h-11 pl-3.5 pr-10 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-[#e11d48]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPass((v) => !v)}
                  aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div
                role="alert"
                className="rounded-xl bg-[#e11d48]/10 border border-[#e11d48]/30 px-3.5 py-2.5 text-xs font-medium text-[#e11d48] space-y-2"
              >
                <p>{loginError}</p>
                <button
                  type="button"
                  disabled={savingCreds}
                  onClick={() => setConfirmReset(true)}
                  className="underline font-semibold hover:opacity-80 cursor-pointer"
                >
                  Forgot password? Reset &amp; generate new credentials
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="w-full h-11 rounded-xl bg-[#e11d48] text-white text-sm font-semibold hover:bg-[#be123c] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
            >
              {verifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4" />
                  Unlock Admin Panel
                </>
              )}
            </button>
          </form>

          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 text-center">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="text-xs font-medium text-zinc-500 hover:text-[#e11d48] cursor-pointer"
              >
                Forgot password? Reset credentials
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Clear saved credentials and generate a new username &amp; password?
                </p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={savingCreds}
                    onClick={() => setConfirmReset(false)}
                    className="h-8 px-3 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingCreds}
                    onClick={() => void handleResetCredentials()}
                    className="h-8 px-3 rounded-lg bg-[#e11d48] text-white text-xs font-semibold hover:bg-[#be123c] cursor-pointer"
                  >
                    Reset &amp; regenerate
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // State 5: Unlocked Admin Dashboard
  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#e11d48] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50 tracking-tight truncate">
              Admin Panel
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 truncate">
              Signed in as <span className="font-mono text-zinc-700 dark:text-zinc-300">{storedCreds.username}</span> · {user?.email}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={onOpenUpload}
            className="h-9 px-3.5 rounded-xl bg-[#e11d48] text-white text-xs font-semibold hover:bg-[#be123c] flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload video
          </button>
          <button
            type="button"
            disabled={loadingData}
            onClick={() => void loadAdminData()}
            className="h-9 px-3.5 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setUnlocked(false);
              setLoginPassword('');
              onNotify('Admin Panel locked.');
            }}
            className="h-9 px-3.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock panel
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Active Videos</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50 font-mono-num">
            {stats.totalVideos}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-num">
            {stats.uploadedCount} uploaded · {stats.catalogCount} catalog
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Deleted / Trash</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#e11d48] font-mono-num">
            {stats.deletedCount}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            Soft-deleted & restorable items
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Total Views</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50 font-mono-num">
            {formatCountCompact(stats.totalViews)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-num">
            {formatCountCompact(stats.totalLikes)} total likes
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Channels</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50 font-mono-num">
            {channelsSummary.length}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            Active creators
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-zinc-200 dark:border-zinc-800 pb-3">
        {(
          [
            { id: 'videos', label: 'Videos', icon: Film, count: stats.totalVideos },
            { id: 'reports', label: 'Reports', icon: Flag, count: openReportsCount },
            { id: 'users', label: 'Users', icon: Users, count: adminUsers.length },
            { id: 'trash', label: 'Trash', icon: Trash2, count: stats.deletedCount },
            { id: 'storage', label: 'Storage & Integrity', icon: HardDrive, count: integrityOverdue ? 1 : undefined },
            { id: 'automation', label: 'AI Automation', icon: Sparkles, count: pendingReviewCount || undefined },
            { id: 'channels', label: 'Channels', icon: Tv, count: channelsSummary.length },
            { id: 'banner', label: 'Banner', icon: Megaphone },
            { id: 'credentials', label: 'Credentials', icon: KeyRound },
          ] as { id: AdminTab; label: string; icon: typeof Film; count?: number }[]
        ).map(({ id, label, icon: Icon, count }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`h-9 px-3.5 rounded-xl text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {count !== undefined && (
                <span
                  className={`text-[11px] font-mono-num ${
                    active ? 'opacity-80' : 'text-zinc-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Videos Tab */}
      {activeTab === 'videos' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search title, channel, category, or ID"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'uploaded', label: 'Uploaded' },
                  { id: 'catalog', label: 'Catalog' },
                  { id: 'public', label: 'Public' },
                  { id: 'unlisted', label: 'Unlisted' },
                  { id: 'draft', label: 'Draft' },
                  { id: 'scheduled', label: 'Scheduled' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setVideoFilter(chip.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    videoFilter === chip.id
                      ? 'bg-[#e11d48] text-white'
                      : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {selectedVideoIds.length > 0 && (
            <div className="rounded-xl border border-[#e11d48]/40 bg-[#e11d48]/8 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                {selectedVideoIds.length} selected
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Bulk category"
                  value={bulkCategory}
                  onChange={(e) => setBulkCategory(e.target.value as Exclude<VideoCategory, 'All'>)}
                  className="h-8 px-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs"
                >
                  {editableCategories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkUpdateMeta({ category: bulkCategory })}
                  className="h-8 px-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Set category
                </button>
                <select
                  aria-label="Bulk visibility"
                  value={bulkVisibility}
                  onChange={(e) => setBulkVisibility(e.target.value as VideoVisibility)}
                  className="h-8 px-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs"
                >
                  <option value="public">Public</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="draft">Draft</option>
                </select>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkUpdateMeta({ visibility: bulkVisibility })}
                  className="h-8 px-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Set visibility
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkTrash()}
                  className="h-8 px-2.5 rounded-lg bg-[#e11d48] text-white font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Move to Trash
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedVideoIds([])}
                  className="h-8 px-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {filteredVideos.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418]">
              No videos match your filter.
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        <th className="py-3 pl-4 pr-2 w-8">
                          <input
                            type="checkbox"
                            aria-label="Select all filtered videos"
                            checked={
                              filteredVideos.length > 0 &&
                              filteredVideos.every((v) => selectedVideoIds.includes(v.id))
                            }
                            onChange={(e) =>
                              setSelectedVideoIds(
                                e.target.checked ? filteredVideos.map((v) => v.id) : []
                              )
                            }
                            className="accent-[#e11d48] cursor-pointer"
                          />
                        </th>
                        <th className="py-3 px-4 font-semibold">Video</th>
                        <th className="py-3 px-3 font-semibold">Source</th>
                        <th className="py-3 px-3 font-semibold">Category</th>
                        <th className="py-3 px-3 font-semibold">Visibility</th>
                        <th className="py-3 px-3 font-semibold">Views</th>
                        <th className="py-3 px-4 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                      {filteredVideos.map((v) => {
                        const isDbDoc = firestoreIdSet.has(v.id);
                        const busy = updatingVideoId === v.id;
                        const isSelected = selectedVideoIds.includes(v.id);
                        return (
                          <tr
                            key={v.id}
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-[#e11d48]/5'
                                : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
                            }`}
                          >
                            <td className="py-3 pl-4 pr-2 w-8">
                              <input
                                type="checkbox"
                                aria-label={`Select ${v.title}`}
                                checked={isSelected}
                                onChange={() => toggleSelectVideo(v.id)}
                                className="accent-[#e11d48] cursor-pointer"
                              />
                            </td>
                            <td className="py-3 px-4 max-w-[340px]">
                              <div className="flex items-center gap-3 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onPlayVideo(v)}
                                  className="relative w-20 aspect-video rounded-lg overflow-hidden shrink-0 bg-zinc-900 cursor-pointer"
                                >
                                  <ThumbnailArt
                                    src={v.thumbnailUrl}
                                    theme={v.thumbnailTheme}
                                    title={v.title}
                                    category={v.category}
                                  />
                                </button>
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => onPlayVideo(v)}
                                    className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#e11d48] line-clamp-1 text-left cursor-pointer"
                                  >
                                    {v.title}
                                  </button>
                                  <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                    {v.channelName} · {v.duration}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                              <div className="space-y-0.5">
                                <div>{v.isCurated ? 'Catalog' : v.storageProvider && v.storageProvider !== 'external' ? `Cloud (${v.storageProvider.toUpperCase()})` : 'Uploaded'}</div>
                                {v.uploadStatus === 'missing' && (
                                  <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">Missing</div>
                                )}
                                {v.uploadStatus === 'corrupted' && (
                                  <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">Corrupted</div>
                                )}
                                {v.uploadStatus === 'ready' && v.storageKey && (
                                  <div
                                    title={v.codecSummary || v.storageKey}
                                    className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium"
                                  >
                                    Verified
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              {isDbDoc ? (
                                <select
                                  disabled={busy}
                                  aria-label={`Category for ${v.title}`}
                                  value={v.category}
                                  onChange={(e) =>
                                    void handleInlineMetaUpdate(v, {
                                      category: e.target.value as Exclude<VideoCategory, 'All'>,
                                    })
                                  }
                                  className="h-8 px-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 cursor-pointer"
                                >
                                  {editableCategories.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-xs text-zinc-600 dark:text-zinc-300">
                                  {v.category}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {isDbDoc ? (
                                <select
                                  disabled={busy}
                                  aria-label={`Visibility for ${v.title}`}
                                  value={v.visibility}
                                  onChange={(e) =>
                                    void handleInlineMetaUpdate(v, {
                                      visibility: e.target.value as VideoVisibility,
                                    })
                                  }
                                  className="h-8 px-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 cursor-pointer capitalize"
                                >
                                  <option value="public">Public</option>
                                  <option value="unlisted">Unlisted</option>
                                  <option value="draft">Draft</option>
                                  <option value="scheduled">Scheduled</option>
                                </select>
                              ) : (
                                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium capitalize">
                                  {v.visibility}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-xs text-zinc-600 dark:text-zinc-300 font-mono-num whitespace-nowrap">
                              {formatViews(v.viewsCount).replace(' views', '')}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-2">
                                {onPinHeroVideo && v.visibility === 'public' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onPinHeroVideo(pinnedHeroVideoId === v.id ? null : v)
                                    }
                                    title={
                                      pinnedHeroVideoId === v.id
                                        ? 'Unpin from Home Hero spotlight'
                                        : 'Pin to Home Hero spotlight'
                                    }
                                    className={`h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                                      pinnedHeroVideoId === v.id
                                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                                        : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300/80 dark:hover:bg-zinc-700'
                                    }`}
                                  >
                                    <Pin className="w-3 h-3" />
                                    {pinnedHeroVideoId === v.id ? 'Pinned' : 'Pin'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onPlayVideo(v)}
                                  className="h-8 px-2.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-medium hover:bg-zinc-300/80 dark:hover:bg-zinc-700 flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  Watch
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onEditVideo(v)}
                                  className="h-8 px-2.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-medium hover:bg-zinc-300/80 dark:hover:bg-zinc-700 flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteVideo(v)}
                                  className="h-8 px-2.5 rounded-lg bg-[#e11d48]/12 text-[#e11d48] text-xs font-semibold hover:bg-[#e11d48] hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile card list */}
              <div className="md:hidden space-y-3">
                {filteredVideos.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-3 space-y-3"
                  >
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => onPlayVideo(v)}
                        className="relative w-28 aspect-video rounded-lg overflow-hidden shrink-0 bg-zinc-900 cursor-pointer"
                      >
                        <ThumbnailArt
                          src={v.thumbnailUrl}
                          theme={v.thumbnailTheme}
                          title={v.title}
                          category={v.category}
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                          {v.title}
                        </div>
                        <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {v.channelName} · {v.category}
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                          {formatViews(v.viewsCount)} · {v.isCurated ? 'Catalog' : v.visibility}
                          {v.uploadStatus === 'missing' && ' · Missing'}
                          {v.uploadStatus === 'corrupted' && ' · Corrupted'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70">
                      {onPinHeroVideo && v.visibility === 'public' && (
                        <button
                          type="button"
                          onClick={() =>
                            void onPinHeroVideo(pinnedHeroVideoId === v.id ? null : v)
                          }
                          className={`h-9 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1 cursor-pointer ${
                            pinnedHeroVideoId === v.id
                              ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                              : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                          {pinnedHeroVideoId === v.id ? 'Pinned' : 'Pin'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPlayVideo(v)}
                        className="flex-1 h-9 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Watch
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditVideo(v)}
                        className="flex-1 h-9 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteVideo(v)}
                        className="flex-1 h-9 rounded-lg bg-[#e11d48]/12 text-[#e11d48] text-xs font-semibold hover:bg-[#e11d48] hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Reports Moderation Queue Tab */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {(['open', 'reviewed', 'dismissed', 'all'] as const).map((status) => {
                const active = reportFilter === status;
                const cnt =
                  status === 'all'
                    ? reports.length
                    : reports.filter((r) => r.status === status).length;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setReportFilter(status)}
                    className={`h-8 px-3 rounded-lg text-xs font-medium capitalize cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#e11d48] text-white'
                        : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {status} ({cnt})
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={filteredReports.length === 0}
              onClick={() => {
                downloadCsv(
                  `kinoframe-reports-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['ID', 'Status', 'Type', 'Reason', 'Target Title', 'Video ID', 'Reporter', 'Details', 'Created At'],
                  filteredReports.map((r) => [
                    r.id,
                    r.status,
                    r.targetType,
                    r.reason,
                    r.targetTitle,
                    r.videoId,
                    r.reporterName,
                    r.details || '',
                    r.createdAtMs ? new Date(r.createdAtMs).toISOString() : '',
                  ])
                );
                onNotify('Exported reports CSV.');
              }}
              className="h-8 px-3 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>

          {filteredReports.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418]">
              No {reportFilter === 'all' ? '' : `${reportFilter} `}reports right now.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((rpt) => {
                const targetVideo = mergedAdminVideos.find((v) => v.id === rpt.videoId);
                const busy = busyReportId === rpt.id;
                return (
                  <div
                    key={rpt.id}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wide ${
                            rpt.status === 'open'
                              ? 'bg-[#e11d48]/15 text-[#e11d48]'
                              : rpt.status === 'reviewed'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {rpt.status}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 capitalize">
                          {rpt.targetType} · {rpt.reason}
                        </span>
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          by {rpt.reporterName} · {formatTimeAgo(rpt.createdAtMs)}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {rpt.targetTitle || rpt.videoId}
                      </div>
                      {rpt.targetSnippet && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 italic">
                          "{rpt.targetSnippet}"
                        </p>
                      )}
                      {rpt.details && (
                        <p className="text-xs text-zinc-700 dark:text-zinc-300">
                          Note: {rpt.details}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {targetVideo && (
                        <button
                          type="button"
                          onClick={() => onPlayVideo(targetVideo)}
                          className="h-8 px-2.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300 dark:hover:bg-zinc-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Open
                        </button>
                      )}
                      {rpt.status !== 'reviewed' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReportStatus(rpt.id, 'reviewed')}
                          className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Resolve
                        </button>
                      )}
                      {rpt.status !== 'dismissed' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReportStatus(rpt.id, 'dismissed')}
                          className="h-8 px-2.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Dismiss
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteReport(rpt.id)}
                        aria-label="Delete report"
                        className="h-8 w-8 rounded-lg text-zinc-400 hover:text-[#e11d48] hover:bg-[#e11d48]/10 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Users Management Tab */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearchText}
                onChange={(e) => setUserSearchText(e.target.value)}
                placeholder="Search users by name, email, or ID"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
            <button
              type="button"
              disabled={filteredUsers.length === 0}
              onClick={() => {
                downloadCsv(
                  `kinoframe-users-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['UID', 'Display Name', 'Email', 'Uploads', 'Joined At'],
                  filteredUsers.map((u) => [
                    u.uid,
                    u.displayName,
                    u.email,
                    videosByOwnerId.get(u.uid) ?? 0,
                    u.createdAtMs ? new Date(u.createdAtMs).toISOString() : '',
                  ])
                );
                onNotify('Exported users CSV.');
              }}
              className="h-9 px-3 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418]">
              {adminUsers.length === 0
                ? 'No registered user profiles loaded yet.'
                : 'No users match your search.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {filteredUsers.map((u) => {
                const uploadCount = videosByOwnerId.get(u.uid) ?? 0;
                const isAccountAdmin = u.email.toLowerCase() === 'y8243758@gmail.com';
                return (
                  <div
                    key={u.uid}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-4 flex items-start gap-3"
                  >
                    <div className="w-10 h-10 rounded-full overflow-hidden bg-[#e11d48] text-white text-sm font-bold flex items-center justify-center shrink-0">
                      {u.photoURL ? (
                        <img
                          src={u.photoURL}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        u.displayName.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {u.displayName}
                        </span>
                        {isAccountAdmin && (
                          <span className="px-1.5 py-0.5 rounded bg-[#e11d48]/15 text-[#e11d48] text-[10px] font-semibold shrink-0">
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {u.email}
                      </div>
                      <div className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                        {uploadCount} {uploadCount === 1 ? 'upload' : 'uploads'} · Joined{' '}
                        {formatTimeAgo(u.createdAtMs)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Trash / Deleted Videos Tab */}
      {activeTab === 'trash' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              Soft-delete policy is active. Moving a video to Trash hides it from viewers while preserving its database record and cloud object. Permanent deletion requires typing the exact storage key and an audit reason.
            </div>
          </div>

          {softDeletedVideos.length === 0 && catalogOnlyDeletedRecords.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418]">
              Trash is empty. No soft-deleted videos right now.
            </div>
          ) : (
            <div className="space-y-4">
              {softDeletedVideos.length > 0 && (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                  <div className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Soft-Deleted Videos ({softDeletedVideos.length})
                  </div>
                  {softDeletedVideos.map((v) => (
                    <div
                      key={v.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {v.title}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono truncate">
                          {v.storageKey ? `Key: ${v.storageKey}` : `ID: ${v.id}`}
                          {v.fileSizeBytes ? ` · ${formatBytes(v.fileSizeBytes)}` : ''}
                          {v.deletedAtMs ? ` · Trashed ${formatTimeAgo(v.deletedAtMs)}` : ''}
                        </div>
                        {v.trashReason && (
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Reason: {v.trashReason}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={restoringId === v.id}
                          onClick={() => void handleRestoreSoftDeleted(v)}
                          className="h-9 px-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {restoringId === v.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" />
                          )}
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenHardDelete(v)}
                          className="h-9 px-3.5 rounded-xl bg-rose-600/12 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-600 hover:text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete forever
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {catalogOnlyDeletedRecords.length > 0 && (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                  <div className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Hidden Catalog Items ({catalogOnlyDeletedRecords.length})
                  </div>
                  {catalogOnlyDeletedRecords.map((rec) => (
                    <div
                      key={rec.videoId}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {rec.title || rec.videoId}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                          ID: {rec.videoId} · Hidden {formatTimeAgo(rec.deletedAtMs)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={restoringId === rec.videoId}
                        onClick={() => void handleRestore(rec)}
                        className="h-9 px-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {restoringId === rec.videoId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        Restore video
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Storage & Integrity Tab */}
      {activeTab === 'storage' && (
        <div className="space-y-5">
          {/* Backend Status Card */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    storageStatus?.configured
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <HardDrive className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    Durable Cloud Object Storage
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {loadingStorage
                      ? 'Checking backend configuration...'
                      : storageStatus?.configured
                      ? `Connected to ${storageStatus.provider.toUpperCase()} bucket "${storageStatus.bucket}" (${storageStatus.region || 'default region'}).`
                      : 'Not configured yet — new cloud uploads are blocked until required environment variables are set.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={loadingStorage}
                onClick={() => void loadStorageStatus()}
                className="h-9 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingStorage ? 'animate-spin' : ''}`} />
                Refresh status
              </button>
            </div>

            {storageError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {storageError}
              </div>
            )}

            {storageStatus && !storageStatus.configured && storageStatus.missingEnvVars.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Missing server environment variables
                </div>
                <div className="font-mono text-[11px] break-all">
                  {storageStatus.missingEnvVars.join(', ')}
                </div>
              </div>
            )}

            {storageStatus && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-3">
                  <div className="text-zinc-500 dark:text-zinc-400">Provider</div>
                  <div className="mt-1 font-semibold text-zinc-900 dark:text-zinc-100 uppercase">
                    {storageStatus.provider}
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-3">
                  <div className="text-zinc-500 dark:text-zinc-400">Max Upload</div>
                  <div className="mt-1 font-semibold text-zinc-900 dark:text-zinc-100 font-mono-num">
                    {formatBytes(storageStatus.maxUploadBytes)}
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-3">
                  <div className="text-zinc-500 dark:text-zinc-400">ffmpeg</div>
                  <div
                    className={`mt-1 font-semibold ${
                      storageStatus.ffmpegAvailable
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-500'
                    }`}
                  >
                    {storageStatus.ffmpegAvailable ? 'Available' : 'Unavailable'}
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-3">
                  <div className="text-zinc-500 dark:text-zinc-400">ffprobe</div>
                  <div
                    className={`mt-1 font-semibold ${
                      storageStatus.ffprobeAvailable
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-500'
                    }`}
                  >
                    {storageStatus.ffprobeAvailable ? 'Available' : 'Unavailable'}
                  </div>
                </div>
              </div>
            )}

            {storageStatus && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                  <div className="px-3.5 py-2 bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                      Recommended Bucket CORS Policy
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyPolicy('cors', storageStatus.recommendedCorsPolicy)}
                      className="text-[11px] font-medium text-[#e11d48] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copiedPolicy === 'cors' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedPolicy === 'cors' ? 'Copied' : 'Copy JSON'}
                    </button>
                  </div>
                  <pre className="p-3 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 overflow-x-auto max-h-48 bg-white dark:bg-[#0d0d10]">
                    {JSON.stringify(storageStatus.recommendedCorsPolicy, null, 2)}
                  </pre>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                  <div className="px-3.5 py-2 bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                      Recommended Versioning & Lifecycle Policy
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyPolicy('lifecycle', storageStatus.recommendedLifecyclePolicy)
                      }
                      className="text-[11px] font-medium text-[#e11d48] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copiedPolicy === 'lifecycle' ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedPolicy === 'lifecycle' ? 'Copied' : 'Copy JSON'}
                    </button>
                  </div>
                  <pre className="p-3 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 overflow-x-auto max-h-48 bg-white dark:bg-[#0d0d10]">
                    {JSON.stringify(storageStatus.recommendedLifecyclePolicy, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>

          {/* Integrity Verification Card */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Media Integrity Verification
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Probes up to 50 active videos for existence, byte size, and HTTP Range support. Flags missing or corrupted items without deleting anything.
                </p>
              </div>
              <button
                type="button"
                disabled={checkingIntegrity}
                onClick={() => void handleRunIntegrityCheck()}
                className="h-9 px-4 rounded-xl bg-[#e11d48] hover:bg-[#be123c] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {checkingIntegrity ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                {checkingIntegrity ? 'Verifying...' : 'Run Integrity Check'}
              </button>
            </div>

            {integrityResults.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                      <th className="py-2.5 px-3 font-semibold">Video ID</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold">Size</th>
                      <th className="py-2.5 px-3 font-semibold">Range</th>
                      <th className="py-2.5 px-3 font-semibold">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                    {integrityResults.map((r) => (
                      <tr key={r.videoId}>
                        <td className="py-2 px-3 font-mono text-zinc-800 dark:text-zinc-200">
                          {r.videoId}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`font-semibold uppercase ${
                              r.status === 'ok'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : r.status === 'missing'
                                ? 'text-rose-600 dark:text-rose-400'
                                : r.status === 'corrupted'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-zinc-500'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono-num text-zinc-600 dark:text-zinc-400">
                          {r.actualSizeBytes ? formatBytes(r.actualSizeBytes) : '—'}
                        </td>
                        <td className="py-2 px-3 text-zinc-600 dark:text-zinc-400">
                          {r.acceptsRanges === true
                            ? '206 OK'
                            : r.acceptsRanges === false
                            ? 'No'
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-zinc-500 dark:text-zinc-400 max-w-xs truncate">
                          {r.error || r.contentType || 'Verified'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Media Audit Log */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Immutable Media Audit Log
              </h3>
              <div className="flex items-center gap-3">
                <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-num">
                  {auditLogs.length} entries
                </span>
                <button
                  type="button"
                  onClick={handleExportAuditLogsCsv}
                  className="h-8 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>
            {auditLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No audit events logged yet. Soft-deletes, restores, integrity flags, and permanent deletes are appended here automatically.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                      <th className="py-2.5 px-3 font-semibold">When</th>
                      <th className="py-2.5 px-3 font-semibold">Action</th>
                      <th className="py-2.5 px-3 font-semibold">Video</th>
                      <th className="py-2.5 px-3 font-semibold">Actor</th>
                      <th className="py-2.5 px-3 font-semibold">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 px-3 whitespace-nowrap text-zinc-500 dark:text-zinc-400">
                          {formatTimeAgo(log.createdAtMs)}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                          {log.action}
                        </td>
                        <td className="py-2 px-3 font-mono text-zinc-600 dark:text-zinc-400 max-w-[160px] truncate">
                          {log.videoId}
                        </td>
                        <td className="py-2 px-3 text-zinc-600 dark:text-zinc-400 max-w-[160px] truncate">
                          {log.actorEmail || log.actorId}
                        </td>
                        <td className="py-2 px-3 text-zinc-600 dark:text-zinc-300 max-w-xs truncate">
                          {log.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AI Automation, Rules, Approval Queue & Webhook Routing Tab */}
      {activeTab === 'automation' && (
        <AdminAutomationTab
          onJumpToStorage={() => setActiveTab('storage')}
          onNotify={onNotify}
          onReviewCountChange={setPendingReviewCount}
          onIntegrityOverdueChange={setIntegrityOverdue}
        />
      )}

      {/* Channels Tab */}
      {activeTab === 'channels' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {channelsSummary.map((ch) => {
            const isVerified = verifiedChannelIds?.has(ch.channelId) ?? false;
            const busy = busyChannelId === ch.channelId;
            return (
              <div
                key={ch.channelId}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-10 h-10 rounded-full text-white text-sm font-bold flex items-center justify-center shrink-0"
                    style={{ backgroundColor: ch.avatarColor }}
                  >
                    {ch.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      <span className="truncate">{ch.name}</span>
                      {isVerified && (
                        <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate font-mono-num">
                      {ch.videosCount} {ch.videosCount === 1 ? 'video' : 'videos'} ·{' '}
                      {formatCountCompact(ch.totalViews)} views
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onToggleVerifiedChannel && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleVerify(ch.channelId, ch.name)}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                        isVerified
                          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25'
                          : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300/80 dark:hover:bg-zinc-700'
                      }`}
                    >
                      <BadgeCheck className="w-3.5 h-3.5" />
                      {isVerified ? 'Verified' : 'Verify'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenChannel(ch.channelId)}
                    className="h-8 px-3 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Site Announcement Banner Tab */}
      {activeTab === 'banner' && (
        <form
          onSubmit={handleSaveBanner}
          className="max-w-2xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                Site-wide Announcement Banner
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Display a dismissible message at the top of KinoFrame for all visitors.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={bannerEnabled}
                onChange={(e) => setBannerEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#e11d48]"
              />
              Active
            </label>
          </div>

          <div>
            <label
              htmlFor="banner-message"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Announcement message
            </label>
            <textarea
              id="banner-message"
              value={bannerMessage}
              onChange={(e) => setBannerMessage(e.target.value)}
              maxLength={280}
              rows={2}
              placeholder="Weekend Premiere Marathon starts Friday at 7 PM!"
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="banner-tone"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Style
              </label>
              <select
                id="banner-tone"
                value={bannerTone}
                onChange={(e) => setBannerTone(e.target.value as AnnouncementTone)}
                className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
              >
                <option value="info">Info (Blue)</option>
                <option value="promo">Highlight (Crimson)</option>
                <option value="warn">Notice (Amber)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="banner-link-label"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Link label (optional)
              </label>
              <input
                id="banner-link-label"
                type="text"
                value={bannerLinkLabel}
                onChange={(e) => setBannerLinkLabel(e.target.value)}
                maxLength={40}
                placeholder="Learn more"
                className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="banner-link-url"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Link URL (optional)
              </label>
              <input
                id="banner-link-url"
                type="url"
                value={bannerLinkUrl}
                onChange={(e) => setBannerLinkUrl(e.target.value)}
                maxLength={2048}
                placeholder="https://..."
                className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              disabled={savingBanner}
              onClick={() => void handleClearBanner()}
              className="h-9 px-3.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#e11d48] hover:bg-[#e11d48]/10 cursor-pointer disabled:opacity-50"
            >
              Clear banner
            </button>
            <button
              type="submit"
              disabled={savingBanner}
              className="h-9 px-4 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {savingBanner && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save announcement
            </button>
          </div>
        </form>
      )}

      {/* Credentials Generator Tab */}
      {activeTab === 'credentials' && (
        <div className="space-y-5 max-w-2xl">
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Active Admin Username
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-zinc-950 dark:text-zinc-50">
                {storedCreds.username}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Updated {formatTimeAgo(storedCreds.updatedAtMs)} · Salted PBKDF2-SHA256 hash stored
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy('user', storedCreds.username)}
              className="h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy username
            </button>
          </div>

          {renderGeneratorCard(false)}
        </div>
      )}

      {/* Typed Confirmation Modal for Permanent Media Delete */}
      {hardDeleteTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => {
            if (!hardDeleting) setHardDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#16161a] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-semibold text-sm">
                <ShieldAlert className="w-4 h-4" />
                Permanently Delete Media
              </div>
              <button
                type="button"
                disabled={hardDeleting}
                onClick={() => setHardDeleteTarget(null)}
                aria-label="Close confirmation dialog"
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                This permanently removes the database record{' '}
                {hardDeleteTarget.storageKey ? 'and the cloud storage object ' : ''}
                for <span className="font-semibold text-zinc-900 dark:text-zinc-100">{hardDeleteTarget.title}</span>.
                This action is recorded in the immutable audit log and cannot be undone.
              </p>

              <div className="space-y-1.5">
                <label className="block font-medium text-zinc-700 dark:text-zinc-300">
                  Type exact confirmation key:
                </label>
                <div className="font-mono text-[11px] bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2.5 py-1.5 break-all select-all text-zinc-800 dark:text-zinc-200">
                  {hardDeleteTarget.storageKey || hardDeleteTarget.id}
                </div>
                <input
                  type="text"
                  value={confirmKeyInput}
                  onChange={(e) => setConfirmKeyInput(e.target.value)}
                  placeholder="Paste confirmation key here"
                  className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#0f0f12] border border-zinc-300 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-zinc-700 dark:text-zinc-300">
                  Audit reason (min 5 characters)
                </label>
                <input
                  type="text"
                  value={hardDeleteReason}
                  onChange={(e) => setHardDeleteReason(e.target.value)}
                  placeholder="e.g., Duplicate upload removed after creator request"
                  className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#0f0f12] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
                />
              </div>

              {hardDeleteError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
                  {hardDeleteError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={hardDeleting}
                  onClick={() => setHardDeleteTarget(null)}
                  className="h-9 px-4 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    hardDeleting ||
                    confirmKeyInput.trim() !== (hardDeleteTarget.storageKey || hardDeleteTarget.id) ||
                    hardDeleteReason.trim().length < 5
                  }
                  onClick={() => void handleConfirmHardDelete()}
                  className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                >
                  {hardDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Permanently Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
