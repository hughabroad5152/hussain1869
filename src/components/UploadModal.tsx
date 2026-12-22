import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CloudUpload,
  Download,
  Film,
  FolderGit2,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { parseTagsInput } from '../lib/banners';
import { extractYouTubeId, formatClock, makeSafeId, parseDurationToSeconds } from '../lib/format';
import {
  dataUrlToBlob,
  formatBytes,
  inspectLocalVideoFile,
  LocalVideoInspection,
} from '../lib/mediaInspection';
import {
  classifyFileEventWithAi,
  generateUploadMetadataWithAi,
} from '../services/aiService';
import {
  createClassificationJob,
  fetchAutomationRules,
  findDuplicateVideoCandidate,
} from '../services/automationService';
import {
  fetchStorageStatus,
  UploadProgressMetrics,
  uploadVideoToDurableStorage,
} from '../services/storageService';
import { DriveVideoFile } from '../services/workspaceService';
import {
  FileClassificationResult,
  StorageBackendStatus,
  StorageProvider,
  ThumbnailTheme,
  UploadStatus,
  VIDEO_CATEGORIES,
  Video,
  VideoCategory,
  VideoVisibility,
} from '../types';
import { DrivePickerModal } from './DrivePickerModal';
import { useAuth } from './FirebaseProvider';

interface UploadModalProps {
  allVideos?: Video[];
  onOpenExistingVideo?: (video: Video) => void;
  onClose: () => void;
  onPublish: (input: {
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
    visibility: VideoVisibility;
    tags?: string[];
    scheduledAtMs?: number;
    endScreenVideoIds?: string[];
    introEndSeconds?: number;
    altThumbnailUrl?: string;
    localBlobUrl?: string;
    localThumbDataUrl?: string;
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
  }) => Promise<void>;
}

