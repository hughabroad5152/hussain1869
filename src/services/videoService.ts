import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampText, makeSafeId, sanitizeOptionalUrl } from '../lib/format';
import {
  ChannelSummary,
  CommunityPost,
  EqPreset,
  FeedFolder,
  MediaAuditAction,
  Playlist,
  SavedVideoItem,
  SharedPlaylist,
  StorageProvider,
  SubscriptionItem,
  ThumbnailTheme,
  UploadStatus,
  UserAudioPreferences,
  Video,
  VideoCategory,
  VideoComment,
  VideoNote,
  VideoReaction,
} from '../types';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapDocToVideo(data: Record<string, unknown>, id: string): Video {
  return {
    id,
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    category: (data.category as Exclude<VideoCategory, 'All'>) ?? 'Cinema',
    thumbnailUrl: String(data.thumbnailUrl ?? ''),
    thumbnailTheme: (data.thumbnailTheme as ThumbnailTheme) ?? 'cinema',
    videoUrl: String(data.videoUrl ?? ''),
    embedType: (data.embedType as Video['embedType']) ?? 'storyboard',
    duration: String(data.duration ?? '05:00'),
    durationSeconds: Number(data.durationSeconds ?? 300),
    viewsCount: Number(data.viewsCount ?? 0),
    likesCount: Number(data.likesCount ?? 0),
    dislikesCount: Number(data.dislikesCount ?? 0),
    commentsCount: Number(data.commentsCount ?? 0),
    channelId: String(data.channelId ?? ''),
    channelName: String(data.channelName ?? 'Creator'),
    channelHandle: String(data.channelHandle ?? '@creator'),
    channelAvatarColor: String(data.channelAvatarColor ?? '#e11d48'),
    ownerId: String(data.ownerId ?? ''),
    visibility:
      data.visibility === 'unlisted' ||
      data.visibility === 'draft' ||
      data.visibility === 'scheduled'
        ? data.visibility
        : 'public',
    pinnedCommentId:
      typeof data.pinnedCommentId === 'string' && data.pinnedCommentId
        ? data.pinnedCommentId
        : undefined,
    tags: Array.isArray(data.tags)
      ? data.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
      : undefined,
    scheduledAtMs:
      typeof data.scheduledAtMs === 'number' && data.scheduledAtMs > 0
        ? data.scheduledAtMs
        : undefined,
    endScreenVideoIds: Array.isArray(data.endScreenVideoIds)
      ? data.endScreenVideoIds.map((x) => String(x)).filter(Boolean).slice(0, 3)
      : undefined,
    clipStartSeconds:
      typeof data.clipStartSeconds === 'number' ? data.clipStartSeconds : undefined,
    clipEndSeconds:
      typeof data.clipEndSeconds === 'number' ? data.clipEndSeconds : undefined,
    introEndSeconds:
      typeof data.introEndSeconds === 'number' && data.introEndSeconds > 0
        ? data.introEndSeconds
        : undefined,
    altThumbnailUrl:
      typeof data.altThumbnailUrl === 'string' && data.altThumbnailUrl
        ? data.altThumbnailUrl
        : undefined,
    sourceVideoId:
      typeof data.sourceVideoId === 'string' && data.sourceVideoId
        ? data.sourceVideoId
        : undefined,
    isShort: typeof data.isShort === 'boolean' ? data.isShort : undefined,
    isCurated: Boolean(data.isCurated ?? false),
    createdAtMs: toMillis(data.createdAt),
    storageKey: typeof data.storageKey === 'string' && data.storageKey ? data.storageKey : undefined,
    storageBucket: typeof data.storageBucket === 'string' && data.storageBucket ? data.storageBucket : undefined,
    storageProvider:
      typeof data.storageProvider === 'string' &&
      ['s3', 'r2', 'supabase', 'gcs', 'external', 'youtube'].includes(data.storageProvider)
        ? (data.storageProvider as StorageProvider)
        : undefined,
    posterStorageKey:
      typeof data.posterStorageKey === 'string' && data.posterStorageKey
        ? data.posterStorageKey
        : undefined,
    mimeType: typeof data.mimeType === 'string' && data.mimeType ? data.mimeType : undefined,
    fileSizeBytes: typeof data.fileSizeBytes === 'number' ? data.fileSizeBytes : undefined,
    sha256: typeof data.sha256 === 'string' && data.sha256 ? data.sha256 : undefined,
    uploadStatus:
      typeof data.uploadStatus === 'string' &&
      ['pending_upload', 'processing', 'ready', 'failed', 'missing', 'corrupted'].includes(data.uploadStatus)
        ? (data.uploadStatus as UploadStatus)
        : undefined,
    backupVideoUrl:
      typeof data.backupVideoUrl === 'string' && data.backupVideoUrl
        ? data.backupVideoUrl
        : undefined,
    videoCodec: typeof data.videoCodec === 'string' && data.videoCodec ? data.videoCodec : undefined,
    audioCodec: typeof data.audioCodec === 'string' && data.audioCodec ? data.audioCodec : undefined,
    hasAudioTrack: typeof data.hasAudioTrack === 'boolean' ? data.hasAudioTrack : undefined,
    hasFastStart: typeof data.hasFastStart === 'boolean' ? data.hasFastStart : undefined,
    codecSummary:
      typeof data.codecSummary === 'string' && data.codecSummary ? data.codecSummary : undefined,
    lastVerifiedAtMs:
      typeof data.lastVerifiedAtMs === 'number' ? data.lastVerifiedAtMs : undefined,
    integrityError:
      typeof data.integrityError === 'string' && data.integrityError
        ? data.integrityError
        : undefined,
    isDeleted: typeof data.isDeleted === 'boolean' ? data.isDeleted : undefined,
    deletedAtMs: typeof data.deletedAtMs === 'number' ? data.deletedAtMs : undefined,
    deletedBy: typeof data.deletedBy === 'string' && data.deletedBy ? data.deletedBy : undefined,
    trashReason:
      typeof data.trashReason === 'string' && data.trashReason ? data.trashReason : undefined,
  };
}

function mapDocToSaved(data: Record<string, unknown>, fallbackId: string): SavedVideoItem {
  return {
    videoId: String(data.videoId ?? fallbackId),
    userId: String(data.userId ?? ''),
    title: String(data.title ?? ''),
    channelName: String(data.channelName ?? ''),
    thumbnailUrl: String(data.thumbnailUrl ?? ''),
    thumbnailTheme: (data.thumbnailTheme as ThumbnailTheme) ?? 'cinema',
    duration: String(data.duration ?? '05:00'),
    category: String(data.category ?? 'Cinema'),
    progressSeconds: typeof data.progressSeconds === 'number' ? data.progressSeconds : undefined,
    savedAtMs: toMillis(data.savedAt),
  };
}

function mapDocToSubscription(
  data: Record<string, unknown>,
  fallbackId: string
): SubscriptionItem {
  return {
    channelId: String(data.channelId ?? fallbackId),
    userId: String(data.userId ?? ''),
    channelName: String(data.channelName ?? ''),
    channelHandle: String(data.channelHandle ?? '@channel'),
    channelAvatarColor: String(data.channelAvatarColor ?? '#e11d48'),
    subscribedAtMs: toMillis(data.subscribedAt),
  };
}

