export type VideoCategory =
  | 'All'
  | 'Trending'
  | 'Gaming'
  | 'Movies'
  | 'Shorts'
  | 'Music'
  | 'Cinema'
  | 'Travel'
  | 'Design'
  | 'Automotive'
  | 'Culinary'
  | 'Science'
  | 'Technology'
  | 'Sports';

export const VIDEO_CATEGORIES: VideoCategory[] = [
  'All',
  'Trending',
  'Gaming',
  'Movies',
  'Shorts',
  'Music',
  'Cinema',
  'Travel',
  'Design',
  'Automotive',
  'Culinary',
  'Science',
  'Technology',
  'Sports',
];

export type EmbedType = 'mp4' | 'youtube' | 'storyboard';

export type ThumbnailTheme =
  | 'photo'
  | 'cosmos'
  | 'systems'
  | 'culinary'
  | 'skate'
  | 'cinema'
  | 'midnight';

export type EqPreset = 'flat' | 'bass' | 'vocal' | 'cinema' | 'night';

export interface UserAudioPreferences {
  volume: number;
  muted: boolean;
  boostPct: number;
  eqPreset: EqPreset;
  ambientMode: boolean;
  autoplay: boolean;
  skipSeconds?: number;
}

export interface Video {
  id: string;
  title: string;
  description: string;
  category: Exclude<VideoCategory, 'All'>;
  thumbnailUrl: string;
  thumbnailTheme: ThumbnailTheme;
  videoUrl: string;
  webmUrl?: string;
  embedType: EmbedType;
  duration: string;
  durationSeconds: number;
  viewsCount: number;
  likesCount: number;
  dislikesCount?: number;
  commentsCount: number;
  channelId: string;
  channelName: string;
  channelHandle: string;
  channelAvatarColor: string;
  ownerId: string;
  visibility: VideoVisibility;
  pinnedCommentId?: string;
  tags?: string[];
  scheduledAtMs?: number;
  endScreenVideoIds?: string[];
  clipStartSeconds?: number;
  clipEndSeconds?: number;
  introEndSeconds?: number;
  altThumbnailUrl?: string;
  sourceVideoId?: string;
  isShort?: boolean;
  isCurated: boolean;
  createdAtMs: number;
  /** Optional session-only blob URL for local preview before durable cloud upload */
  localBlobUrl?: string;
  /** Durable cloud object storage metadata */
  storageKey?: string;
  storageBucket?: string;
  storageProvider?: StorageProvider;
  posterStorageKey?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sha256?: string;
  uploadStatus?: UploadStatus;
  backupVideoUrl?: string;
  /** Audio / video codec and fast-start inspection metadata */
  videoCodec?: string;
  audioCodec?: string;
  hasAudioTrack?: boolean;
  hasFastStart?: boolean;
  codecSummary?: string;
  /** Integrity verification & orphan protection */
  lastVerifiedAtMs?: number;
  integrityError?: string;
  /** Soft-delete / trash-only policy fields */
  isDeleted?: boolean;
  deletedAtMs?: number;
  deletedBy?: string;
  trashReason?: string;
}

export type StorageProvider = 's3' | 'r2' | 'supabase' | 'gcs' | 'external' | 'youtube';
export type UploadStatus =
  | 'pending_upload'
  | 'processing'
  | 'ready'
  | 'failed'
  | 'missing'
  | 'corrupted';

export type MediaAuditAction =
  | 'upload_init'
  | 'upload_ready'
  | 'upload_failed'
  | 'soft_delete'
  | 'restore'
  | 'hard_delete'
  | 'integrity_flag'
  | 'integrity_ok';

export interface MediaAuditLogRecord {
  id: string;
  action: MediaAuditAction;
  videoId: string;
  storageKey: string;
  actorId: string;
  actorEmail: string;
  reason: string;
  detail: string;
  createdAtMs: number;
}

export interface StorageBackendStatus {
  configured: boolean;
  provider: string;
  bucket: string | null;
  region: string | null;
  endpointConfigured: boolean;
  publicBaseUrlConfigured: boolean;
  missingEnvVars: string[];
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  maxUploadBytes: number;
  recommendedCorsPolicy: Record<string, unknown>;
  recommendedLifecyclePolicy: Record<string, unknown>;
}