function defaultScheduleInput(): string {
  const d = new Date(Date.now() + 24 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const THEMES: { id: ThumbnailTheme; label: string; swatch: string }[] = [
  { id: 'cinema', label: 'Cinema', swatch: 'bg-zinc-900' },
  { id: 'cosmos', label: 'Cosmos', swatch: 'bg-blue-900' },
  { id: 'systems', label: 'Systems', swatch: 'bg-emerald-900' },
  { id: 'culinary', label: 'Amber', swatch: 'bg-amber-800' },
  { id: 'skate', label: 'Crimson', swatch: 'bg-rose-900' },
  { id: 'midnight', label: 'Violet', swatch: 'bg-violet-900' },
];

export function UploadModal({ allVideos = [], onOpenExistingVideo, onClose, onPublish }: UploadModalProps) {
  const { user, signIn } = useAuth();
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [sourceMode, setSourceMode] = useState<'url' | 'file'>('url');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Exclude<VideoCategory, 'All'>>('Cinema');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [altThumbnailUrl, setAltThumbnailUrl] = useState('');
  const [introEndSeconds, setIntroEndSeconds] = useState('');
  const [thumbnailTheme, setThumbnailTheme] = useState<ThumbnailTheme>('cinema');
  const [duration, setDuration] = useState('04:30');
  const [visibility, setVisibility] = useState<VideoVisibility>('public');
  const [scheduledAt, setScheduledAt] = useState<string>(() => defaultScheduleInput());
  const [endScreenIds, setEndScreenIds] = useState<string[]>([]);
  const [tagsInput, setTagsInput] = useState('');
  const [driveOpen, setDriveOpen] = useState(false);

  // Durable cloud upload state
  const [storageStatus, setStorageStatus] = useState<StorageBackendStatus | null>(null);
  const [storageStatusLoading, setStorageStatusLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localFileName, setLocalFileName] = useState('');
  const [localBlobUrl, setLocalBlobUrl] = useState<string | undefined>(undefined);
  const [localPreviewError, setLocalPreviewError] = useState<string | null>(null);
  const [capturedFrameUrl, setCapturedFrameUrl] = useState<string | null>(null);
  const [inspectingFile, setInspectingFile] = useState(false);
  const [inspectionNote, setInspectionNote] = useState('');
  const [inspection, setInspection] = useState<LocalVideoInspection | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadMetrics, setUploadMetrics] = useState<UploadProgressMetrics | null>(null);
  const [uploadFailed, setUploadFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [folderVideos, setFolderVideos] = useState<File[]>([]);
  const [supportsFolderPick, setSupportsFolderPick] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [duplicateMatch, setDuplicateMatch] = useState<{
    video: Video;
    matchType: 'sha256' | 'size_and_name';
  } | null>(null);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [routePreview, setRoutePreview] = useState<
    (FileClassificationResult & { matched_rule?: string | null }) | null
  >(null);
  const localBlobUrlRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    localBlobUrlRef.current = localBlobUrl;
  }, [localBlobUrl]);

  useEffect(() => {
    let active = true;
    setStorageStatusLoading(true);
    fetchStorageStatus()
      .then((status) => {
        if (active) setStorageStatus(status);
      })
      .catch(() => {
        if (active) {
          setStorageStatus({
            configured: false,
            provider: 'unconfigured',
            bucket: null,
            region: null,
            endpointConfigured: false,
            publicBaseUrlConfigured: false,
            missingEnvVars: ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_ENDPOINT'],
            ffmpegAvailable: false,
            ffprobeAvailable: false,
            maxUploadBytes: 500 * 1024 * 1024,
            recommendedCorsPolicy: {},
            recommendedLifecyclePolicy: {},
          });
        }
      })
      .finally(() => {
        if (active) setStorageStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const probe = document.createElement('input');
    setSupportsFolderPick('webkitdirectory' in probe);
    return () => {
      uploadAbortRef.current?.abort();
      if (localBlobUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(localBlobUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !driveOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, submitting, driveOpen]);

  const endScreenCandidates = allVideos.filter((v) => v.visibility === 'public' && !v.isDeleted).slice(0, 20);

  const toggleEndScreen = (id: string) => {
    setEndScreenIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const handleSelectDriveFile = (file: DriveVideoFile) => {
    setDriveOpen(false);
    setSourceMode('url');
    const chosenUrl = file.webContentLink || file.webViewLink || '';
    setVideoUrl(chosenUrl);
    if (file.thumbnailLink && !thumbnailUrl) {
      setThumbnailUrl(file.thumbnailLink);
    }
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120));
    }
    setError('');
  };

  const selectableCategories = VIDEO_CATEGORIES.filter(
    (c): c is Exclude<VideoCategory, 'All'> => c !== 'All' && c !== 'Trending'
  );

  const ALLOWED_VIDEO_EXT_RE = /\.(mp4|mov|mkv|webm|avi|m4v)$/i;
  const ALLOWED_VIDEO_MIMES = new Set([
    'video/mp4',
    'video/quicktime',
    'video/x-matroska',
    'video/webm',
    'video/x-msvideo',
    'video/avi',
    'video/x-m4v',
  ]);

  const isSupportedVideoFile = (file: File): boolean => {
    const mimeOk = file.type ? ALLOWED_VIDEO_MIMES.has(file.type.toLowerCase()) || file.type.startsWith('video/') : false;
    const extOk = ALLOWED_VIDEO_EXT_RE.test(file.name);
    return extOk || mimeOk;
  };

  const handleFolderPick = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const videos = Array.from(fileList).filter((f) => isSupportedVideoFile(f));
    if (videos.length === 0) {
      setFolderVideos([]);
      setError('No supported video files (MP4, MOV, MKV, WebM, AVI) were found in that folder.');
      return;
    }
    setError('');
    setFolderVideos(videos.slice(0, 50));
    void handleFilePick(videos[0]);
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (submitting) return;
    const files = Array.from(e.dataTransfer.files || []).filter((f) => isSupportedVideoFile(f));
    if (files.length === 0) {
      setError('Unsupported file type. Please drop MP4, MOV, MKV, WebM, or AVI video files.');
      return;
    }
    if (files.length > 1) {
      setFolderVideos(files.slice(0, 50));
    }
    void handleFilePick(files[0]);
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    if (!isSupportedVideoFile(file)) {
      setError('Please choose a valid video file (MP4, MOV, MKV, WebM, or AVI).');
      return;
    }
    if (storageStatus?.maxUploadBytes && file.size > storageStatus.maxUploadBytes) {
      setError(
        `File exceeds maximum allowed size of ${formatBytes(storageStatus.maxUploadBytes)}.`
      );
      return;
    }
    setError('');
    setUploadFailed(false);
    setUploadMetrics(null);
    setLocalPreviewError(null);
    setSelectedFile(file);
    setLocalFileName(file.name);
    setCapturedFrameUrl(null);
    setInspection(null);
    setDuplicateMatch(null);
    setRoutePreview(null);
    setAiError(null);
    setAiMessage(null);
    setUploadPct(0);
    setUploadStage('');
    if (localBlobUrlRef.current?.startsWith('blob:')) {
      URL.revokeObjectURL(localBlobUrlRef.current);
    }
    const blob = URL.createObjectURL(file);
    localBlobUrlRef.current = blob;
    setLocalBlobUrl(blob);
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120));
    }

    setInspectingFile(true);
    setInspectionNote('Analyzing container, codecs, and audio track...');
    try {
      const result = await inspectLocalVideoFile(file, (note) => setInspectionNote(note));
      setInspection(result);
      const dup = findDuplicateVideoCandidate(allVideos, {
        sha256: result.sha256,
        fileSizeBytes: file.size,
        filename: file.name,
      });
      setDuplicateMatch(dup);
    } catch {
      setInspection(null);
      const dup = findDuplicateVideoCandidate(allVideos, {
        fileSizeBytes: file.size,
        filename: file.name,
      });
      setDuplicateMatch(dup);
    } finally {
      setInspectingFile(false);
      setInspectionNote('');
    }
  };

  const handleAiAutoFill = async () => {
    setAiError(null);
    setAiMessage(null);
    if (!user) {
      await signIn();
      return;
    }
    const hint = title.trim() || localFileName || '';
    if (!hint && !description.trim()) {
      setAiError('Select a file or type a quick title idea first so AI can draft metadata and chapters.');
      return;
    }
    setAiGenerating(true);
    try {
      const result = await generateUploadMetadataWithAi({
        filename: localFileName,
        titleHint: title.trim(),
        notes: description.trim(),
        durationSeconds: parseDurationToSeconds(duration),
        categoryHint: category,
      });
      setTitle(result.title);
      const chapterBlock =
        result.chapters.length > 0
          ? `\n\nChapters\n${result.chapters.map((c) => `${c.time} ${c.title}`).join('\n')}`
          : '';
      setDescription(`${result.description}${chapterBlock}`.trim().slice(0, 3000));
      setCategory(result.category);
      if (result.tags.length > 0) setTagsInput(result.tags.join(', '));
      setAiMessage(
        `AI filled title, description, ${result.tags.length} tags, and ${result.chapters.length} clickable chapters.`
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI auto-fill failed.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handlePreviewRouting = async () => {
    setAiError(null);
    if (!user) {
      await signIn();
      return;
    }
    const targetName = localFileName || (title.trim() ? `${title.trim().replace(/\s+/g, '-')}.mp4` : '');
    if (!targetName) {
      setAiError('Pick a file or enter a title first to preview automated routing.');
      return;
    }
    setClassifying(true);
    try {
      const enabledRules = await fetchAutomationRules(true).catch(() => []);
      const result = await classifyFileEventWithAi({
        source: sourceMode === 'file' ? 'local_upload' : 'url_import',
        filename: targetName,
        mime_type: selectedFile?.type || 'video/mp4',
        sender: user.email || user.displayName || 'creator',
        summary: `${title.trim()} ${description.trim().slice(0, 300)}`.trim(),
        rules: enabledRules,
      });
      setRoutePreview(result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Could not classify upload routing.');
    } finally {
      setClassifying(false);
    }
  };

  const handleCaptureFrame = (silent = false) => {
    const el = previewVideoRef.current;
    if (!el || el.videoWidth === 0) {
      if (!silent) {
        setError('Play or scrub the video preview first, then capture a frame.');
      }
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(960, el.videoWidth);
      canvas.height = Math.round((canvas.width / el.videoWidth) * el.videoHeight);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
      setCapturedFrameUrl(dataUrl);
      if (!silent) setError('');
    } catch {
      if (!silent) {
        setError('Could not capture frame (cross-origin video may block canvas capture).');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!user) {
      await signIn();
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Please enter a video title.');
      return;
    }

    const cleanThumb = thumbnailUrl.trim();
    if (
      cleanThumb &&
      !cleanThumb.startsWith('https://') &&
      !cleanThumb.startsWith('http://')
    ) {
      setError('Thumbnail URL must start with https:// or http://.');
      return;
    }

    const cleanAltThumb = altThumbnailUrl.trim();
    if (
      cleanAltThumb &&
      !cleanAltThumb.startsWith('https://') &&
      !cleanAltThumb.startsWith('http://')
    ) {
      setError('Thumbnail B URL must start with https:// or http://.');
      return;
    }

    let scheduledAtMs: number | undefined;
    if (visibility === 'scheduled') {
      const parsed = scheduledAt ? new Date(scheduledAt).getTime() : NaN;
      if (!Number.isFinite(parsed)) {
        setError('Please pick a valid scheduled publish date and time.');
        return;
      }
      scheduledAtMs = parsed;
    }

    if (sourceMode === 'file') {
      if (!selectedFile) {
        setError('Please select a video file to upload.');
        return;
      }
      if (!storageStatus?.configured) {
        const missing = storageStatus?.missingEnvVars?.join(', ') || 'S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_ENDPOINT';
        setError(
          `Direct file uploads are blocked because durable cloud storage is not configured (${missing}). Configure these server environment variables so uploaded videos never disappear, or publish using an HTTPS / YouTube URL.`
        );
        return;
      }

      const preAllocatedVideoId = makeSafeId('vid');
      const abortController = new AbortController();
      uploadAbortRef.current = abortController;
      setSubmitting(true);
      setUploadFailed(false);
      setUploadMetrics(null);
      setUploadPct(1);
      setUploadStage('Preparing verified cloud upload...');

      try {
        const posterBlob = capturedFrameUrl ? await dataUrlToBlob(capturedFrameUrl) : null;
        const verified = await uploadVideoToDurableStorage({
          videoId: preAllocatedVideoId,
          file: selectedFile,
          sha256: inspection?.sha256 || '',
          posterBlob,
          signal: abortController.signal,
          onProgress: (pct, stage, metrics) => {
            setUploadPct(pct);
            setUploadStage(stage);
            if (metrics) setUploadMetrics(metrics);
          },
        });

        await onPublish({
          id: preAllocatedVideoId,
          title: cleanTitle,
          description: description.trim(),
          category,
          thumbnailUrl: cleanThumb || verified.posterUrl || '',
          thumbnailTheme: cleanThumb || verified.posterUrl ? 'photo' : thumbnailTheme,
          videoUrl: verified.playbackUrl,
          embedType: 'mp4',
          duration: duration.trim() || '04:30',
          durationSeconds: parseDurationToSeconds(duration),
          visibility,
          tags: parseTagsInput(tagsInput),
          scheduledAtMs,
          endScreenVideoIds: endScreenIds.length > 0 ? endScreenIds : undefined,
          introEndSeconds: Math.max(0, Math.min(600, Math.floor(Number(introEndSeconds) || 0))) || undefined,
          altThumbnailUrl: cleanAltThumb || undefined,
          storageKey: verified.storageKey,
          storageBucket: verified.bucket,
          storageProvider: verified.provider,
          posterStorageKey: verified.posterStorageKey || undefined,
          mimeType: verified.mimeType,
          fileSizeBytes: verified.fileSizeBytes,
          sha256: verified.sha256 || undefined,
          uploadStatus: 'ready',
          backupVideoUrl: verified.backupVideoUrl || undefined,
          videoCodec: verified.videoCodec || undefined,
          audioCodec: verified.audioCodec || undefined,
          hasAudioTrack: verified.hasAudioTrack ?? undefined,
          hasFastStart: verified.hasFastStart ?? undefined,
          codecSummary: verified.codecSummary || undefined,
          lastVerifiedAtMs: verified.verifiedAtMs,
        });

        if (routePreview) {
          void createClassificationJob({
            source: 'local_upload',
            originalFilename: localFileName || cleanTitle,
            mimeType: verified.mimeType,
            sender: user.email || user.displayName || 'creator',
            summary: `${cleanTitle} — ${description.trim().slice(0, 240)}`,
            sha256: verified.sha256 || '',
            category: routePreview.category,
            targetFolder: routePreview.target_folder,
            newFilename: routePreview.new_filename,
            backupRequired: routePreview.backup_required,
            backupVerified: Boolean(verified.backupVideoUrl),
            notifyChannels: routePreview.notify_channels,
            needsHumanApproval: routePreview.needs_human_approval,
            confidence: routePreview.confidence,
            sensitivity: routePreview.sensitivity,
            reason: routePreview.reason,
          }).catch(() => {});
        }
        onClose();
      } catch (err) {
        const msg =
          err instanceof Error && err.message && err.message.length < 280
            ? err.message
            : 'Cloud upload failed. Video was not published so no broken record was created.';
        setUploadFailed(true);
        setError(msg);
      } finally {
        uploadAbortRef.current = null;
        setSubmitting(false);
      }
      return;
    }

    // URL / YouTube mode
    let embedType: Video['embedType'] = 'storyboard';
    let finalVideoUrl = '';
    const trimmedUrl = videoUrl.trim();
    if (trimmedUrl) {
      const ytId = extractYouTubeId(trimmedUrl);
      if (ytId) {
        embedType = 'youtube';
        finalVideoUrl = `https://www.youtube.com/watch?v=${ytId}`;
      } else if (trimmedUrl.startsWith('https://') || trimmedUrl.startsWith('http://')) {
        embedType = 'mp4';
        finalVideoUrl = trimmedUrl;
      } else {
        setError('Video URL must start with https:// or http:// (or be a valid YouTube link).');
        return;
      }
    }

    setSubmitting(true);
    try {
      await onPublish({
        title: cleanTitle,
        description: description.trim(),
        category,
        thumbnailUrl: cleanThumb,
        thumbnailTheme: cleanThumb ? 'photo' : thumbnailTheme,
        videoUrl: finalVideoUrl,
        embedType,
        duration: duration.trim() || '04:30',
        durationSeconds: parseDurationToSeconds(duration),
        visibility,
        tags: parseTagsInput(tagsInput),
        scheduledAtMs,
        endScreenVideoIds: endScreenIds.length > 0 ? endScreenIds : undefined,
        introEndSeconds: Math.max(0, Math.min(600, Math.floor(Number(introEndSeconds) || 0))) || undefined,
        altThumbnailUrl: cleanAltThumb || undefined,
        storageProvider: embedType === 'youtube' ? 'youtube' : 'external',
        uploadStatus: 'ready',
      });
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error && err.message && err.message.length < 180
          ? err.message
          : 'Could not publish video. Please verify your connection and try again.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      onClick={() => {
        if (!submitting && !driveOpen) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white dark:bg-[#141418] border-b border-zinc-200 dark:border-zinc-800">
          <h2
            id="upload-dialog-title"
            className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50"
          >
            Publish a video
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Source mode switch */}
          <div className="flex gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setSourceMode('url')}
              className={`flex-1 py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                sourceMode === 'url'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Video or YouTube URL
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('file')}
              className={`flex-1 py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                sourceMode === 'file'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Cloud Upload
            </button>
            <button
              type="button"
              onClick={() => setDriveOpen(true)}
              className="flex-1 py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-white/60 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5 text-[#e11d48]" />
              Google Drive
            </button>
          </div>

          {sourceMode === 'url' ? (
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Video URL (MP4, WebM, or YouTube link — optional)
              </label>
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://.../video.mp4"
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {/* Storage backend configuration status */}
              {storageStatusLoading ? (
                <div className="flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 px-3.5 py-2.5 text-xs text-zinc-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e11d48]" />
                  Checking durable cloud object storage...
                </div>
              ) : storageStatus?.configured ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <div className="min-w-0">
                    <div className="font-semibold">
                      Durable storage ready ({storageStatus.provider.toUpperCase()} · {storageStatus.bucket})
                    </div>
                    <div className="text-[11px] opacity-85 mt-0.5">
                      Direct signed upload with immutable keys, size &amp; SHA-256 verification · Max{' '}
                      {formatBytes(storageStatus.maxUploadBytes)}
                      {storageStatus.ffmpegAvailable ? ' · ffmpeg available' : ''}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-900 dark:text-amber-200"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold">
                      Permanent cloud storage is not configured yet
                    </div>
                    <p className="text-[11px] leading-relaxed opacity-90">
                      Local/temporary uploads are intentionally blocked so videos never silently vanish on restart or redeploy. Set these server environment variables:{' '}
                      <span className="font-mono font-semibold">
                        {(storageStatus?.missingEnvVars || ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_ENDPOINT']).join(', ')}
                      </span>
                      . You can still publish HTTPS or YouTube URLs immediately.
                    </p>
                  </div>
                </div>
              )}

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!submitting) setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                }}
                onDrop={handleDropFiles}
                className={`flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed px-4 py-5 transition-colors ${
                  isDragging
                    ? 'border-[#e11d48] bg-[#e11d48]/[0.06]'
                    : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/60 hover:border-[#e11d48]/70'
                }`}
              >
                <Film className="w-6 h-6 text-[#e11d48]" />
                <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 text-center">
                  {localFileName || 'Drag & drop a video here, or choose from device'}
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 text-center">
                  {selectedFile
                    ? `${formatBytes(selectedFile.size)} · ${(selectedFile.name.split('.').pop() || 'VIDEO').toUpperCase()} · ${selectedFile.type || 'video/*'}`
                    : 'Supports MP4, MOV, MKV, WebM, AVI · Auto-verifies SHA-256 & audio codec'}
                </span>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-3.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium flex items-center gap-1.5 hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Select Video
                  </button>
                  {supportsFolderPick && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => folderInputRef.current?.click()}
                      className="h-8 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-medium flex items-center gap-1.5 hover:border-[#e11d48] disabled:opacity-50 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#e11d48]" />
                      Select Folder
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/x-matroska,video/x-msvideo,video/*,.mp4,.mov,.mkv,.webm,.avi"
                  disabled={submitting}
                  onChange={(e) => {
                    void handleFilePick(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                {supportsFolderPick && (
                  <input
                    ref={folderInputRef}
                    type="file"
                    multiple
                    disabled={submitting}
                    webkitdirectory=""
                    onChange={(e) => {
                      handleFolderPick(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                )}
              </div>

              {folderVideos.length > 1 && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-300 px-1">
                    <span>{folderVideos.length} videos found — pick one to preview &amp; upload</span>
                    <button
                      type="button"
                      onClick={() => setFolderVideos([])}
                      className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      Clear list
                    </button>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {folderVideos.map((vf, idx) => {
                      const active = selectedFile === vf;
                      return (
                        <button
                          key={`${vf.name}-${vf.size}-${idx}`}
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleFilePick(vf)}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#e11d48]/10 text-[#e11d48] font-medium'
                              : 'hover:bg-zinc-200/60 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          <span className="truncate">{vf.name}</span>
                          <span className="font-mono text-[10px] opacity-75 shrink-0">
                            {formatBytes(vf.size)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {inspectingFile && (
                <div className="flex items-center gap-2 rounded-lg bg-zinc-100 dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e11d48]" />
                  <span>{inspectionNote || 'Inspecting video file...'}</span>
                </div>
              )}

              {inspection && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      {inspection.warnings.length === 0 ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      {inspection.codecSummary}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {formatBytes(inspection.fileSizeBytes)}
                    </span>
                  </div>
                  {inspection.sha256 && (
                    <div className="text-[10px] font-mono text-zinc-500 truncate">
                      SHA-256: {inspection.sha256}
                    </div>
                  )}
                  {inspection.warnings.length > 0 && (
                    <ul className="space-y-1 pt-1 border-t border-zinc-200/70 dark:border-zinc-800 text-[11px] text-amber-700 dark:text-amber-300">
                      {inspection.warnings.map((w, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {localBlobUrl && (
                <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-black">
                  {localPreviewError ? (
                    <div className="w-full aspect-video flex items-center justify-center p-4 text-center text-xs text-rose-300 bg-zinc-950">
                      {localPreviewError}
                    </div>
                  ) : (
                    <video
                      ref={previewVideoRef}
                      src={localBlobUrl}
                      controls
                      onLoadedMetadata={(e) => {
                        setLocalPreviewError(null);
                        const d = e.currentTarget.duration;
                        if (d && Number.isFinite(d)) {
                          setDuration(formatClock(d));
                        }
                      }}
                      onLoadedData={() => {
                        if (!capturedFrameUrl) {
                          handleCaptureFrame(true);
                        }
                      }}
                      onError={() =>
                        setLocalPreviewError(
                          'This browser could not preview that video format. Try MP4 (H.264 + AAC) or WebM.'
                        )
                      }
                      className="w-full aspect-video object-contain"
                    />
                  )}
                  <div className="p-2.5 bg-zinc-100 dark:bg-zinc-900 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleCaptureFrame(false)}
                      className="h-8 px-3 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Capture current frame
                    </button>
                    {capturedFrameUrl && (
                      <a
                        href={capturedFrameUrl}
                        download="thumbnail.jpg"
                        className="h-8 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium flex items-center gap-1.5 text-zinc-700 dark:text-zinc-200"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Save frame
                      </a>
                    )}
                  </div>
                </div>
              )}

              {capturedFrameUrl && (
                <div className="flex items-center gap-3 p-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900">
                  <img
                    src={capturedFrameUrl}
                    alt="Captured thumbnail preview"
                    className="w-24 aspect-video rounded object-cover"
                  />
                  <div className="text-xs text-zinc-600 dark:text-zinc-400">
                    <div className="font-medium text-zinc-900 dark:text-zinc-100">
                      Fallback poster frame ready
                    </div>
                    Uploaded permanently alongside your video in cloud storage.
                  </div>
                </div>
              )}

              {duplicateMatch && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div className="min-w-0">
                      <div className="font-semibold">
                        Possible duplicate detected ({duplicateMatch.matchType === 'sha256' ? 'exact SHA-256 match' : 'matching size & title'})
                      </div>
                      <div className="truncate opacity-85">
                        Existing video: {duplicateMatch.video.title}
                      </div>
                    </div>
                  </div>
                  {onOpenExistingVideo && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenExistingVideo(duplicateMatch.video);
                        onClose();
                      }}
                      className="h-7 px-2.5 rounded-lg bg-amber-600 text-white font-semibold text-[11px] hover:bg-amber-700 cursor-pointer shrink-0"
                    >
                      Open existing
                    </button>
                  )}
                </div>
              )}

              {(submitting || uploadFailed) && sourceMode === 'file' && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-zinc-800 dark:text-zinc-100 flex items-center gap-1.5 min-w-0 truncate">
                      <CloudUpload className={`w-4 h-4 shrink-0 ${uploadFailed ? 'text-rose-500' : 'text-[#e11d48]'}`} />
                      <span className="truncate">
                        {uploadFailed ? 'Upload interrupted' : uploadStage || 'Uploading...'}
                      </span>
                    </span>
                    <span className="font-mono-num font-semibold text-[#e11d48] shrink-0">
                      {uploadPct}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${uploadFailed ? 'bg-rose-500' : 'bg-[#e11d48]'}`}
                      style={{ width: `${Math.max(2, Math.min(100, uploadPct))}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="font-mono-num">
                      {uploadMetrics && uploadMetrics.speedBytesPerSec > 0
                        ? `${formatBytes(uploadMetrics.speedBytesPerSec)}/s · ${formatBytes(uploadMetrics.loadedBytes)} / ${formatBytes(uploadMetrics.totalBytes)}${uploadMetrics.etaSeconds != null ? ` · ~${uploadMetrics.etaSeconds}s left` : ''}`
                        : uploadFailed
                          ? 'Click Retry to restart safely with chunked verification.'
                          : 'Preparing secure connection...'}
                    </span>
                    <div className="flex items-center gap-2">
                      {submitting && (
                        <button
                          type="button"
                          onClick={() => uploadAbortRef.current?.abort()}
                          className="h-7 px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-[11px] font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      {uploadFailed && !submitting && selectedFile && (
                        <button
                          type="button"
                          onClick={() => formRef.current?.requestSubmit()}
                          className="h-7 px-2.5 rounded-lg bg-[#e11d48] text-white hover:bg-[#be123c] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AI Creator Assistant & Automated Routing Bar */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#e11d48]" />
                AI Publishing Assistant
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={aiGenerating || submitting}
                  onClick={() => void handleAiAutoFill()}
                  className="h-8 px-3 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {aiGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  Auto-fill & chapters
                </button>
                <button
                  type="button"
                  disabled={classifying || submitting}
                  onClick={() => void handlePreviewRouting()}
                  className="h-8 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-xs font-medium disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {classifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderGit2 className="w-3.5 h-3.5" />}
                  Preview routing
                </button>
              </div>
            </div>
            {aiMessage && (
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                {aiMessage}
              </div>
            )}
            {aiError && (
              <div className="text-[11px] text-rose-600 dark:text-rose-400">
                {aiError}
              </div>
            )}
            {routePreview && (
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121216] p-2.5 text-[11px] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Route: <span className="font-mono">{routePreview.target_folder}</span>
                  </span>
                  <span
                    className={`font-semibold ${
                      routePreview.needs_human_approval
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {routePreview.needs_human_approval ? 'Needs admin approval' : 'Auto-routed'}
                  </span>
                </div>
                <div className="font-mono text-zinc-600 dark:text-zinc-400 truncate">
                  {routePreview.new_filename}
                </div>
                <div className="text-zinc-500 dark:text-zinc-400">
                  {routePreview.reason}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              required
              placeholder="Give your video a clear, memorable title"
              className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Description (include mm:ss timestamps for clickable chapters)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={3000}
              rows={3}
              placeholder="00:00 Intro..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48] resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Exclude<VideoCategory, 'All'>)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              >
                {selectableCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Duration (mm:ss)
              </label>
              <input
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                maxLength={12}
                placeholder="04:30"
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm font-mono-num text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Visibility
              </label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as VideoVisibility)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              >
                <option value="public">Public</option>
                <option value="unlisted">Unlisted (link only)</option>
                <option value="scheduled">Scheduled</option>
                <option value="draft">Draft (private)</option>
              </select>
            </div>
          </div>

          {visibility === 'scheduled' && (
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Scheduled publish date & time
              </label>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                required
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm font-mono-num text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
          )}

          {endScreenCandidates.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  End-screen recommendations (optional, up to 3)
                </label>
                <span className="text-[11px] font-mono-num text-zinc-500">
                  {endScreenIds.length}/3 selected
                </span>
              </div>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200/70 dark:divide-zinc-800/70 bg-zinc-50/70 dark:bg-zinc-900/50">
                {endScreenCandidates.map((cand) => {
                  const checked = endScreenIds.includes(cand.id);
                  const disabled = !checked && endScreenIds.length >= 3;
                  return (
                    <label
                      key={cand.id}
                      className={`flex items-center gap-2.5 px-3 py-1.5 text-xs ${
                        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleEndScreen(cand.id)}
                        className="accent-[#e11d48] shrink-0"
                      />
                      <span className="truncate flex-1 text-zinc-800 dark:text-zinc-200">
                        {cand.title}
                      </span>
                      <span className="font-mono-num text-[11px] text-zinc-500 shrink-0">
                        {cand.duration}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Tags (comma-separated, up to 12)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="documentary, filmmaking, sound design"
              className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Cover artwork style
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setThumbnailTheme(t.id)}
                  className={`flex flex-col items-center gap-1.5 p-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                    thumbnailTheme === t.id && !thumbnailUrl && !capturedFrameUrl
                      ? 'border-[#e11d48] bg-zinc-100 dark:bg-zinc-800/70 text-zinc-950 dark:text-white'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  <span className={`w-full h-6 rounded ${t.swatch}`} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Thumbnail A URL (active cover)
              </label>
              <input
                type="url"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="https://..."
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Thumbnail B URL (A/B compare)
              </label>
              <input
                type="url"
                value={altThumbnailUrl}
                onChange={(e) => setAltThumbnailUrl(e.target.value)}
                placeholder="https://... (optional)"
                className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48]"
              />
            </div>
          </div>

          {(thumbnailUrl.trim() || altThumbnailUrl.trim()) && (
            <div className="rounded-xl p-3 bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                A/B thumbnail preview — click B to promote it as active cover
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="aspect-video rounded-lg overflow-hidden bg-zinc-200 dark:bg-zinc-800 border-2 border-[#e11d48]">
                    {thumbnailUrl.trim() ? (
                      <img src={thumbnailUrl.trim()} alt="Cover A" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[11px] text-zinc-400">Theme cover</div>
                    )}
                  </div>
                  <div className="text-[11px] font-semibold text-[#e11d48]">A · Active</div>
                </div>
                <button
                  type="button"
                  disabled={!altThumbnailUrl.trim()}
                  onClick={() => {
                    const prevA = thumbnailUrl;
                    setThumbnailUrl(altThumbnailUrl);
                    setAltThumbnailUrl(prevA);
                  }}
                  className="text-left space-y-1 cursor-pointer disabled:cursor-default group"
                >
                  <div className="aspect-video rounded-lg overflow-hidden bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 group-hover:border-[#e11d48]">
                    {altThumbnailUrl.trim() ? (
                      <img src={altThumbnailUrl.trim()} alt="Cover B" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[11px] text-zinc-400">Add URL B</div>
                    )}
                  </div>
                  <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 group-hover:text-[#e11d48]">
                    {altThumbnailUrl.trim() ? 'B · Click to swap' : 'B · Empty'}
                  </div>
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Skip intro end timestamp (seconds — optional)
            </label>
            <input
              type="number"
              min={0}
              max={600}
              value={introEndSeconds}
              onChange={(e) => setIntroEndSeconds(e.target.value)}
              placeholder="e.g. 25 (shows Skip intro button)"
              className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm font-mono-num text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48]"
            />
          </div>

          {error && (
            <p className="text-xs text-[#e11d48] font-medium" role="alert">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                if (submitting && uploadAbortRef.current) {
                  uploadAbortRef.current.abort();
                } else {
                  onClose();
                }
              }}
              className="h-10 px-4 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              {submitting && sourceMode === 'file' ? 'Cancel upload' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting || (sourceMode === 'file' && !storageStatus?.configured)}
              className="h-10 px-5 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {!user
                ? 'Sign in & publish'
                : submitting
                ? sourceMode === 'file'
                  ? `Uploading ${uploadPct}%...`
                  : 'Publishing...'
                : sourceMode === 'file'
                ? 'Upload & verify video'
                : 'Publish video'}
            </button>
          </div>
        </form>
      </div>

      {driveOpen && (
        <DrivePickerModal
          onClose={() => setDriveOpen(false)}
          onSelect={handleSelectDriveFile}
        />
      )}
    </div>
  );
}