export async function upsertUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clampText(user.displayName || 'Creator', 80) || 'Creator';
    const email = clampText(user.email || 'user@kinoframe.app', 254);
    const photoURL = (user.photoURL || '').slice(0, 1024);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPublicVideos(): Promise<Video[]> {
  const path = 'videos';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'public'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToVideo(d.data(), d.id))
      .filter(
        (v) =>
          !v.isDeleted &&
          v.uploadStatus !== 'pending_upload' &&
          v.uploadStatus !== 'failed'
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMyVideos(uid: string): Promise<Video[]> {
  const path = 'videos';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToVideo(d.data(), d.id));
  } catch {
    return [];
  }
}

export async function fetchVideoById(videoId: string): Promise<Video | null> {
  try {
    const snap = await getDoc(doc(db, 'videos', videoId));
    if (!snap.exists()) return null;
    return mapDocToVideo(snap.data(), snap.id);
  } catch {
    return null;
  }
}

export async function ensureVideoDocExists(video: Video): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  const ref = doc(db, 'videos', video.id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return true;
    await setDoc(ref, {
      id: video.id,
      title: clampText(video.title, 140),
      description: clampText(video.description, 3000),
      category: clampText(video.category, 40),
      thumbnailUrl: sanitizeOptionalUrl(video.thumbnailUrl),
      thumbnailTheme: clampText(video.thumbnailTheme, 40),
      videoUrl: sanitizeOptionalUrl(video.videoUrl),
      embedType: video.embedType,
      duration: clampText(video.duration, 16),
      durationSeconds: Math.max(0, Math.min(86400, Math.floor(video.durationSeconds))),
      viewsCount: Math.max(0, Math.floor(video.viewsCount)),
      likesCount: Math.max(0, Math.floor(video.likesCount)),
      commentsCount: Math.max(0, Math.floor(video.commentsCount)),
      channelId: video.channelId,
      channelName: clampText(video.channelName, 80),
      channelHandle: clampText(video.channelHandle, 50),
      channelAvatarColor: clampText(video.channelAvatarColor, 20),
      ownerId: user.uid,
      visibility: 'public',
      isCurated: video.isCurated,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `videos/${video.id}`);
  }
}

