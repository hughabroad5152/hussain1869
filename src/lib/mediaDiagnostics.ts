export interface NormalizedMediaUrl {
  url: string;
  upgradedFromHttp: boolean;
}

const corsCache = new Map<string, boolean>();
const corsInflight = new Map<string, Promise<boolean>>();

/**
 * Normalizes media URLs to prevent mixed-content blocking when running on HTTPS.
 */
export function normalizeMediaUrl(raw: string): NormalizedMediaUrl {
  const trimmed = raw.trim();
  if (!trimmed) return { url: '', upgradedFromHttp: false };

  const isPageHttps =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  if (isPageHttps && trimmed.startsWith('http://')) {
    return {
      url: `https://${trimmed.slice('http://'.length)}`,
      upgradedFromHttp: true,
    };
  }
  return { url: trimmed, upgradedFromHttp: false };
}

/**
 * Returns true when a URL is local (blob/data/relative) or same-origin,
 * so Web Audio API and canvas snapshots can access it without CORS headers.
 */
export function isLocalOrSameOriginUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed, typeof window !== 'undefined' ? window.location.href : 'https://localhost');
    if (typeof window !== 'undefined') {
      return parsed.origin === window.location.origin;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Known CORS-enabled CDNs verified to return Access-Control-Allow-Origin: *.
 */
const KNOWN_CORS_HOSTS = new Set([
  'vjs.zencdn.net',
  'interactive-examples.mdn.mozilla.net',
]);

export function isKnownCorsSafeUrl(url: string): boolean {
  if (isLocalOrSameOriginUrl(url)) return true;
  try {
    const parsed = new URL(url);
    return KNOWN_CORS_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Probes whether a remote media URL genuinely allows CORS Range reads so we
 * never set crossOrigin="anonymous" or attach createMediaElementSource() to a
 * host that lacks Access-Control-Allow-Origin (which would block video or
 * silently mute audio).
 */
export async function checkCorsSupport(url: string): Promise<boolean> {
  if (!url) return false;
  if (isKnownCorsSafeUrl(url)) {
    corsCache.set(url, true);
    return true;
  }
  const cached = corsCache.get(url);
  if (cached !== undefined) return cached;

  const inflight = corsInflight.get(url);
  if (inflight) return inflight;

  const probe = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        headers: { Range: 'bytes=0-0' },
        signal: controller.signal,
      });
      const ok = res.ok || res.status === 206;
      corsCache.set(url, ok);
      return ok;
    } catch {
      corsCache.set(url, false);
      return false;
    } finally {
      window.clearTimeout(timer);
      corsInflight.delete(url);
    }
  })();

  corsInflight.set(url, probe);
  return probe;
}

export function getCachedCorsSupport(url: string): boolean {
  if (!url) return false;
  if (isKnownCorsSafeUrl(url)) return true;
  return corsCache.get(url) === true;
}

export function getMediaErrorMessage(
  error: MediaError | null,
  upgradedFromHttp = false
): string {
  if (!error) {
    return 'Unable to load this video stream. Check your connection or open it in a new tab.';
  }
  switch (error.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return 'Playback was aborted before the video finished loading.';
    case MediaError.MEDIA_ERR_NETWORK:
      return upgradedFromHttp
        ? 'Network error after upgrading an HTTP video link to HTTPS. Open the link in a new tab or update the video URL to HTTPS.'
        : 'A network error interrupted video loading. Verify your connection and retry.';
    case MediaError.MEDIA_ERR_DECODE:
      return 'Your browser could not decode this video stream (codec or corrupt file issue).';
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return 'This video source or format is not supported by your browser (use H.264/MP4 with AAC audio or WebM).';
    default:
      return error.message || 'Playback failed unexpectedly. Try reloading the stream.';
  }
}

export function extractVimeoId(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (!parsed.hostname.includes('vimeo.com')) return null;
    const match = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function logMediaEvent(
  scope: string,
  level: 'info' | 'warn' | 'error',
  event: string,
  videoId: string,
  detail?: Record<string, unknown>
): void {
  const prefix = `[KinoFrame:${scope}] ${event} (${videoId})`;
  if (level === 'error') {
    console.error(prefix, detail ?? '');
  } else if (level === 'warn') {
    console.warn(prefix, detail ?? '');
  } else {
    console.info(prefix, detail ?? '');
  }
}
