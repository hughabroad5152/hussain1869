/**
 * Reusable In-Video Frame Poster Extractor.
 * Extracts real frames directly from HTML5 <video> streams using <canvas>,
 * skips black/blank fade-in frames, caches results in Memory + IndexedDB,
 * and signals a <video> seek-and-freeze fallback when CORS blocks toDataURL().
 */

export interface FrameExtractionOptions {
  /** Preferred start timestamp in seconds (default 0.5s). */
  preferredTime?: number;
  /** Additional fallback timestamps if the initial frame is black/blank. */
  fallbackTimes?: number[];
  /** Maximum output width in pixels (default 640). */
  maxWidth?: number;
  /** JPEG encoding quality 0..1 (default 0.8). */
  quality?: number;
  /** Per-attempt load/seek timeout in ms (default 8000). */
  timeoutMs?: number;
  /** Optional AbortSignal to cancel work when a card unmounts. */
  signal?: AbortSignal;
}

export interface FrameExtractionResult {
  dataUrl: string | null;
  seekTime: number;
  /** 'extracted' = canvas JPEG ready; 'video-freeze' = CORS/decode fallback using paused <video> */
  mode: 'extracted' | 'video-freeze' | 'error';
  fromCache: boolean;
}

const DB_NAME = 'kinoframe_frame_posters_v1';
const STORE_NAME = 'posters';
const MAX_MEMORY_ENTRIES = 120;
const MAX_CONCURRENT_EXTRACTIONS = 2;

const memoryCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<FrameExtractionResult>>();

let activeCount = 0;
const pendingQueue: Array<() => void> = [];

function runWithLimit<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeCount += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeCount -= 1;
          const next = pendingQueue.shift();
          if (next) next();
        });
    };
    if (activeCount < MAX_CONCURRENT_EXTRACTIONS) {
      start();
    } else {
      pendingQueue.push(start);
    }
  });
}

function makeCacheKey(videoUrl: string, preferredTime: number): string {
  return `${videoUrl.trim()}@${preferredTime.toFixed(1)}`;
}

function setMemoryCache(key: string, dataUrl: string): void {
  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, dataUrl);
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openPosterDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function readFromIdb(key: string): Promise<string | null> {
  const db = await openPosterDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const row = req.result as { dataUrl?: string } | undefined;
        resolve(typeof row?.dataUrl === 'string' ? row.dataUrl : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeToIdb(key: string, dataUrl: string): Promise<void> {
  const db = await openPosterDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ key, dataUrl, savedAt: Date.now() });
  } catch {
    // Ignore quota / private-browsing IndexedDB failures
  }
}

/**
 * Checks whether a canvas frame is mostly black/blank/solid fade-in using a 32x18 probe.
 */
function isFrameMostlyBlank(video: HTMLVideoElement): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = 32;
    probe.height = 18;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(video, 0, 0, probe.width, probe.height);
    const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
    let sum = 0;
    let sumSq = 0;
    const pixelCount = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += luma;
      sumSq += luma * luma;
    }
    const mean = sum / pixelCount;
    const variance = Math.max(0, sumSq / pixelCount - mean * mean);
    // Reject near-black frames (mean < 16) or near-solid blank frames (variance < 12)
    return mean < 16 || variance < 12;
  } catch {
    // SecurityError (CORS-tainted canvas) should be handled by the caller
    throw new DOMException('CORS tainted canvas', 'SecurityError');
  }
}