function sanitizeTags(raw?: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = clampText(String(item || '').toLowerCase().replace(/^#+/, ''), 32);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export async function writeMediaAuditLog(input: {
  action: MediaAuditAction;
  videoId: string;
  storageKey?: string;
  reason?: string;
  detail?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = makeSafeId('aud');
  try {
    await setDoc(doc(db, 'mediaAuditLogs', logId), {
      id: logId,
      action: input.action,
      videoId: input.videoId.slice(0, 128),
      storageKey: (input.storageKey || '').slice(0, 512),
      actorId: user.uid,
      actorEmail: clampText(user.email || 'unknown', 254),
      reason: clampText(input.reason || '', 300),
      detail: clampText(input.detail || '', 600),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal audit log write failure should never crash caller
  }
}

export async function publishVideo(input: {
  id?: string;
  title: string;
  description: string;
  category: Exclude<VideoCategory, 'All'>;
  thumbnailUrl: string;
  thumbnailTheme: ThumbnailTheme;
  videoUrl: string;
  embedType: Video['embedType'];
  duration: string;
  durationSeconds: number;
  visibility?: Video['visibility'];
  tags?: string[];
  scheduledAtMs?: number;
  endScreenVideoIds?: string[];
  clipStartSeconds?: number;
  clipEndSeconds?: number;
  introEndSeconds?: number;
  altThumbnailUrl?: string;
  sourceVideoId?: string;
  isShort?: boolean;
  localBlobUrl?: string;
  storageKey?: string;
  storageBucket?: string;
  storageProvider?: StorageProvider;
  posterStorageKey?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sha256?: string;
  uploadStatus?: UploadStatus;
  backupVideoUrl?: string;
  videoCodec?: string;
  audioCodec?: string;
  hasAudioTrack?: boolean;
  hasFastStart?: boolean;
  codecSummary?: string;
  lastVerifiedAtMs?: number;
}): Promise<Video> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to publish videos.');

  const id = input.id && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id) ? input.id : makeSafeId('vid');
  const channelId = `ch_${user.uid.slice(0, 20).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const channelName = clampText(user.displayName || 'Creator Studio', 80) || 'Creator Studio';
  const rawHandle = channelName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'creator';
  const channelHandle = `@${rawHandle}`;
  const channelAvatarColor = '#e11d48';
  const visibility: Video['visibility'] =
    input.visibility === 'unlisted' ||
    input.visibility === 'draft' ||
    input.visibility === 'scheduled'
      ? input.visibility
      : 'public';
  const cleanTags = sanitizeTags(input.tags);
  const cleanEndScreens = Array.isArray(input.endScreenVideoIds)
    ? input.endScreenVideoIds.filter((v) => /^[a-zA-Z0-9_-]{1,128}$/.test(v)).slice(0, 3)
    : [];
  const cleanScheduled =
    typeof input.scheduledAtMs === 'number' && input.scheduledAtMs > 0
      ? Math.floor(input.scheduledAtMs)
      : undefined;

  const resolvedProvider: StorageProvider =
    input.storageProvider ||
    (input.embedType === 'youtube' ? 'youtube' : input.videoUrl ? 'external' : 'external');

  const resolvedUploadStatus: UploadStatus = input.uploadStatus || 'ready';

  const cleanPayload: Record<string, unknown> = {
    id,
    title: clampText(input.title, 140),
    description: clampText(input.description, 3000),
    category: clampText(input.category, 40) as Exclude<VideoCategory, 'All'>,
    thumbnailUrl: sanitizeOptionalUrl(input.thumbnailUrl),
    thumbnailTheme: clampText(input.thumbnailTheme, 40) as ThumbnailTheme,
    videoUrl: sanitizeOptionalUrl(input.videoUrl),
    embedType: input.embedType,
    duration: clampText(input.duration || '03:00', 16),
    durationSeconds: Math.max(0, Math.min(86400, Math.floor(input.durationSeconds))),
    viewsCount: 1,
    likesCount: 0,
    commentsCount: 0,
    channelId,
    channelName,
    channelHandle,
    channelAvatarColor,
    ownerId: user.uid,
    visibility,
    ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
    ...(cleanScheduled ? { scheduledAtMs: cleanScheduled } : {}),
    ...(cleanEndScreens.length > 0 ? { endScreenVideoIds: cleanEndScreens } : {}),
    ...(typeof input.clipStartSeconds === 'number'
      ? { clipStartSeconds: Math.max(0, Math.min(86400, Math.floor(input.clipStartSeconds))) }
      : {}),
    ...(typeof input.clipEndSeconds === 'number'
      ? { clipEndSeconds: Math.max(0, Math.min(86400, Math.floor(input.clipEndSeconds))) }
      : {}),
    ...(typeof input.introEndSeconds === 'number' && input.introEndSeconds > 0
      ? { introEndSeconds: Math.max(0, Math.min(600, Math.floor(input.introEndSeconds))) }
      : {}),
    ...(input.altThumbnailUrl
      ? { altThumbnailUrl: sanitizeOptionalUrl(input.altThumbnailUrl) }
      : {}),
    ...(input.sourceVideoId ? { sourceVideoId: input.sourceVideoId.slice(0, 128) } : {}),
    ...(input.isShort !== undefined ? { isShort: Boolean(input.isShort) } : {}),
    ...(input.storageKey ? { storageKey: input.storageKey.slice(0, 512) } : {}),
    ...(input.storageBucket ? { storageBucket: input.storageBucket.slice(0, 128) } : {}),
    storageProvider: resolvedProvider,
    ...(input.posterStorageKey ? { posterStorageKey: input.posterStorageKey.slice(0, 512) } : {}),
    ...(input.mimeType ? { mimeType: input.mimeType.slice(0, 128) } : {}),
    ...(typeof input.fileSizeBytes === 'number' && input.fileSizeBytes >= 0
      ? { fileSizeBytes: Math.floor(input.fileSizeBytes) }
      : {}),
    ...(input.sha256 && /^[0-9a-fA-F]{64}$/.test(input.sha256)
      ? { sha256: input.sha256.toLowerCase() }
      : {}),
    uploadStatus: resolvedUploadStatus,
    ...(input.backupVideoUrl ? { backupVideoUrl: sanitizeOptionalUrl(input.backupVideoUrl) } : {}),
    ...(input.videoCodec ? { videoCodec: clampText(input.videoCodec, 64) } : {}),
    ...(input.audioCodec ? { audioCodec: clampText(input.audioCodec, 64) } : {}),
    ...(typeof input.hasAudioTrack === 'boolean' ? { hasAudioTrack: input.hasAudioTrack } : {}),
    ...(typeof input.hasFastStart === 'boolean' ? { hasFastStart: input.hasFastStart } : {}),
    ...(input.codecSummary ? { codecSummary: clampText(input.codecSummary, 200) } : {}),
    ...(typeof input.lastVerifiedAtMs === 'number' && input.lastVerifiedAtMs > 0
      ? { lastVerifiedAtMs: Math.floor(input.lastVerifiedAtMs) }
      : {}),
    isDeleted: false,
    isCurated: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'videos', id), cleanPayload);
    if (input.storageKey && resolvedUploadStatus === 'ready') {
      void writeMediaAuditLog({
        action: 'upload_ready',
        videoId: id,
        storageKey: input.storageKey,
        reason: 'Durable cloud upload verified and committed',
        detail: input.codecSummary || `${input.fileSizeBytes ?? 0} bytes`,
      });
    }
    return {
      id,
      title: String(cleanPayload.title),
      description: String(cleanPayload.description),
      category: cleanPayload.category as Exclude<VideoCategory, 'All'>,
      thumbnailUrl: String(cleanPayload.thumbnailUrl),
      thumbnailTheme: cleanPayload.thumbnailTheme as ThumbnailTheme,
      videoUrl: String(cleanPayload.videoUrl),
      embedType: input.embedType,
      duration: String(cleanPayload.duration),
      durationSeconds: Number(cleanPayload.durationSeconds),
      viewsCount: 1,
      likesCount: 0,
      commentsCount: 0,
      channelId,
      channelName,
      channelHandle,
      channelAvatarColor,
      ownerId: user.uid,
      visibility,
      tags: cleanTags,
      scheduledAtMs: cleanScheduled,
      endScreenVideoIds: cleanEndScreens,
      clipStartSeconds: input.clipStartSeconds,
      clipEndSeconds: input.clipEndSeconds,
      introEndSeconds: input.introEndSeconds,
      altThumbnailUrl: input.altThumbnailUrl ? sanitizeOptionalUrl(input.altThumbnailUrl) : undefined,
      sourceVideoId: input.sourceVideoId,
      isShort: input.isShort,
      isCurated: false,
      createdAtMs: Date.now(),
      localBlobUrl: input.localBlobUrl,
      storageKey: input.storageKey,
      storageBucket: input.storageBucket,
      storageProvider: resolvedProvider,
      posterStorageKey: input.posterStorageKey,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      sha256: input.sha256,
      uploadStatus: resolvedUploadStatus,
      backupVideoUrl: input.backupVideoUrl ? sanitizeOptionalUrl(input.backupVideoUrl) : undefined,
      videoCodec: input.videoCodec,
      audioCodec: input.audioCodec,
      hasAudioTrack: input.hasAudioTrack,
      hasFastStart: input.hasFastStart,
      codecSummary: input.codecSummary,
      lastVerifiedAtMs: input.lastVerifiedAtMs,
      isDeleted: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `videos/${id}`);
  }
}

export async function fetchDeletedVideoIds(): Promise<string[]> {
  try {
    const q = query(
      collection(db, 'deletedVideos'),
      where('status', '==', 'deleted'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch {
    return [];
  }
}

/**
 * Soft-delete / trash-only policy:
 * Moves the video into Trash by setting `isDeleted: true` and `visibility: 'draft'`
 * so neither the cloud storage object nor the database record can be accidentally wiped.
 * Permanent deletion requires explicit admin confirmation inside Admin Panel -> Trash.
 */
export async function deletePublishedVideo(
  videoId: string,
  options?: {
    title?: string;
    isCurated?: boolean;
    isAdmin?: boolean;
    storageKey?: string;
    reason?: string;
  }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to move videos to Trash.');
  }

  const videoRef = doc(db, 'videos', videoId);
  try {
    const snap = await getDoc(videoRef);
    if (snap.exists()) {
      await updateDoc(videoRef, {
        isDeleted: true,
        deletedAtMs: Date.now(),
        deletedBy: user.uid,
        trashReason: clampText(options?.reason || 'Moved to trash', 300),
        visibility: 'draft',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (!options?.isCurated || !options?.isAdmin) {
      handleFirestoreError(error, OperationType.UPDATE, `videos/${videoId}`);
    }
  }

  // Record a restorable tombstone for admin/catalog deletions so catalog items stay hidden
  if (options?.isAdmin) {
    const tombRef = doc(db, 'deletedVideos', videoId);
    try {
      const existing = await getDoc(tombRef);
      if (!existing.exists()) {
        await setDoc(tombRef, {
          videoId,
          deletedBy: user.uid,
          title: clampText(options.title || '', 140),
          status: 'deleted',
          deletedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (options.isCurated) {
        handleFirestoreError(error, OperationType.CREATE, `deletedVideos/${videoId}`);
      }
    }
  }

  await writeMediaAuditLog({
    action: 'soft_delete',
    videoId,
    storageKey: options?.storageKey || '',
    reason: options?.reason || 'Moved to trash (recoverable)',
    detail: clampText(options?.title || videoId, 200),
  });

  // Remove from current user's personal watch queues (media & DB record remain intact)
  await Promise.allSettled([
    deleteDoc(doc(db, 'users', user.uid, 'likes', videoId)),
    deleteDoc(doc(db, 'users', user.uid, 'watchLater', videoId)),
    deleteDoc(doc(db, 'users', user.uid, 'history', videoId)),
  ]);
}

export async function hardDeleteVideoDoc(videoId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');

  // Clean up subcollections before removing the document
  try {
    const [commentsSnap, reactionsSnap] = await Promise.all([
      getDocs(query(collection(db, 'videos', videoId, 'comments'), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'videos', videoId, 'reactions'), limit(100))).catch(() => null),
    ]);
    const subDeletes: Promise<void>[] = [];
    commentsSnap?.docs.forEach((d) => subDeletes.push(deleteDoc(d.ref).catch(() => {})));
    reactionsSnap?.docs.forEach((d) => subDeletes.push(deleteDoc(d.ref).catch(() => {})));
    if (subDeletes.length > 0) await Promise.allSettled(subDeletes);
  } catch {
    // Proceed to primary document delete
  }

  const videoRef = doc(db, 'videos', videoId);
  try {
    const snap = await getDoc(videoRef);
    if (snap.exists()) {
      await deleteDoc(videoRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `videos/${videoId}`);
  }
  await deleteDoc(doc(db, 'deletedVideos', videoId)).catch(() => {});
}

export async function updatePublishedVideo(
  videoId: string,
  updates: {
    title: string;
    description: string;
    category: Exclude<VideoCategory, 'All'>;
    thumbnailUrl: string;
    thumbnailTheme: ThumbnailTheme;
    videoUrl: string;
    embedType: Video['embedType'];
    duration: string;
    durationSeconds: number;
    visibility?: Video['visibility'];
    tags?: string[];
    scheduledAtMs?: number;
    endScreenVideoIds?: string[];
    introEndSeconds?: number;
    altThumbnailUrl?: string;
  }
): Promise<void> {
  const path = `videos/${videoId}`;
  const cleanTags = sanitizeTags(updates.tags);
  const cleanEndScreens = Array.isArray(updates.endScreenVideoIds)
    ? updates.endScreenVideoIds.filter((v) => /^[a-zA-Z0-9_-]{1,128}$/.test(v)).slice(0, 3)
    : [];
  const vis: Video['visibility'] =
    updates.visibility === 'unlisted' ||
    updates.visibility === 'draft' ||
    updates.visibility === 'scheduled'
      ? updates.visibility
      : 'public';
  try {
    const patch: Record<string, unknown> = {
      title: clampText(updates.title, 140),
      description: clampText(updates.description, 3000),
      category: clampText(updates.category, 40),
      thumbnailUrl: sanitizeOptionalUrl(updates.thumbnailUrl),
      thumbnailTheme: clampText(updates.thumbnailTheme, 40),
      videoUrl: sanitizeOptionalUrl(updates.videoUrl),
      embedType: updates.embedType,
      duration: clampText(updates.duration || '03:00', 16),
      durationSeconds: Math.max(0, Math.min(86400, Math.floor(updates.durationSeconds))),
      visibility: vis,
      tags: cleanTags,
      endScreenVideoIds: cleanEndScreens,
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.scheduledAtMs === 'number' && updates.scheduledAtMs > 0) {
      patch.scheduledAtMs = Math.floor(updates.scheduledAtMs);
    } else if (vis !== 'scheduled') {
      patch.scheduledAtMs = 0;
    }
    if (typeof updates.introEndSeconds === 'number') {
      patch.introEndSeconds = Math.max(0, Math.min(600, Math.floor(updates.introEndSeconds)));
    }
    if (updates.altThumbnailUrl !== undefined) {
      patch.altThumbnailUrl = sanitizeOptionalUrl(updates.altThumbnailUrl);
    }
    await updateDoc(doc(db, 'videos', videoId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setPinnedComment(
  videoId: string,
  commentId: string
): Promise<void> {
  const path = `videos/${videoId}`;
  try {
    await updateDoc(doc(db, 'videos', videoId), {
      pinnedCommentId: commentId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveChannelProfile(channel: {
  id: string;
  name: string;
  handle: string;
  avatarColor: string;
  bio: string;
  bannerStyle?: string;
  bannerUrl?: string;
  trailerVideoId?: string;
  tipUrl?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `channels/${channel.id}`;
  const ref = doc(db, 'channels', channel.id);
  const name = clampText(channel.name || 'Creator Studio', 80) || 'Creator Studio';
  const rawHandle = channel.handle.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, '');
  const handle = `@${(rawHandle || 'creator').slice(0, 48)}`;
  const avatarColor = clampText(channel.avatarColor || '#e11d48', 20);
  const bio = clampText(channel.bio || '', 500);
  const bannerStyle = clampText(channel.bannerStyle || 'ember', 40);
  const bannerUrl = sanitizeOptionalUrl(channel.bannerUrl || '');
  const trailerVideoId = (channel.trailerVideoId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const tipUrl = sanitizeOptionalUrl(channel.tipUrl || '');

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: channel.id,
        name,
        handle,
        avatarColor,
        bio,
        bannerStyle,
        bannerUrl,
        trailerVideoId,
        tipUrl,
        subscribersCount: 0,
        ownerId: user.uid,
        visibility: 'public',
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name,
        handle,
        avatarColor,
        bio,
        bannerStyle,
        bannerUrl,
        trailerVideoId,
        tipUrl,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPublicChannel(channelId: string): Promise<ChannelSummary | null> {
  try {
    const snap = await getDoc(doc(db, 'channels', channelId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: snap.id,
      name: String(d.name ?? 'Creator'),
      handle: String(d.handle ?? '@creator'),
      avatarColor: String(d.avatarColor ?? '#e11d48'),
      bio: String(d.bio ?? ''),
      bannerStyle: typeof d.bannerStyle === 'string' ? d.bannerStyle : undefined,
      bannerUrl: typeof d.bannerUrl === 'string' ? d.bannerUrl : undefined,
      trailerVideoId: typeof d.trailerVideoId === 'string' ? d.trailerVideoId : undefined,
      tipUrl: typeof d.tipUrl === 'string' ? d.tipUrl : undefined,
      subscribersCount: Number(d.subscribersCount ?? 0),
    };
  } catch {
    return null;
  }
}

export async function bulkUpdateVideos(
  videoIds: string[],
  updates: { visibility?: Video['visibility']; category?: Exclude<VideoCategory, 'All'> }
): Promise<void> {
  const user = auth.currentUser;
  if (!user || videoIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of videoIds.slice(0, 50)) {
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.visibility) patch.visibility = updates.visibility;
    if (updates.category) patch.category = updates.category;
    batch.update(doc(db, 'videos', id), patch);
  }
  await batch.commit();
}

export async function fetchVideoNotes(videoId: string): Promise<VideoNote[]> {
  const user = auth.currentUser;
  if (!user) return [];
  try {
    const q = query(
      collection(db, `users/${user.uid}/notes`),
      where('userId', '==', user.uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? user.uid),
          videoId: String(data.videoId ?? ''),
          timestampSeconds: Number(data.timestampSeconds ?? 0),
          text: String(data.text ?? ''),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .filter((n) => n.videoId === videoId)
      .sort((a, b) => a.timestampSeconds - b.timestampSeconds);
  } catch {
    return [];
  }
}

export async function addVideoNote(
  videoId: string,
  timestampSeconds: number,
  text: string
): Promise<VideoNote> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const id = makeSafeId('note');
  const cleanText = clampText(text, 500);
  const ts = Math.max(0, Math.min(86400, Math.floor(timestampSeconds)));
  const path = `users/${user.uid}/notes/${id}`;
  await setDoc(doc(db, path), {
    id,
    userId: user.uid,
    videoId,
    timestampSeconds: ts,
    text: cleanText,
    createdAt: serverTimestamp(),
  });
  return { id, userId: user.uid, videoId, timestampSeconds: ts, text: cleanText, createdAtMs: Date.now() };
}

export async function deleteVideoNote(noteId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await deleteDoc(doc(db, `users/${user.uid}/notes/${noteId}`));
}

export async function fetchChannelPosts(channelId: string): Promise<CommunityPost[]> {
  try {
    const q = query(
      collection(db, `channels/${channelId}/posts`),
      where('channelId', '==', channelId),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          channelId: String(data.channelId ?? channelId),
          authorId: String(data.authorId ?? ''),
          authorName: String(data.authorName ?? 'Creator'),
          text: String(data.text ?? ''),
          pollOptions: Array.isArray(data.pollOptions)
            ? data.pollOptions.map((o) => String(o)).filter(Boolean).slice(0, 4)
            : [],
          likesCount: Number(data.likesCount ?? 0),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export async function createChannelPost(
  channelId: string,
  text: string,
  pollOptions: string[] = []
): Promise<CommunityPost> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const id = makeSafeId('post');
  const cleanText = clampText(text, 1200);
  const cleanPoll = pollOptions.map((o) => clampText(o, 80)).filter(Boolean).slice(0, 4);
  const authorName = clampText(user.displayName || 'Creator', 80) || 'Creator';
  await setDoc(doc(db, `channels/${channelId}/posts`, id), {
    id,
    channelId,
    authorId: user.uid,
    authorName,
    text: cleanText,
    pollOptions: cleanPoll,
    likesCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return {
    id,
    channelId,
    authorId: user.uid,
    authorName,
    text: cleanText,
    pollOptions: cleanPoll,
    likesCount: 0,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function togglePostLike(
  channelId: string,
  postId: string,
  currentlyLiked: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await updateDoc(doc(db, `channels/${channelId}/posts`, postId), {
    likesCount: increment(currentlyLiked ? -1 : 1),
  });
}

export async function deleteChannelPost(channelId: string, postId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await deleteDoc(doc(db, `channels/${channelId}/posts`, postId));
}

function mapDocToPlaylist(data: Record<string, unknown>, id: string): Playlist {
  const rawIds = Array.isArray(data.videoIds) ? data.videoIds : [];
  return {
    id,
    userId: String(data.userId ?? ''),
    name: String(data.name ?? 'Playlist'),
    description: String(data.description ?? ''),
    videoIds: rawIds.map((x) => String(x)).filter(Boolean).slice(0, 100),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function fetchUserLibrary(uid: string): Promise<{
  likes: SavedVideoItem[];
  watchLater: SavedVideoItem[];
  history: SavedVideoItem[];
  subscriptions: SubscriptionItem[];
  playlists: Playlist[];
}> {
  try {
    const [likesSnap, wlSnap, histSnap, subSnap, plSnap] = await Promise.all([
      getDocs(query(collection(db, `users/${uid}/likes`), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, `users/${uid}/watchLater`), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, `users/${uid}/history`), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, `users/${uid}/subscriptions`), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, `users/${uid}/playlists`), where('userId', '==', uid), limit(50))),
    ]);

    return {
      likes: likesSnap.docs
        .map((d) => mapDocToSaved(d.data(), d.id))
        .sort((a, b) => b.savedAtMs - a.savedAtMs),
      watchLater: wlSnap.docs
        .map((d) => mapDocToSaved(d.data(), d.id))
        .sort((a, b) => b.savedAtMs - a.savedAtMs),
      history: histSnap.docs
        .map((d) => mapDocToSaved(d.data(), d.id))
        .sort((a, b) => b.savedAtMs - a.savedAtMs),
      subscriptions: subSnap.docs
        .map((d) => mapDocToSubscription(d.data(), d.id))
        .sort((a, b) => b.subscribedAtMs - a.subscribedAtMs),
      playlists: plSnap.docs
        .map((d) => mapDocToPlaylist(d.data(), d.id))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
  }
}

export async function createPlaylistDoc(name: string, description = '', initialVideoIds: string[] = []): Promise<Playlist> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const id = makeSafeId('pl');
  const cleanName = clampText(name, 80) || 'Untitled playlist';
  const cleanDesc = clampText(description, 400);
  const videoIds = initialVideoIds.filter((v) => /^[a-zA-Z0-9_-]{1,128}$/.test(v)).slice(0, 100);
  const path = `users/${user.uid}/playlists/${id}`;
  try {
    await setDoc(doc(db, path), {
      id,
      userId: user.uid,
      name: cleanName,
      description: cleanDesc,
      videoIds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      userId: user.uid,
      name: cleanName,
      description: cleanDesc,
      videoIds,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePlaylistDoc(
  playlistId: string,
  updates: { name: string; description: string; videoIds: string[] }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}/playlists/${playlistId}`;
  try {
    await updateDoc(doc(db, path), {
      name: clampText(updates.name, 80) || 'Untitled playlist',
      description: clampText(updates.description, 400),
      videoIds: updates.videoIds.filter((v) => /^[a-zA-Z0-9_-]{1,128}$/.test(v)).slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePlaylistDoc(playlistId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}/playlists/${playlistId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function mergeGuestLibraryToFirestore(
  uid: string,
  guest: {
    likes: SavedVideoItem[];
    watchLater: SavedVideoItem[];
    history: SavedVideoItem[];
    subscriptions: SubscriptionItem[];
    playlists: Playlist[];
  },
  existing: {
    likes: SavedVideoItem[];
    watchLater: SavedVideoItem[];
    history: SavedVideoItem[];
    subscriptions: SubscriptionItem[];
    playlists: Playlist[];
  }
): Promise<number> {
  const likeIds = new Set(existing.likes.map((i) => i.videoId));
  const wlIds = new Set(existing.watchLater.map((i) => i.videoId));
  const histIds = new Set(existing.history.map((i) => i.videoId));
  const subIds = new Set(existing.subscriptions.map((i) => i.channelId));
  const plNames = new Set(existing.playlists.map((p) => p.name.toLowerCase()));

  let ops = 0;
  const batch = writeBatch(db);
  const maxOps = 150;

  for (const item of guest.likes) {
    if (ops >= maxOps || likeIds.has(item.videoId)) continue;
    batch.set(doc(db, `users/${uid}/likes`, item.videoId), {
      videoId: item.videoId,
      userId: uid,
      title: clampText(item.title, 140),
      channelName: clampText(item.channelName, 80),
      thumbnailUrl: sanitizeOptionalUrl(item.thumbnailUrl),
      thumbnailTheme: clampText(item.thumbnailTheme, 40),
      duration: clampText(item.duration, 16),
      category: clampText(item.category, 40),
      savedAt: serverTimestamp(),
    });
    ops++;
  }

  for (const item of guest.watchLater) {
    if (ops >= maxOps || wlIds.has(item.videoId)) continue;
    batch.set(doc(db, `users/${uid}/watchLater`, item.videoId), {
      videoId: item.videoId,
      userId: uid,
      title: clampText(item.title, 140),
      channelName: clampText(item.channelName, 80),
      thumbnailUrl: sanitizeOptionalUrl(item.thumbnailUrl),
      thumbnailTheme: clampText(item.thumbnailTheme, 40),
      duration: clampText(item.duration, 16),
      category: clampText(item.category, 40),
      savedAt: serverTimestamp(),
    });
    ops++;
  }

  for (const item of guest.history) {
    if (ops >= maxOps || histIds.has(item.videoId)) continue;
    batch.set(doc(db, `users/${uid}/history`, item.videoId), {
      videoId: item.videoId,
      userId: uid,
      title: clampText(item.title, 140),
      channelName: clampText(item.channelName, 80),
      thumbnailUrl: sanitizeOptionalUrl(item.thumbnailUrl),
      thumbnailTheme: clampText(item.thumbnailTheme, 40),
      duration: clampText(item.duration, 16),
      category: clampText(item.category, 40),
      progressSeconds: Math.max(0, Math.min(86400, Math.floor(item.progressSeconds ?? 0))),
      savedAt: serverTimestamp(),
    });
    ops++;
  }

  for (const sub of guest.subscriptions) {
    if (ops >= maxOps || subIds.has(sub.channelId)) continue;
    batch.set(doc(db, `users/${uid}/subscriptions`, sub.channelId), {
      channelId: sub.channelId,
      userId: uid,
      channelName: clampText(sub.channelName, 80),
      channelHandle: clampText(sub.channelHandle, 50),
      channelAvatarColor: clampText(sub.channelAvatarColor, 20),
      subscribedAt: serverTimestamp(),
    });
    ops++;
  }

  for (const pl of guest.playlists) {
    if (ops >= maxOps || plNames.has(pl.name.toLowerCase())) continue;
    const id = makeSafeId('pl');
    batch.set(doc(db, `users/${uid}/playlists`, id), {
      id,
      userId: uid,
      name: clampText(pl.name, 80) || 'Untitled playlist',
      description: clampText(pl.description, 400),
      videoIds: pl.videoIds.filter((v) => /^[a-zA-Z0-9_-]{1,128}$/.test(v)).slice(0, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ops++;
  }

  if (ops > 0) {
    await batch.commit();
  }
  return ops;
}

export async function fetchUserDislikes(uid: string): Promise<SavedVideoItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, `users/${uid}/dislikes`), where('userId', '==', uid), limit(100))
    );
    return snap.docs
      .map((d) => mapDocToSaved(d.data(), d.id))
      .sort((a, b) => b.savedAtMs - a.savedAtMs);
  } catch {
    return [];
  }
}

export async function toggleLikeVideo(
  video: Video,
  currentlyLiked: boolean,
  hasFirestoreDoc: boolean,
  currentlyDisliked = false
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const likeRef = doc(db, `users/${uid}/likes`, video.id);
  const dislikeRef = doc(db, `users/${uid}/dislikes`, video.id);
  const videoRef = doc(db, 'videos', video.id);

  try {
    if (hasFirestoreDoc) {
      const batch = writeBatch(db);
      if (currentlyLiked) {
        batch.delete(likeRef);
        if (video.likesCount > 0) {
          batch.update(videoRef, { likesCount: increment(-1) });
        }
      } else {
        batch.set(likeRef, {
          videoId: video.id,
          userId: uid,
          title: clampText(video.title, 140),
          channelName: clampText(video.channelName, 80),
          thumbnailUrl: sanitizeOptionalUrl(video.thumbnailUrl),
          thumbnailTheme: clampText(video.thumbnailTheme, 40),
          duration: clampText(video.duration, 16),
          category: clampText(video.category, 40),
          savedAt: serverTimestamp(),
        });
        if (currentlyDisliked) {
          batch.delete(dislikeRef);
          const patch: Record<string, unknown> = { likesCount: increment(1) };
          if ((video.dislikesCount ?? 0) > 0) {
            patch.dislikesCount = increment(-1);
          }
          batch.update(videoRef, patch);
        } else {
          batch.update(videoRef, { likesCount: increment(1) });
        }
      }
      await batch.commit();
    } else {
      if (currentlyLiked) {
        await deleteDoc(likeRef);
      } else {
        await setDoc(likeRef, {
          videoId: video.id,
          userId: uid,
          title: clampText(video.title, 140),
          channelName: clampText(video.channelName, 80),
          thumbnailUrl: sanitizeOptionalUrl(video.thumbnailUrl),
          thumbnailTheme: clampText(video.thumbnailTheme, 40),
          duration: clampText(video.duration, 16),
          category: clampText(video.category, 40),
          savedAt: serverTimestamp(),
        });
        if (currentlyDisliked) {
          await deleteDoc(dislikeRef).catch(() => {});
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/likes/${video.id}`);
  }
}

export async function toggleDislikeVideo(
  video: Video,
  currentlyDisliked: boolean,
  hasFirestoreDoc: boolean,
  currentlyLiked = false
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const dislikeRef = doc(db, `users/${uid}/dislikes`, video.id);
  const likeRef = doc(db, `users/${uid}/likes`, video.id);
  const videoRef = doc(db, 'videos', video.id);

  try {
    if (hasFirestoreDoc) {
      const batch = writeBatch(db);
      if (currentlyDisliked) {
        batch.delete(dislikeRef);
        if ((video.dislikesCount ?? 0) > 0) {
          batch.update(videoRef, { dislikesCount: increment(-1) });
        }
      } else {
        batch.set(dislikeRef, {
          videoId: video.id,
          userId: uid,
          title: clampText(video.title, 140),
          channelName: clampText(video.channelName, 80),
          thumbnailUrl: sanitizeOptionalUrl(video.thumbnailUrl),
          thumbnailTheme: clampText(video.thumbnailTheme, 40),
          duration: clampText(video.duration, 16),
          category: clampText(video.category, 40),
          savedAt: serverTimestamp(),
        });
        if (currentlyLiked) {
          batch.delete(likeRef);
          const patch: Record<string, unknown> = { dislikesCount: increment(1) };
          if (video.likesCount > 0) {
            patch.likesCount = increment(-1);
          }
          batch.update(videoRef, patch);
        } else {
          batch.update(videoRef, { dislikesCount: increment(1) });
        }
      }
      await batch.commit();
    } else {
      if (currentlyDisliked) {
        await deleteDoc(dislikeRef);
      } else {
        await setDoc(dislikeRef, {
          videoId: video.id,
          userId: uid,
          title: clampText(video.title, 140),
          channelName: clampText(video.channelName, 80),
          thumbnailUrl: sanitizeOptionalUrl(video.thumbnailUrl),
          thumbnailTheme: clampText(video.thumbnailTheme, 40),
          duration: clampText(video.duration, 16),
          category: clampText(video.category, 40),
          savedAt: serverTimestamp(),
        });
        if (currentlyLiked) {
          await deleteDoc(likeRef).catch(() => {});
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/dislikes/${video.id}`);
  }
}

export async function toggleWatchLater(video: Video, currentlySaved: boolean): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const ref = doc(db, `users/${uid}/watchLater`, video.id);
  try {
    if (currentlySaved) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        videoId: video.id,
        userId: uid,
        title: clampText(video.title, 140),
        channelName: clampText(video.channelName, 80),
        thumbnailUrl: sanitizeOptionalUrl(video.thumbnailUrl),
        thumbnailTheme: clampText(video.thumbnailTheme, 40),
        duration: clampText(video.duration, 16),
        category: clampText(video.category, 40),
        savedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/watchLater/${video.id}`);
  }
}

export async function recordWatchHistory(
  video: Video,
  progressSeconds = 0
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const ref = doc(db, `users/${uid}/history`, video.id);
  try {
    await setDoc(ref, {
      videoId: video.id,
      userId: uid,
      title: clampText(video.title, 140),
      channelName: clampText(video.channelName, 80),
      thumbnailUrl: sanitizeOptionalUrl(video.thumbnailUrl),
      thumbnailTheme: clampText(video.thumbnailTheme, 40),
      duration: clampText(video.duration, 16),
      category: clampText(video.category, 40),
      progressSeconds: Math.max(0, Math.min(86400, Math.floor(progressSeconds))),
      savedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/history/${video.id}`);
  }
}

export async function removeHistoryItem(videoId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteDoc(doc(db, `users/${user.uid}/history`, videoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/history/${videoId}`);
  }
}

export async function toggleSubscription(
  channel: { id: string; name: string; handle: string; avatarColor: string },
  currentlySubscribed: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const ref = doc(db, `users/${uid}/subscriptions`, channel.id);
  try {
    if (currentlySubscribed) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        channelId: channel.id,
        userId: uid,
        channelName: clampText(channel.name, 80),
        channelHandle: clampText(channel.handle, 50),
        channelAvatarColor: clampText(channel.avatarColor, 20),
        subscribedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/subscriptions/${channel.id}`);
  }
}

export async function fetchComments(videoId: string): Promise<VideoComment[]> {
  const path = `videos/${videoId}/comments`;
  try {
    const q = query(
      collection(db, path),
      where('videoId', '==', videoId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        videoId: String(data.videoId ?? videoId),
        authorId: String(data.authorId ?? ''),
        authorName: String(data.authorName ?? 'Viewer'),
        authorPhoto: String(data.authorPhoto ?? ''),
        text: String(data.text ?? ''),
        likesCount: Number(data.likesCount ?? 0),
        parentCommentId: data.parentCommentId ? String(data.parentCommentId) : undefined,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch {
    // Fallback query without composite index if index not yet created
    try {
      const fallback = await getDocs(
        query(collection(db, path), where('videoId', '==', videoId), limit(100))
      );
      return fallback.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            videoId: String(data.videoId ?? videoId),
            authorId: String(data.authorId ?? ''),
            authorName: String(data.authorName ?? 'Viewer'),
            authorPhoto: String(data.authorPhoto ?? ''),
            text: String(data.text ?? ''),
            likesCount: Number(data.likesCount ?? 0),
            parentCommentId: data.parentCommentId ? String(data.parentCommentId) : undefined,
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
}

export async function postComment(
  video: Video,
  text: string,
  parentCommentId?: string
): Promise<VideoComment> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to post a comment.');
  await ensureVideoDocExists(video);

  const commentId = makeSafeId('cmt');
  const cleanText = clampText(text, 1000);
  const authorName = clampText(user.displayName || 'Viewer', 80) || 'Viewer';
  const authorPhoto = (user.photoURL || '').slice(0, 1024);
  const path = `videos/${video.id}/comments/${commentId}`;

  const payload: Record<string, unknown> = {
    id: commentId,
    videoId: video.id,
    authorId: user.uid,
    authorName,
    authorPhoto,
    text: cleanText,
    likesCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (parentCommentId) {
    payload.parentCommentId = parentCommentId;
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'videos', video.id, 'comments', commentId), payload);
    batch.update(doc(db, 'videos', video.id), {
      commentsCount: increment(1),
    });
    await batch.commit();

    return {
      id: commentId,
      videoId: video.id,
      authorId: user.uid,
      authorName,
      authorPhoto,
      text: cleanText,
      likesCount: 0,
      parentCommentId: parentCommentId || undefined,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCommentLike(
  videoId: string,
  commentId: string,
  currentlyLiked: boolean
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `videos/${videoId}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, 'videos', videoId, 'comments', commentId), {
      likesCount: increment(currentlyLiked ? -1 : 1),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCommentText(
  videoId: string,
  commentId: string,
  text: string
): Promise<void> {
  const path = `videos/${videoId}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, 'videos', videoId, 'comments', commentId), {
      text: clampText(text, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteComment(videoId: string, commentId: string): Promise<void> {
  const path = `videos/${videoId}/comments/${commentId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'videos', videoId, 'comments', commentId));
    batch.update(doc(db, 'videos', videoId), {
      commentsCount: increment(-1),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementVideoView(video: Video): Promise<void> {
  if (!auth.currentUser) return;
  try {
    const snap = await getDoc(doc(db, 'videos', video.id));
    if (!snap.exists()) return;
    await updateDoc(doc(db, 'videos', video.id), {
      viewsCount: increment(1),
    });
  } catch {
    // Non-blocking view telemetry update
  }
}

// --- Synced User Audio & Playback Preferences ---
export async function fetchUserAudioPreferences(
  uid: string
): Promise<UserAudioPreferences | null> {
  try {
    const snap = await getDoc(doc(db, `users/${uid}/preferences`, 'audio'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const validEq = new Set<EqPreset>(['flat', 'bass', 'vocal', 'cinema', 'night']);
    const eq = validEq.has(d.eqPreset as EqPreset) ? (d.eqPreset as EqPreset) : 'flat';
    return {
      volume: Math.max(0, Math.min(1, Number(d.volume ?? 0.8))),
      muted: Boolean(d.muted),
      boostPct: Math.max(100, Math.min(200, Math.round(Number(d.boostPct ?? 100)))),
      eqPreset: eq,
      ambientMode: d.ambientMode !== undefined ? Boolean(d.ambientMode) : true,
      autoplay: d.autoplay !== undefined ? Boolean(d.autoplay) : true,
      skipSeconds: [5, 10, 15, 30].includes(Number(d.skipSeconds)) ? Number(d.skipSeconds) : 10,
    };
  } catch {
    return null;
  }
}

export async function saveUserAudioPreferences(
  uid: string,
  prefs: UserAudioPreferences
): Promise<void> {
  const path = `users/${uid}/preferences/audio`;
  try {
    const validSkip = [5, 10, 15, 30].includes(Number(prefs.skipSeconds))
      ? Number(prefs.skipSeconds)
      : 10;
    await setDoc(doc(db, `users/${uid}/preferences`, 'audio'), {
      userId: uid,
      volume: Math.max(0, Math.min(1, Number(prefs.volume))),
      muted: Boolean(prefs.muted),
      boostPct: Math.max(100, Math.min(200, Math.round(Number(prefs.boostPct)))),
      eqPreset: prefs.eqPreset,
      ambientMode: Boolean(prefs.ambientMode),
      autoplay: Boolean(prefs.autoplay),
      skipSeconds: validSkip,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Timestamped Emoji Reactions ---
export async function fetchVideoReactions(videoId: string): Promise<VideoReaction[]> {
  try {
    const q = query(
      collection(db, `videos/${videoId}/reactions`),
      where('videoId', '==', videoId),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          videoId: String(data.videoId ?? videoId),
          userId: String(data.userId ?? ''),
          emoji: String(data.emoji ?? '🔥'),
          timestampSeconds: Math.max(0, Number(data.timestampSeconds ?? 0)),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => a.timestampSeconds - b.timestampSeconds);
  } catch {
    return [];
  }
}

export async function addVideoReaction(
  video: Video,
  emoji: string,
  timestampSeconds: number
): Promise<VideoReaction> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to react.');
  await ensureVideoDocExists(video);
  const id = makeSafeId('rxn');
  const cleanEmoji = clampText(emoji, 16) || '🔥';
  const ts = Math.max(0, Math.min(86400, Math.floor(timestampSeconds)));
  const path = `videos/${video.id}/reactions/${id}`;
  await setDoc(doc(db, `videos/${video.id}/reactions`, id), {
    id,
    videoId: video.id,
    userId: user.uid,
    emoji: cleanEmoji,
    timestampSeconds: ts,
    createdAt: serverTimestamp(),
  });
  return {
    id,
    videoId: video.id,
    userId: user.uid,
    emoji: cleanEmoji,
    timestampSeconds: ts,
    createdAtMs: Date.now(),
  };
}

// --- Custom Subscription Feed Folders ---
export async function fetchFeedFolders(uid: string): Promise<FeedFolder[]> {
  try {
    const q = query(
      collection(db, `users/${uid}/feedFolders`),
      where('userId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? uid),
          name: String(data.name ?? 'Folder'),
          channelIds: Array.isArray(data.channelIds)
            ? data.channelIds.map((x) => String(x)).filter(Boolean).slice(0, 100)
            : [],
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch {
    return [];
  }
}

export async function createFeedFolderDoc(
  name: string,
  channelIds: string[]
): Promise<FeedFolder> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const id = makeSafeId('fld');
  const cleanName = clampText(name, 60) || 'Folder';
  const cleanIds = channelIds.filter((c) => /^[a-zA-Z0-9_-]{1,128}$/.test(c)).slice(0, 100);
  const path = `users/${user.uid}/feedFolders/${id}`;
  await setDoc(doc(db, path), {
    id,
    userId: user.uid,
    name: cleanName,
    channelIds: cleanIds,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return {
    id,
    userId: user.uid,
    name: cleanName,
    channelIds: cleanIds,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function updateFeedFolderDoc(
  folderId: string,
  updates: { name: string; channelIds: string[] }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const cleanName = clampText(updates.name, 60) || 'Folder';
  const cleanIds = updates.channelIds.filter((c) => /^[a-zA-Z0-9_-]{1,128}$/.test(c)).slice(0, 100);
  await updateDoc(doc(db, `users/${user.uid}/feedFolders`, folderId), {
    name: cleanName,
    channelIds: cleanIds,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteFeedFolderDoc(folderId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await deleteDoc(doc(db, `users/${user.uid}/feedFolders`, folderId));
}

// --- Collaborative Shared Playlists ---
function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function mapDocToSharedPlaylist(data: Record<string, unknown>, id: string): SharedPlaylist {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    ownerName: String(data.ownerName ?? 'Creator'),
    name: String(data.name ?? 'Shared playlist'),
    description: String(data.description ?? ''),
    videoIds: Array.isArray(data.videoIds)
      ? data.videoIds.map((x) => String(x)).filter(Boolean).slice(0, 100)
      : [],
    inviteCode: String(data.inviteCode ?? ''),
    isCollaborative: Boolean(data.isCollaborative),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function publishOrSyncSharedPlaylist(
  playlist: Playlist,
  isCollaborative: boolean
): Promise<SharedPlaylist> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const ref = doc(db, 'sharedPlaylists', playlist.id);
  const existingSnap = await getDoc(ref);
  const inviteCode =
    existingSnap.exists() && typeof existingSnap.data().inviteCode === 'string'
      ? existingSnap.data().inviteCode
      : generateInviteCode();
  const cleanName = clampText(playlist.name, 80) || 'Shared playlist';
  const cleanDesc = clampText(playlist.description, 400);
  const cleanVideoIds = playlist.videoIds
    .filter((v) => /^[a-zA-Z0-9_-]{1,128}$/.test(v))
    .slice(0, 100);
  const ownerName = clampText(user.displayName || 'Creator', 80) || 'Creator';

  if (!existingSnap.exists()) {
    await setDoc(ref, {
      id: playlist.id,
      ownerId: user.uid,
      ownerName,
      name: cleanName,
      description: cleanDesc,
      videoIds: cleanVideoIds,
      inviteCode,
      isCollaborative,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(ref, {
      name: cleanName,
      description: cleanDesc,
      videoIds: cleanVideoIds,
      inviteCode,
      isCollaborative,
      updatedAt: serverTimestamp(),
    });
  }

  return {
    id: playlist.id,
    ownerId: user.uid,
    ownerName,
    name: cleanName,
    description: cleanDesc,
    videoIds: cleanVideoIds,
    inviteCode,
    isCollaborative,
    createdAtMs: playlist.createdAtMs,
    updatedAtMs: Date.now(),
  };
}

export async function fetchSharedPlaylist(playlistId: string): Promise<SharedPlaylist | null> {
  try {
    const snap = await getDoc(doc(db, 'sharedPlaylists', playlistId));
    if (!snap.exists()) return null;
    return mapDocToSharedPlaylist(snap.data(), snap.id);
  } catch {
    return null;
  }
}

export async function updateSharedPlaylistVideos(
  playlistId: string,
  inviteCode: string,
  videoIds: string[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to edit collaborative playlists.');
  const cleanVideoIds = videoIds
    .filter((v) => /^[a-zA-Z0-9_-]{1,128}$/.test(v))
    .slice(0, 100);
  const ref = doc(db, 'sharedPlaylists', playlistId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Shared playlist not found.');
  const d = snap.data();
  await updateDoc(ref, {
    id: playlistId,
    ownerId: String(d.ownerId),
    ownerName: String(d.ownerName),
    name: String(d.name),
    description: String(d.description ?? ''),
    inviteCode,
    isCollaborative: Boolean(d.isCollaborative),
    videoIds: cleanVideoIds,
    updatedAt: serverTimestamp(),
  });
}