export interface MediaIntegrityCheckResult {
  videoId: string;
  storageKey: string;
  status: 'ok' | 'missing' | 'corrupted' | 'external' | 'skipped';
  actualSizeBytes?: number;
  expectedSizeBytes?: number;
  etag?: string;
  contentType?: string;
  acceptsRanges?: boolean;
  error?: string;
  checkedAtMs: number;
}

export type ClassificationCategory =
  | 'Invoices'
  | 'Contracts'
  | 'Media'
  | 'Reports'
  | 'Personal'
  | 'Archive'
  | 'Needs_Review';

export type ClassificationJobStatus = 'auto_routed' | 'needs_review' | 'approved' | 'rejected';

export interface FileClassificationResult {
  category: ClassificationCategory;
  target_folder: string;
  new_filename: string;
  backup_required: boolean;
  notify_channels: string[];
  needs_human_approval: boolean;
  reason: string;
  confidence?: number;
  sensitivity?: 'PUBLIC' | 'INTERNAL' | 'FINANCIAL' | 'LEGAL' | 'PII';
  tags?: string[];
}

export interface FileClassificationJob {
  id: string;
  source: string;
  originalFilename: string;
  mimeType: string;
  sender: string;
  summary: string;
  sha256: string;
  category: ClassificationCategory;
  targetFolder: string;
  newFilename: string;
  backupRequired: boolean;
  backupVerified: boolean;
  notifyChannels: string[];
  needsHumanApproval: boolean;
  status: ClassificationJobStatus;
  confidence: number;
  sensitivity: 'PUBLIC' | 'INTERNAL' | 'FINANCIAL' | 'LEGAL' | 'PII';
  reason: string;
  createdBy: string;
  reviewedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type RuleMatchType = 'extension' | 'mime_prefix' | 'sender_contains' | 'keyword' | 'source';

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  matchType: RuleMatchType;
  matchValue: string;
  category: ClassificationCategory;
  targetFolder: string;
  renameTemplate: string;
  backupRequired: boolean;
  requireApproval: boolean;
  notifyChannels: string[];
  updatedBy: string;
  updatedAtMs: number;
}

export interface AutomationSettings {
  integrityReminderDays: number;
  lastIntegrityCheckMs: number;
  webhookUrl: string;
  webhookEnabled: boolean;
  autoBackupVerify: boolean;
  renameTemplate: string;
  updatedBy: string;
  updatedAtMs: number;
}

export interface GeneratedChapterItem {
  time: string;
  title: string;
}

export interface GeneratedVideoMetadata {
  title: string;
  description: string;
  category: Exclude<VideoCategory, 'All'>;
  tags: string[];
  chapters: GeneratedChapterItem[];
}

export type VideoVisibility = 'public' | 'unlisted' | 'draft' | 'scheduled';
export type DurationFilter = 'all' | 'short' | 'medium' | 'long';

export interface VideoReaction {
  id: string;
  videoId: string;
  userId: string;
  emoji: string;
  timestampSeconds: number;
  createdAtMs: number;
}

export interface WatchParty {
  id: string;
  videoId: string;
  hostId: string;
  hostName: string;
  isPlaying: boolean;
  currentTimeSeconds: number;
  updatedAtMs: number;
  createdAtMs: number;
}

export interface WatchPartyMessage {
  id: string;
  partyId: string;
  senderId: string;
  senderName: string;
  senderPhoto: string;
  text: string;
  createdAtMs: number;
}

