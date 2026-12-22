/**
 * Reusable Background Audio & Media Session controller.
 * Keeps audio playing across tab switches, screen locks, minimized windows,
 * and Smart TV / mobile browsers with graceful OS-interruption fallbacks.
 */

export interface BackgroundTrackMetadata {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
}

export interface MediaSessionHandlers {
  onPlay: () => void;
  onPause: () => void;
  onStop?: () => void;
  onSeekBackward?: (offsetSeconds: number) => void;
  onSeekForward?: (offsetSeconds: number) => void;
  onSeekTo?: (seconds: number) => void;
  onPreviousTrack?: () => void;
  onNextTrack?: () => void;
}

export interface PlatformMediaCapabilities {
  supportsMediaSession: boolean;
  supportsPositionState: boolean;
  isIos: boolean;
  isAndroid: boolean;
  isSmartTv: boolean;
}

const BG_AUDIO_PREF_KEY = 'kinoframe_bg_audio_mode';
const ARTWORK_SIZES = ['96x96', '128x128', '192x192', '256x256', '384x384', '512x512'];

export function detectMediaCapabilities(): PlatformMediaCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supportsMediaSession: false,
      supportsPositionState: false,
      isIos: false,
      isAndroid: false,
      isSmartTv: false,
    };
  }
  const ua = navigator.userAgent || '';
  const supportsMediaSession = 'mediaSession' in navigator;
  const supportsPositionState =
    supportsMediaSession && typeof navigator.mediaSession?.setPositionState === 'function';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const isSmartTv =
    /SmartTV|SMART-TV|Tizen|Web0S|WebOS|AppleTV|Roku|BRAVIA|AFT|CrKey|HbbTV|PlayStation|Xbox/i.test(
      ua
    );
  return {
    supportsMediaSession,
    supportsPositionState,
    isIos,
    isAndroid,
    isSmartTv,
  };
}

export function loadBackgroundAudioPreference(): boolean {
  try {
    const saved = localStorage.getItem(BG_AUDIO_PREF_KEY);
    // Default ON so Spotify-style background playback works immediately
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
}

export function saveBackgroundAudioPreference(enabled: boolean): void {
  try {
    localStorage.setItem(BG_AUDIO_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

function buildArtworkList(url?: string): MediaImage[] {
  if (!url) return [];
  const trimmed = url.trim();
  if (!trimmed || (!trimmed.startsWith('https://') && !trimmed.startsWith('http://') && !trimmed.startsWith('/'))) {
    return [];
  }
  const lower = trimmed.toLowerCase();
  const type = lower.endsWith('.png')
    ? 'image/png'
    : lower.endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg';
  return ARTWORK_SIZES.map((sizes) => ({ src: trimmed, sizes, type }));
}

export function updateMediaSessionMetadata(track: BackgroundTrackMetadata | null): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (!track || typeof MediaMetadata === 'undefined') {
      navigator.mediaSession.metadata = null;
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title || 'Now Playing',
      artist: track.artist || 'KinoFrame',
      album: track.album || 'KinoFrame Library',
      artwork: buildArtworkList(track.artworkUrl),
    });
  } catch {
    // Older Smart TV / Safari builds can throw on unsupported artwork MIME types
  }
}

export function updateMediaSessionPlaybackState(state: 'playing' | 'paused' | 'none'): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    // Ignore unsupported playbackState writes
  }
}

export function updateMediaSessionPosition(params: {
  duration: number;
  position: number;
  playbackRate?: number;
}): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof navigator.mediaSession.setPositionState !== 'function') return;
  const duration = Number(params.duration);
  if (!Number.isFinite(duration) || duration <= 0) return;
  const rawPos = Number(params.position);
  const position = Math.max(0, Math.min(duration, Number.isFinite(rawPos) ? rawPos : 0));
  const rawRate = Number(params.playbackRate ?? 1);
  const playbackRate = Number.isFinite(rawRate) && rawRate > 0 ? Math.min(4, rawRate) : 1;
  try {
    navigator.mediaSession.setPositionState({ duration, position, playbackRate });
  } catch {
    // Ignore transient range errors during source swaps
  }
}

export function bindMediaSessionHandlers(
  handlers: MediaSessionHandlers,
  defaultSeekOffset = 10
): () => void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return () => {};
  }

  const bindings: [MediaSessionAction, MediaSessionActionHandler | null][] = [
    ['play', () => handlers.onPlay()],
    ['pause', () => handlers.onPause()],
    ['stop', handlers.onStop ? () => handlers.onStop?.() : null],
    [
      'seekbackward',
      handlers.onSeekBackward
        ? (details) => handlers.onSeekBackward?.(details.seekOffset ?? defaultSeekOffset)
        : null,
    ],
    [
      'seekforward',
      handlers.onSeekForward
        ? (details) => handlers.onSeekForward?.(details.seekOffset ?? defaultSeekOffset)
        : null,
    ],
    [
      'seekto',
      handlers.onSeekTo
        ? (details) => {
            if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
              handlers.onSeekTo?.(details.seekTime);
            }
          }
        : null,
    ],
    ['previoustrack', handlers.onPreviousTrack ? () => handlers.onPreviousTrack?.() : null],
    ['nexttrack', handlers.onNextTrack ? () => handlers.onNextTrack?.() : null],
  ];

  for (const [action, fn] of bindings) {
    try {
      navigator.mediaSession.setActionHandler(action, fn);
    } catch {
      // Action not supported on this browser / Smart TV platform
    }
  }

  return () => {
    for (const [action] of bindings) {
      try {
        navigator.mediaSession.setActionHandler(action, null);
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}

/**
 * Unlocks AudioContext on the first user click/tap so subsequent unmuted playback
 * succeeds cleanly across Safari (iOS/macOS), Chrome, Edge, Firefox, and TV browsers.
 */
export function unlockAudioOnFirstGesture(): () => void {
  if (typeof window === 'undefined') return () => {};
  let unlocked = false;

  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        // Close the probe context right away to avoid leaking AudioContext slots (Safari cap = 6)
        window.setTimeout(() => {
          void ctx.close().catch(() => {});
        }, 250);
      }
    } catch {
      // Ignore if Web Audio is unavailable
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };

  window.addEventListener('pointerdown', unlock, { once: true, passive: true });
  window.addEventListener('keydown', unlock, { once: true, passive: true });

  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}
