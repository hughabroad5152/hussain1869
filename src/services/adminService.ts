import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AdminCredentialsRecord,
  AdminUserRecord,
  DeletedVideoRecord,
  MediaAuditAction,
  MediaAuditLogRecord,
  StorageProvider,
  ThumbnailTheme,
  UploadStatus,
  Video,
  VideoCategory,
  VideoVisibility,
} from '../types';
import { hardDeleteVideoDoc, writeMediaAuditLog } from './videoService';
import { confirmHardDeleteStorageObject } from './storageService';

const ADMIN_CONFIG_PATH = 'adminConfig/credentials';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapAdminVideo(data: Record<string, unknown>, id: string): Video {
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
      ? data.endScreenVideoIds.map((v) => String(v)).filter(Boolean).slice(0, 3)
      : undefined,
    clipStartSeconds:
      typeof data.clipStartSeconds === 'number' && Number.isFinite(data.clipStartSeconds)
        ? data.clipStartSeconds
        : undefined,
    clipEndSeconds:
      typeof data.clipEndSeconds === 'number' && Number.isFinite(data.clipEndSeconds)
        ? data.clipEndSeconds
        : undefined,
    introEndSeconds:
      typeof data.introEndSeconds === 'number' && Number.isFinite(data.introEndSeconds)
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

export async function fetchAdminCredentials(): Promise<AdminCredentialsRecord | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const snap = await getDoc(doc(db, 'adminConfig', 'credentials'));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (!d.username || !d.passwordHash || !d.salt || !d.iterations) return null;
    return {
      username: String(d.username),
      passwordHash: String(d.passwordHash),
      salt: String(d.salt),
      iterations: Number(d.iterations),
      updatedBy: String(d.updatedBy ?? ''),
      updatedAtMs: toMillis(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, ADMIN_CONFIG_PATH);
  }
}

export async function saveAdminCredentials(payload: {
  username: string;
  passwordHash: string;
  salt: string;
  iterations: number;
}): Promise<AdminCredentialsRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with the admin account first.');
  try {
    await setDoc(doc(db, 'adminConfig', 'credentials'), {
      username: payload.username,
      passwordHash: payload.passwordHash,
      salt: payload.salt,
      iterations: payload.iterations,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    return {
      ...payload,
      updatedBy: user.uid,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ADMIN_CONFIG_PATH);
  }
}

export async function deleteAdminCredentials(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'adminConfig', 'credentials'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, ADMIN_CONFIG_PATH);
  }
}

export async function fetchAllVideosForAdmin(): Promise<Video[]> {
  try {
    const q = query(collection(db, 'videos'), limit(120));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapAdminVideo(d.data(), d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'videos');
  }
}

export async function fetchDeletedVideoRecords(): Promise<DeletedVideoRecord[]> {
  try {
    const q = query(
      collection(db, 'deletedVideos'),
      where('status', '==', 'deleted'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          videoId: String(data.videoId ?? d.id),
          deletedBy: String(data.deletedBy ?? ''),
          title: String(data.title ?? ''),
          deletedAtMs: toMillis(data.deletedAt),
        };
      })
      .sort((a, b) => b.deletedAtMs - a.deletedAtMs);
  } catch {
    return [];
  }
}

export async function restoreDeletedVideoRecord(videoId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  try {
    await deleteDoc(doc(db, 'deletedVideos', videoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `deletedVideos/${videoId}`);
  }
}

export async function adminUpdateVideoMeta(
  videoId: string,
  updates: { visibility?: VideoVisibility; category?: Exclude<VideoCategory, 'All'> }
): Promise<void> {
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.visibility) patch.visibility = updates.visibility;
  if (updates.category) patch.category = updates.category;
  try {
    await updateDoc(doc(db, 'videos', videoId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `videos/${videoId}`);
  }
}

export async function fetchAllUsersForAdmin(): Promise<AdminUserRecord[]> {
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          displayName: String(data.displayName ?? 'Creator'),
          email: String(data.email ?? ''),
          photoURL: String(data.photoURL ?? ''),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export async function restoreSoftDeletedVideo(videoId: string, title = '', storageKey = ''): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  try {
    const videoRef = doc(db, 'videos', videoId);
    const snap = await getDoc(videoRef);
    if (snap.exists()) {
      await updateDoc(videoRef, {
        isDeleted: false,
        deletedAtMs: 0,
        deletedBy: '',
        trashReason: '',
        visibility: 'public',
        updatedAt: serverTimestamp(),
      });
    }
    await deleteDoc(doc(db, 'deletedVideos', videoId)).catch(() => {});
    await writeMediaAuditLog({
      action: 'restore',
      videoId,
      storageKey,
      reason: 'Restored from Trash by admin',
      detail: title || videoId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `videos/${videoId}`);
  }
}

export async function updateVideoIntegrityFlag(
  videoId: string,
  status: UploadStatus,
  checkedAtMs: number,
  integrityError = '',
  storageKey = ''
): Promise<void> {
  try {
    await updateDoc(doc(db, 'videos', videoId), {
      uploadStatus: status,
      lastVerifiedAtMs: Math.floor(checkedAtMs),
      integrityError: integrityError.slice(0, 400),
      updatedAt: serverTimestamp(),
    });
    await writeMediaAuditLog({
      action: status === 'ready' ? 'integrity_ok' : 'integrity_flag',
      videoId,
      storageKey,
      reason: status === 'ready' ? 'Integrity check passed' : `Flagged as ${status}`,
      detail: integrityError || 'Object metadata & byte size verified.',
    });
  } catch {
    // Non-fatal: catalog videos without Firestore docs are skipped
  }
}

export async function hardDeleteVideoFromAdmin(params: {
  video: Video;
  confirmKey: string;
  reason: string;
}): Promise<void> {
  const { video, confirmKey, reason } = params;
  if (video.storageKey) {
    await confirmHardDeleteStorageObject({
      storageKey: video.storageKey,
      confirmKey,
      posterStorageKey: video.posterStorageKey,
      reason,
    });
  }
  await hardDeleteVideoDoc(video.id);
  await writeMediaAuditLog({
    action: 'hard_delete',
    videoId: video.id,
    storageKey: video.storageKey || '',
    reason,
    detail: `Permanently removed "${video.title}" after explicit confirmation.`,
  });
}

export async function fetchMediaAuditLogs(): Promise<MediaAuditLogRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'mediaAuditLogs'), limit(120)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          action: (data.action as MediaAuditAction) ?? 'integrity_ok',
          videoId: String(data.videoId ?? ''),
          storageKey: String(data.storageKey ?? ''),
          actorId: String(data.actorId ?? ''),
          actorEmail: String(data.actorEmail ?? ''),
          reason: String(data.reason ?? ''),
          detail: String(data.detail ?? ''),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}
