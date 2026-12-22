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
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampText, makeSafeId, sanitizeOptionalUrl } from '../lib/format';
import {
  AnnouncementTone,
  ChannelSupporter,
  CommunityPost,
  FeaturedHeroConfig,
  ReportReason,
  ReportRecord,
  ReportStatus,
  ReportTargetType,
  SiteAnnouncement,
  SupporterBadge,
  VerifiedChannelRecord,
} from '../types';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapDocToReport(data: Record<string, unknown>, id: string): ReportRecord {
  return {
    id,
    targetType: data.targetType === 'comment' ? 'comment' : 'video',
    targetId: String(data.targetId ?? ''),
    videoId: String(data.videoId ?? ''),
    targetTitle: String(data.targetTitle ?? ''),
    targetSnippet: String(data.targetSnippet ?? ''),
    reason: (['spam', 'harassment', 'inappropriate', 'copyright', 'misleading', 'other'].includes(
      String(data.reason)
    )
      ? String(data.reason)
      : 'other') as ReportReason,
    details: String(data.details ?? ''),
    reporterId: String(data.reporterId ?? ''),
    reporterName: String(data.reporterName ?? 'Viewer'),
    status:
      data.status === 'reviewed' || data.status === 'dismissed' ? data.status : 'open',
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function submitReport(input: {
  targetType: ReportTargetType;
  targetId: string;
  videoId: string;
  targetTitle: string;
  targetSnippet?: string;
  reason: ReportReason;
  details?: string;
}): Promise<ReportRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to submit a report.');

  const id = makeSafeId('rpt');
  const reporterName = clampText(user.displayName || 'Viewer', 80) || 'Viewer';
  const payload = {
    id,
    targetType: input.targetType,
    targetId: input.targetId.slice(0, 128),
    videoId: input.videoId.slice(0, 128),
    targetTitle: clampText(input.targetTitle, 140),
    targetSnippet: clampText(input.targetSnippet || '', 400),
    reason: input.reason,
    details: clampText(input.details || '', 500),
    reporterId: user.uid,
    reporterName,
    status: 'open' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'reports', id), payload);
    return {
      ...payload,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${id}`);
  }
}

export async function fetchReportsForAdmin(): Promise<ReportRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'reports'), limit(100)));
    return snap.docs
      .map((d) => mapDocToReport(d.data(), d.id))
      .sort((a, b) => {
        if (a.status === 'open' && b.status !== 'open') return -1;
        if (a.status !== 'open' && b.status === 'open') return 1;
        return b.createdAtMs - a.createdAtMs;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reports');
  }
}

export async function updateReportStatus(
  reportId: string,
  status: ReportStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function deleteReportRecord(reportId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reports/${reportId}`);
  }
}

export async function fetchSiteAnnouncement(): Promise<SiteAnnouncement | null> {
  try {
    const snap = await getDoc(doc(db, 'siteConfig', 'announcement'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      enabled: Boolean(data.enabled),
      message: String(data.message ?? ''),
      tone: (data.tone === 'warn' || data.tone === 'promo' ? data.tone : 'info') as AnnouncementTone,
      linkLabel: String(data.linkLabel ?? ''),
      linkUrl: sanitizeOptionalUrl(String(data.linkUrl ?? '')),
      updatedBy: String(data.updatedBy ?? ''),
      updatedAtMs: toMillis(data.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function saveSiteAnnouncement(input: {
  enabled: boolean;
  message: string;
  tone: AnnouncementTone;
  linkLabel?: string;
  linkUrl?: string;
}): Promise<SiteAnnouncement> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  const payload = {
    enabled: Boolean(input.enabled),
    message: clampText(input.message, 280),
    tone: input.tone,
    linkLabel: clampText(input.linkLabel || '', 40),
    linkUrl: sanitizeOptionalUrl(input.linkUrl || ''),
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'siteConfig', 'announcement'), payload);
    return {
      ...payload,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'siteConfig/announcement');
  }
}

export async function clearSiteAnnouncement(): Promise<void> {
  try {
    await deleteDoc(doc(db, 'siteConfig', 'announcement'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'siteConfig/announcement');
  }
}

export async function fetchVerifiedChannels(): Promise<VerifiedChannelRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'verifiedChannels'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        channelId: String(data.channelId ?? d.id),
        channelName: String(data.channelName ?? ''),
        verifiedBy: String(data.verifiedBy ?? ''),
        verifiedAtMs: toMillis(data.verifiedAt),
      };
    });
  } catch {
    return [];
  }
}

