import { auth } from '../lib/firebase';
import {
  MediaIntegrityCheckResult,
  StorageBackendStatus,
  StorageProvider,
} from '../types';

export interface UploadInitResponse {
  mode: 'single' | 'multipart';
  provider: StorageProvider;
  bucket: string;
  storageKey: string;
  uploadUrl?: string;
  requiredHeaders?: Record<string, string>;
  uploadId?: string;
  partSizeBytes?: number;
  totalParts?: number;
  posterStorageKey?: string | null;
  posterUploadUrl?: string | null;
  expiresInSeconds: number;
}

export interface UploadCompleteResponse {
  verified: boolean;
  transcoded: boolean;
  provider: StorageProvider;
  bucket: string;
  storageKey: string;
  posterStorageKey: string;
  playbackUrl: string;
  posterUrl: string;
  backupVideoUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  etag: string;
  videoCodec: string;
  audioCodec: string;
  hasAudioTrack: boolean | null;
  hasFastStart: boolean | null;
  codecSummary: string;
  warnings: string[];
  verifiedAtMs: number;
}

async function getBearerHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with a verified account before uploading or verifying media.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export async function fetchStorageStatus(): Promise<StorageBackendStatus> {
  const res = await fetch('/api/media/status', { method: 'GET' });
  if (!res.ok) {
    throw new Error('Could not reach the storage status endpoint.');
  }
  return (await res.json()) as StorageBackendStatus;
}

function putBlobWithProgress(
  url: string,
  blob: Blob,
  headers: Record<string, string>,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<{ etag: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }
    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgress?.(ev.loaded, ev.total);
    };
    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = xhr.getResponseHeader('ETag') || '';
        resolve({ etag });
      } else {
        reject(new Error(`Storage upload failed (HTTP ${xhr.status}). Check bucket CORS and URL expiry.`));
      }
    };
    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error while uploading directly to cloud storage. Check bucket CORS rules.'));
    };
    xhr.onabort = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Upload canceled.'));
    };
    xhr.send(blob);
  });
}

async function retryWithBackoff<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (err instanceof Error && err.message === 'Upload canceled.') throw err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 700 * 2 ** (attempt - 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Upload failed after retries.');
}

export interface UploadProgressMetrics {
  loadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
}