export interface VideoComment {
  id: string;
  videoId: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  text: string;
  likesCount: number;
  parentCommentId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SavedVideoItem {
  videoId: string;
  userId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  thumbnailTheme: ThumbnailTheme;
  duration: string;
  category: string;
  progressSeconds?: number;
  savedAtMs: number;
}

export interface SubscriptionItem {
  channelId: string;
  userId: string;
  channelName: string;
  channelHandle: string;
  channelAvatarColor: string;
  subscribedAtMs: number;
}

export interface ChannelSummary {
  id: string;
  name: string;
  handle: string;
  avatarColor: string;
  bio: string;
  bannerStyle?: string;
  bannerUrl?: string;
  trailerVideoId?: string;
  tipUrl?: string;
  subscribersCount: number;
}

export interface VideoNote {
  id: string;
  userId: string;
  videoId: string;
  timestampSeconds: number;
  text: string;
  createdAtMs: number;
}

export interface CommunityPost {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  text: string;
  pollOptions?: string[];
  likesCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AppNotification {
  id: string;
  kind: 'upload' | 'post' | 'comment' | 'review' | 'integrity';
  title: string;
  subtitle: string;
  videoId?: string;
  channelId?: string;
  channelName?: string;
  avatarColor?: string;
  read?: boolean;
  createdAtMs: number;
}

export interface Playlist {
  id: string;
  userId: string;
  name: string;
  description: string;
  videoIds: string[];
  isCollaborative?: boolean;
  inviteCode?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SharedPlaylist {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  description: string;
  videoIds: string[];
  inviteCode: string;
  isCollaborative: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FeedFolder {
  id: string;
  userId: string;
  name: string;
  channelIds: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export type FeedSort = 'newest' | 'popular' | 'shortest' | 'longest';
export type CommentSort = 'top' | 'newest';
export type ReplySort = 'oldest' | 'top';
export type FeedDensity = 'grid' | 'list';

export interface DeletedVideoRecord {
  videoId: string;
  deletedBy: string;
  title: string;
  deletedAtMs: number;
}

export interface AdminUserRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdminCredentialsRecord {
  username: string;
  passwordHash: string;
  salt: string;
  iterations: number;
  updatedBy: string;
  updatedAtMs: number;
}

export type ReportTargetType = 'video' | 'comment';
export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'inappropriate'
  | 'copyright'
  | 'misleading'
  | 'other';
export type ReportStatus = 'open' | 'reviewed' | 'dismissed';

export interface ReportRecord {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  videoId: string;
  targetTitle: string;
  targetSnippet: string;
  reason: ReportReason;
  details: string;
  reporterId: string;
  reporterName: string;
  status: ReportStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export type AnnouncementTone = 'info' | 'warn' | 'promo';

export interface SiteAnnouncement {
  enabled: boolean;
  message: string;
  tone: AnnouncementTone;
  linkLabel: string;
  linkUrl: string;
  updatedBy: string;
  updatedAtMs: number;
}

export interface VerifiedChannelRecord {
  channelId: string;
  channelName: string;
  verifiedBy: string;
  verifiedAtMs: number;
}

export interface SubtitleStylePrefs {
  size: 'sm' | 'md' | 'lg' | 'xl';
  color: 'white' | 'yellow' | 'cyan';
  bg: 'dark' | 'translucent' | 'outline' | 'none';
}

export interface VideoVisualFilters {
  brightness: number; // 50 - 150
  contrast: number; // 50 - 150
}

export interface FeaturedHeroConfig {
  videoId: string;
  title: string;
  updatedBy: string;
  updatedAtMs: number;
}

export type SupporterBadge = 'supporter' | 'patron' | 'vip';

export interface ChannelSupporter {
  id: string;
  channelId: string;
  userId: string;
  displayName: string;
  badge: SupporterBadge;
  message: string;
  createdAtMs: number;
}

export interface ViewerProfile {
  id: string;
  name: string;
  avatarColor: string;
  kidMode: boolean;
  isDefault?: boolean;
  createdAtMs: number;
}

export type AppView =
  | { type: 'home' }
  | { type: 'trending' }
  | { type: 'shorts' }
  | { type: 'subscriptions' }
  | { type: 'playlists'; playlistId?: string; invite?: string }
  | { type: 'history' }
  | { type: 'liked' }
  | { type: 'watchLater' }
  | { type: 'uploads' }
  | { type: 'stats' }
  | { type: 'studio' }
  | { type: 'admin' }
  | { type: 'watch'; videoId: string; playlistId?: string; partyId?: string }
  | { type: 'channel'; channelId: string };