export async function setChannelVerified(
  channelId: string,
  channelName: string,
  verified: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  const ref = doc(db, 'verifiedChannels', channelId);
  try {
    if (verified) {
      await setDoc(ref, {
        channelId,
        channelName: clampText(channelName || 'Creator', 80) || 'Creator',
        verifiedBy: user.uid,
        verifiedAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `verifiedChannels/${channelId}`);
  }
}

export async function fetchRecentCommunityFeed(
  channelIds: string[]
): Promise<CommunityPost[]> {
  const targets = Array.from(new Set(channelIds.filter(Boolean))).slice(0, 8);
  if (targets.length === 0) return [];
  const results = await Promise.all(
    targets.map(async (cid) => {
      try {
        const snap = await getDocs(
          query(collection(db, `channels/${cid}/posts`), limit(3))
        );
        return snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            channelId: String(data.channelId ?? cid),
            authorId: String(data.authorId ?? ''),
            authorName: String(data.authorName ?? 'Creator'),
            text: String(data.text ?? ''),
            pollOptions: Array.isArray(data.pollOptions)
              ? data.pollOptions.map((o) => String(o))
              : undefined,
            likesCount: Number(data.likesCount ?? 0),
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          } satisfies CommunityPost;
        });
      } catch {
        return [];
      }
    })
  );
  return results
    .flat()
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 12);
}

export async function fetchFeaturedHero(): Promise<FeaturedHeroConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'siteConfig', 'featuredHero'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const videoId = String(d.videoId ?? '').trim();
    if (!videoId) return null;
    return {
      videoId,
      title: String(d.title ?? ''),
      updatedBy: String(d.updatedBy ?? ''),
      updatedAtMs: toMillis(d.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function saveFeaturedHero(
  videoId: string,
  title: string
): Promise<FeaturedHeroConfig> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  const payload = {
    videoId: videoId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
    title: clampText(title, 140),
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'siteConfig', 'featuredHero'), payload);
    return { ...payload, updatedAtMs: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'siteConfig/featuredHero');
  }
}

export async function clearFeaturedHero(): Promise<void> {
  try {
    await deleteDoc(doc(db, 'siteConfig', 'featuredHero'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'siteConfig/featuredHero');
  }
}

export async function fetchChannelSupporters(channelId: string): Promise<ChannelSupporter[]> {
  try {
    const snap = await getDocs(
      query(collection(db, `channels/${channelId}/supporters`), limit(60))
    );
    return snap.docs
      .map((d) => {
        const data = d.data();
        const rawBadge = String(data.badge ?? 'supporter');
        const badge: SupporterBadge =
          rawBadge === 'patron' || rawBadge === 'vip' ? rawBadge : 'supporter';
        return {
          id: d.id,
          channelId: String(data.channelId ?? channelId),
          userId: String(data.userId ?? ''),
          displayName: String(data.displayName ?? 'Supporter'),
          badge,
          message: String(data.message ?? ''),
          createdAtMs: toMillis(data.createdAt),
        } satisfies ChannelSupporter;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export async function createChannelSupporter(input: {
  channelId: string;
  badge: SupporterBadge;
  message: string;
}): Promise<ChannelSupporter> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to post a supporter shoutout.');
  const id = makeSafeId('sup');
  const displayName = clampText(user.displayName || 'Supporter', 80) || 'Supporter';
  const message = clampText(input.message, 240);
  if (!message) throw new Error('Please enter a short shoutout message.');
  const payload = {
    id,
    channelId: input.channelId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
    userId: user.uid,
    displayName,
    badge: input.badge,
    message,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, `channels/${payload.channelId}/supporters`, id), payload);
    return { ...payload, createdAtMs: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `channels/${payload.channelId}/supporters/${id}`);
  }
}

export async function deleteChannelSupporter(
  channelId: string,
  supporterId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, `channels/${channelId}/supporters`, supporterId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `channels/${channelId}/supporters/${supporterId}`);
  }
}