function waitForEvent(
  el: HTMLVideoElement,
  eventName: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      el.removeEventListener(eventName, onOk);
      el.removeEventListener('error', onErr);
      signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onOk = () => finish(resolve);
    const onErr = () => finish(() => reject(new Error('Video failed to load for frame extraction.')));
    const onAbort = () => finish(() => reject(new Error('Aborted')));
    const timer = window.setTimeout(
      () => finish(() => reject(new Error(`Timed out waiting for ${eventName}`))),
      timeoutMs
    );
    el.addEventListener(eventName, onOk, { once: true });
    el.addEventListener('error', onErr, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function captureCanvasDataUrl(
  video: HTMLVideoElement,
  maxWidth: number,
  quality: number
): string {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 360;
  const width = Math.min(maxWidth, vw);
  const height = Math.max(1, Math.round((width / vw) * vh));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.drawImage(video, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Extracts a crisp non-black frame directly from a video URL.
 * Caches in Memory + IndexedDB so repeat renders cost zero CPU/bandwidth.
 */
export async function extractVideoFramePoster(
  videoUrl: string,
  options: FrameExtractionOptions = {}
): Promise<FrameExtractionResult> {
  const cleanUrl = (videoUrl || '').trim();
  const preferredTime = Math.max(0.05, options.preferredTime ?? 0.5);
  const fallbackTimes = options.fallbackTimes ?? [1.5, 2.5, 4.0];
  const maxWidth = options.maxWidth ?? 640;
  const quality = options.quality ?? 0.8;
  const timeoutMs = options.timeoutMs ?? 8000;

  if (!cleanUrl) {
    return { dataUrl: null, seekTime: preferredTime, mode: 'error', fromCache: false };
  }

  // Skip IndexedDB for ephemeral blob: URLs, still cache in memory
  const isBlob = cleanUrl.startsWith('blob:');
  const cacheKey = makeCacheKey(cleanUrl, preferredTime);

  const memHit = memoryCache.get(cacheKey);
  if (memHit) {
    return { dataUrl: memHit, seekTime: preferredTime, mode: 'extracted', fromCache: true };
  }

  if (!isBlob) {
    const idbHit = await readFromIdb(cacheKey);
    if (idbHit) {
      setMemoryCache(cacheKey, idbHit);
      return { dataUrl: idbHit, seekTime: preferredTime, mode: 'extracted', fromCache: true };
    }
  }

  const existing = inflightRequests.get(cacheKey);
  if (existing) return existing;

  const work = runWithLimit<FrameExtractionResult>(async () => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'auto';
    if (!isBlob) {
      video.crossOrigin = 'anonymous';
    }
    video.src = cleanUrl;
    video.load();

    const cleanup = () => {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore cleanup errors
      }
    };

    try {
      await waitForEvent(video, 'loadedmetadata', timeoutMs, options.signal);
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      const candidates = [preferredTime, ...fallbackTimes]
        .map((t) => Math.max(0.05, Math.min(Math.max(0.05, duration - 0.15), t)))
        .filter((t, idx, arr) => arr.indexOf(t) === idx);

      let lastSeekTime = candidates[0] ?? 0.5;
      let fallbackDataUrl: string | null = null;

      for (const candidateTime of candidates) {
        lastSeekTime = candidateTime;
        if (options.signal?.aborted) {
          throw new Error('Aborted');
        }
        try {
          video.currentTime = candidateTime;
          await waitForEvent(video, 'seeked', timeoutMs, options.signal);
        } catch {
          // Some Safari builds fire loadeddata instead of seeked for tiny initial seeks
          if (video.readyState < 2) continue;
        }

        try {
          const blank = isFrameMostlyBlank(video);
          const dataUrl = captureCanvasDataUrl(video, maxWidth, quality);
          if (!blank) {
            setMemoryCache(cacheKey, dataUrl);
            if (!isBlob) void writeToIdb(cacheKey, dataUrl);
            return { dataUrl, seekTime: candidateTime, mode: 'extracted', fromCache: false };
          }
          if (!fallbackDataUrl) fallbackDataUrl = dataUrl;
        } catch (err) {
          const isSecurityErr =
            (err instanceof DOMException && err.name === 'SecurityError') ||
            (err instanceof Error && /tainted|security/i.test(err.message));
          if (isSecurityErr) {
            // CORS blocks canvas export -> caller freezes a muted <video> at this frame instead
            return { dataUrl: null, seekTime: preferredTime, mode: 'video-freeze', fromCache: false };
          }
        }
      }

      if (fallbackDataUrl) {
        setMemoryCache(cacheKey, fallbackDataUrl);
        if (!isBlob) void writeToIdb(cacheKey, fallbackDataUrl);
        return { dataUrl: fallbackDataUrl, seekTime: lastSeekTime, mode: 'extracted', fromCache: false };
      }

      return { dataUrl: null, seekTime: preferredTime, mode: 'video-freeze', fromCache: false };
    } catch (err) {
      if (options.signal?.aborted || (err instanceof Error && err.message === 'Aborted')) {
        return { dataUrl: null, seekTime: preferredTime, mode: 'error', fromCache: false };
      }
      // If crossOrigin='anonymous' load failed, caller can fall back cleanly to <video> seek-and-freeze
      return { dataUrl: null, seekTime: preferredTime, mode: 'video-freeze', fromCache: false };
    } finally {
      cleanup();
    }
  });

  inflightRequests.set(cacheKey, work);
  try {
    return await work;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}

export function clearVideoFramePosterCache(): void {
  memoryCache.clear();
  void openPosterDb().then((db) => {
    if (!db) return;
    try {
      db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).clear();
    } catch {
      // Ignore cleanup errors
    }
  });
}