export async function uploadVideoToDurableStorage(params: {
  videoId: string;
  file: File;
  sha256: string;
  posterBlob?: Blob | null;
  onProgress?: (pct: number, stage: string, metrics?: UploadProgressMetrics) => void;
  signal?: AbortSignal;
}): Promise<UploadCompleteResponse> {
  const { videoId, file, sha256, posterBlob, onProgress, signal } = params;
  const authHeaders = await getBearerHeaders();
  const uploadStartedAt = Date.now();
  const computeMetrics = (loadedBytes: number): UploadProgressMetrics => {
    const elapsedSec = Math.max(0.2, (Date.now() - uploadStartedAt) / 1000);
    const speedBytesPerSec = loadedBytes > 0 ? loadedBytes / elapsedSec : 0;
    const remaining = Math.max(0, file.size - loadedBytes);
    const etaSeconds = speedBytesPerSec > 0 ? Math.ceil(remaining / speedBytesPerSec) : null;
    return {
      loadedBytes,
      totalBytes: file.size,
      speedBytesPerSec,
      etaSeconds,
    };
  };

  onProgress?.(2, 'Requesting signed cloud upload URL...');
  const initRes = await fetch('/api/media/uploads/init', {
    method: 'POST',
    headers: authHeaders,
    signal,
    body: JSON.stringify({
      videoId,
      fileName: file.name,
      mimeType: file.type || 'video/mp4',
      fileSizeBytes: file.size,
      sha256,
      wantPoster: Boolean(posterBlob),
      posterMimeType: posterBlob?.type || 'image/jpeg',
    }),
  });

  const initPayload = (await initRes.json().catch(() => ({}))) as Partial<UploadInitResponse> & {
    error?: string;
    message?: string;
  };
  if (!initRes.ok) {
    throw new Error(initPayload.message || initPayload.error || `Upload initialization failed (HTTP ${initRes.status}).`);
  }

  const init = initPayload as UploadInitResponse;

  // Optional poster upload (best effort, never fails the video upload itself)
  let uploadedPosterKey: string | null = null;
  if (posterBlob && init.posterUploadUrl && init.posterStorageKey) {
    onProgress?.(5, 'Uploading poster image...');
    try {
      await retryWithBackoff(
        () =>
          putBlobWithProgress(
            init.posterUploadUrl!,
            posterBlob,
            { 'Content-Type': posterBlob.type || 'image/jpeg' },
            undefined,
            signal
          ),
        2
      );
      uploadedPosterKey = init.posterStorageKey;
    } catch {
      uploadedPosterKey = null;
    }
  }

  const completedParts: { partNumber: number; etag: string }[] = [];

  if (init.mode === 'multipart' && init.uploadId && init.partSizeBytes && init.totalParts) {
    try {
      let uploadedBytes = 0;
      for (let partNumber = 1; partNumber <= init.totalParts; partNumber++) {
        const start = (partNumber - 1) * init.partSizeBytes;
        const end = Math.min(file.size, start + init.partSizeBytes);
        const chunk = file.slice(start, end);

        const signRes = await fetch('/api/media/uploads/sign-part', {
          method: 'POST',
          headers: authHeaders,
          signal,
          body: JSON.stringify({
            storageKey: init.storageKey,
            uploadId: init.uploadId,
            partNumber,
          }),
        });
        if (!signRes.ok) {
          throw new Error(`Could not sign upload chunk ${partNumber}/${init.totalParts}.`);
        }
        const { uploadUrl } = (await signRes.json()) as { uploadUrl: string };
        const { etag } = await retryWithBackoff(
          () =>
            putBlobWithProgress(
              uploadUrl,
              chunk,
              {},
              (loaded) => {
                const currentBytes = uploadedBytes + loaded;
                const totalPct = Math.round(5 + (currentBytes / Math.max(1, file.size)) * 85);
                onProgress?.(
                  totalPct,
                  `Uploading chunk ${partNumber} of ${init.totalParts}...`,
                  computeMetrics(currentBytes)
                );
              },
              signal
            ),
          3
        );
        uploadedBytes += chunk.size;
        if (!etag) {
          throw new Error('Bucket CORS must expose the ETag header for multipart uploads.');
        }
        completedParts.push({ partNumber, etag });
      }
    } catch (err) {
      void fetch('/api/media/uploads/abort', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ storageKey: init.storageKey, uploadId: init.uploadId }),
      }).catch(() => {});
      throw err;
    }
  } else if (init.uploadUrl) {
    onProgress?.(8, 'Uploading video to durable cloud storage...');
    await retryWithBackoff(
      () =>
        putBlobWithProgress(
          init.uploadUrl!,
          file,
          init.requiredHeaders || { 'Content-Type': file.type || 'video/mp4' },
          (loaded, total) => {
            const pct = Math.round(8 + (loaded / Math.max(1, total)) * 82);
            onProgress?.(
              pct,
              `Uploading to cloud storage (${pct}%)...`,
              computeMetrics(loaded)
            );
          },
          signal
        ),
      3
    );
  } else {
    throw new Error('Invalid upload initialization response from server.');
  }

  onProgress?.(93, 'Verifying checksum, size, and codec compatibility...');
  const completeRes = await fetch('/api/media/uploads/complete', {
    method: 'POST',
    headers: authHeaders,
    signal,
    body: JSON.stringify({
      videoId,
      storageKey: init.storageKey,
      posterStorageKey: uploadedPosterKey,
      expectedSizeBytes: file.size,
      sha256,
      uploadId: init.uploadId,
      parts: completedParts.length > 0 ? completedParts : undefined,
    }),
  });

  const completePayload = (await completeRes.json().catch(() => ({}))) as Partial<UploadCompleteResponse> & {
    error?: string;
  };
  if (!completeRes.ok || !completePayload.verified) {
    throw new Error(completePayload.error || `Upload verification failed (HTTP ${completeRes.status}).`);
  }

  onProgress?.(100, 'Upload verified and ready!');
  return completePayload as UploadCompleteResponse;
}

export async function runMediaIntegrityCheck(
  items: { videoId: string; storageKey?: string; expectedSizeBytes?: number; videoUrl?: string }[]
): Promise<{ storageConfigured: boolean; results: MediaIntegrityCheckResult[] }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/media/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ items }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    storageConfigured?: boolean;
    results?: MediaIntegrityCheckResult[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(payload.error || `Integrity check failed (HTTP ${res.status}).`);
  }
  return {
    storageConfigured: Boolean(payload.storageConfigured),
    results: Array.isArray(payload.results) ? payload.results : [],
  };
}

export async function confirmHardDeleteStorageObject(params: {
  storageKey: string;
  confirmKey: string;
  posterStorageKey?: string;
  reason: string;
}): Promise<{
  deleted: boolean;
  storageKey: string;
  posterDeleted: boolean;
  deletedAtMs: number;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/media/hard-delete', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    deleted?: boolean;
    storageKey?: string;
    posterDeleted?: boolean;
    deletedAtMs?: number;
    error?: string;
    message?: string;
  };
  if (!res.ok || !payload.deleted) {
    throw new Error(payload.message || payload.error || `Permanent delete failed (HTTP ${res.status}).`);
  }
  return {
    deleted: true,
    storageKey: payload.storageKey || params.storageKey,
    posterDeleted: Boolean(payload.posterDeleted),
    deletedAtMs: payload.deletedAtMs || Date.now(),
  };
}
