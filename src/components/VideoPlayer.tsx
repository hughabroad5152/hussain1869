import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ExternalLink,
  Headphones,
  Keyboard,
  Loader2,
  Maximize,
  Minimize,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipForward,
  Sliders,
  Sparkles,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  applyAudioChainSettings,
  EQ_PRESETS,
  resumeAudioContextOnGesture,
} from '../lib/audioEngine';
import {
  bindMediaSessionHandlers,
  detectMediaCapabilities,
  loadBackgroundAudioPreference,
  saveBackgroundAudioPreference,
  unlockAudioOnFirstGesture,
  updateMediaSessionMetadata,
  updateMediaSessionPlaybackState,
  updateMediaSessionPosition,
} from '../lib/backgroundMediaPlayer';
import {
  getActiveChapter,
  parseChaptersFromDescription,
  parseSubtitleFileToVtt,
  SubtitleCue,
} from '../lib/chapters';
import { extractYouTubeId, formatClock } from '../lib/format';
import {
  checkCorsSupport,
  extractVimeoId,
  getCachedCorsSupport,
  getMediaErrorMessage,
  isKnownCorsSafeUrl,
  logMediaEvent,
  normalizeMediaUrl,
} from '../lib/mediaDiagnostics';
import {
  loadAmbientPreference,
  loadAudioPreference,
  loadSubtitleStyle,
  loadVideoFilters,
  saveAmbientPreference,
  saveAudioPreference,
  saveSubtitleStyle,
  saveVideoFilters,
} from '../lib/guestStore';
import {
  EqPreset,
  SubtitleStylePrefs,
  UserAudioPreferences,
  Video,
  VideoReaction,
  VideoVisualFilters,
  WatchParty,
} from '../types';
import { ThumbnailArt } from './ThumbnailArt';

interface VideoPlayerProps {
  video: Video;
  theaterMode: boolean;
  initialTime?: number;
  seekRequest?: { seconds: number; nonce: number } | null;
  autoplay?: boolean;
  nextVideo?: Video | null;
  prevVideo?: Video | null;
  endScreenVideos?: Video[];
  reactions?: VideoReaction[];
  burstReaction?: { emoji: string; nonce: number } | null;
  syncedAudioPrefs?: UserAudioPreferences | null;
  onAudioPrefsChange?: (patch: Partial<UserAudioPreferences>) => void;
  partySync?: WatchParty | null;
  isPartyHost?: boolean;
  onHostPlaybackChange?: (patch: { isPlaying?: boolean; currentTimeSeconds?: number }) => void;
  onToggleTheater: () => void;
  onPlayNext?: (next: Video) => void;
  onPlayPrev?: (prev: Video) => void;
  shuffleEnabled?: boolean;
  onToggleShuffle?: () => void;
  onMinimize?: (currentTime: number) => void;
  onProgress?: (seconds: number) => void;
  onTimeSample?: (seconds: number) => void;
  onSubtitleCuesChange?: (cues: SubtitleCue[]) => void;
  onToggleTranscript?: () => void;
  onOpenShortcuts?: () => void;
  onNotify?: (msg: string) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SKIP_INTERVALS = [5, 10, 15, 30];
const SLEEP_OPTIONS: { label: string; minutes: number | 'end' | null }[] = [
  { label: 'Off', minutes: null },
  { label: '5 min', minutes: 5 },
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '60 min', minutes: 60 },
  { label: 'End of video', minutes: 'end' },
];

export function VideoPlayer({
  video,
  theaterMode,
  initialTime = 0,
  seekRequest = null,
  autoplay = true,
  nextVideo = null,
  prevVideo = null,
  endScreenVideos = [],
  reactions = [],
  burstReaction = null,
  syncedAudioPrefs = null,
  onAudioPrefsChange,
  partySync = null,
  isPartyHost = false,
  onHostPlaybackChange,
  onToggleTheater,
  onPlayNext,
  onPlayPrev,
  shuffleEnabled = false,
  onToggleShuffle,
  onMinimize,
  onProgress,
  onTimeSample,
  onSubtitleCuesChange,
  onToggleTranscript,
  onOpenShortcuts,
  onNotify,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const subtitleInputRef = useRef<HTMLInputElement>(null);
  const youtubeId =
    video.embedType === 'youtube' ? extractYouTubeId(video.videoUrl) : null;
  const rawActiveSrc = video.localBlobUrl || video.videoUrl;
  const normalizedPrimary = useMemo(
    () => normalizeMediaUrl(rawActiveSrc),
    [rawActiveSrc]
  );
  const backupSrc = useMemo(
    () => (video.backupVideoUrl ? normalizeMediaUrl(video.backupVideoUrl).url : ''),
    [video.backupVideoUrl]
  );
  const webmSrc = useMemo(
    () => (video.webmUrl ? normalizeMediaUrl(video.webmUrl).url : ''),
    [video.webmUrl]
  );
  const [usingBackupSrc, setUsingBackupSrc] = useState(false);
  const activeSrc = usingBackupSrc && backupSrc ? backupSrc : normalizedPrimary.url;
  const vimeoId =
    !youtubeId && activeSrc ? extractVimeoId(activeSrc) : null;
  const isKnownCors = useMemo(
    () => isKnownCorsSafeUrl(activeSrc),
    [activeSrc]
  );

  const [useStoryboard, setUseStoryboard] = useState(
    video.embedType === 'storyboard' || (!activeSrc && !youtubeId && !vimeoId)
  );
  const [playing, setPlaying] = useState(
    video.embedType === 'storyboard' || (!activeSrc && !youtubeId && !vimeoId)
  );
  const [isBuffering, setIsBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const stallTimerRef = useRef<number | null>(null);
  const [corsAllowed, setCorsAllowed] = useState<boolean>(() =>
    getCachedCorsSupport(activeSrc)
  );
  const [looping, setLooping] = useState(false);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [ambientMode, setAmbientMode] = useState<boolean>(() => loadAmbientPreference());
  const [sleepOption, setSleepOption] = useState<number | 'end' | null>(null);
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const [ambientAutoPause, setAmbientAutoPause] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kinoframe_ambient_autopause') === '1';
    } catch {
      return false;
    }
  });
  const [backgroundAudio, setBackgroundAudio] = useState<boolean>(() =>
    loadBackgroundAudioPreference()
  );
  const [bgInterrupted, setBgInterrupted] = useState(false);
  const wasPlayingWhenHiddenRef = useRef(false);
  const mediaCaps = useMemo(() => detectMediaCapabilities(), []);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [eqPreset, setEqPreset] = useState<EqPreset>(() => loadAudioPreference().eqPreset);
  const [boostPct, setBoostPct] = useState<number>(() => loadAudioPreference().boostPct);
  const [audioBoostUnavailable, setAudioBoostUnavailable] = useState(false);
  const [sleepMessage, setSleepMessage] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(video.durationSeconds || 180);
  const [volume, setVolume] = useState<number>(() => loadAudioPreference().volume);
  const [muted, setMuted] = useState<boolean>(() => loadAudioPreference().muted);
  const [skipSeconds, setSkipSeconds] = useState<number>(
    () => syncedAudioPrefs?.skipSeconds ?? loadAudioPreference().skipSeconds ?? 10
  );
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [isNativePiP, setIsNativePiP] = useState(false);
  const [showCcMenu, setShowCcMenu] = useState(false);
  const [subtitleTrackUrl, setSubtitleTrackUrl] = useState<string | null>(null);
  const [subtitleLabel, setSubtitleLabel] = useState<string>('');
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStylePrefs>(() => loadSubtitleStyle());
  const [videoFilters, setVideoFilters] = useState<VideoVisualFilters>(() => loadVideoFilters());
  const [tapSeekFeedback, setTapSeekFeedback] = useState<{
    side: 'left' | 'right';
    seconds: number;
    nonce: number;
  } | null>(null);
  const lastTapRef = useRef<{ side: 'left' | 'right'; time: number } | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [floatingBursts, setFloatingBursts] = useState<{ id: number; emoji: string; leftPct: number }[]>([]);
  const hideTimer = useRef<number | null>(null);
  const sleepTimerRef = useRef<number | null>(null);
  const currentTimeRef = useRef(initialTime);
  const applyingRemoteSyncRef = useRef(false);
  const hasAttemptedAutoplayRef = useRef<string | null>(null);
  const onNotifyRef = useRef(onNotify);
  const suppressClickUntilRef = useRef(0);

  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  // Reset backup fallback state when switching videos
  useEffect(() => {
    setUsingBackupSrc(false);
    setPlaybackError(null);
    if (stallTimerRef.current) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, [video.id, video.videoUrl]);

  const tryBackupOrShowError = useCallback(
    (msg: string, reason: string) => {
      if (stallTimerRef.current) {
        window.clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
      if (!usingBackupSrc && backupSrc && backupSrc !== normalizedPrimary.url) {
        logMediaEvent('player', 'warn', `fallback-to-backup:${reason}`, video.id, {
          primary: normalizedPrimary.url,
          backup: backupSrc,
        });
        setUsingBackupSrc(true);
        setPlaybackError(null);
        setIsBuffering(true);
        setRetryNonce((n) => n + 1);
        hasAttemptedAutoplayRef.current = null;
        onNotifyRef.current?.('Primary stream failed — switched to backup rendition.');
        return;
      }
      setPlaybackError(msg);
      setIsBuffering(false);
      setPlaying(false);
      setControlsVisible(true);
    },
    [usingBackupSrc, backupSrc, normalizedPrimary.url, video.id]
  );

  const updateSubtitleStyle = useCallback((patch: Partial<SubtitleStylePrefs>) => {
    setSubtitleStyle((prev) => {
      const next = { ...prev, ...patch };
      saveSubtitleStyle(next);
      return next;
    });
  }, []);

  const updateVideoFilters = useCallback((patch: Partial<VideoVisualFilters>) => {
    setVideoFilters((prev) => {
      const next = { ...prev, ...patch };
      saveVideoFilters(next);
      return next;
    });
  }, []);

  const handleVideoSurfaceDoubleTap = useCallback(
    (clientX: number) => {
      const el = videoRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rel = (clientX - rect.left) / rect.width;
      const side: 'left' | 'right' = rel < 0.5 ? 'left' : 'right';
      const delta = side === 'left' ? -skipSeconds : skipSeconds;
      const target = Math.max(0, Math.min(el.duration || duration, el.currentTime + delta));
      el.currentTime = target;
      setCurrentTime(target);
      setTapSeekFeedback({ side, seconds: skipSeconds, nonce: Date.now() });
      window.setTimeout(() => {
        setTapSeekFeedback((prev) => (prev && Date.now() - prev.nonce >= 650 ? null : prev));
      }, 700);
    },
    [skipSeconds, duration]
  );

  const chapters = useMemo(
    () => parseChaptersFromDescription(video.description, duration),
    [video.description, duration]
  );
  const activeChapter = useMemo(
    () => getActiveChapter(chapters, currentTime),
    [chapters, currentTime]
  );
  const hoveredChapter = useMemo(
    () => (hoverTime !== null ? getActiveChapter(chapters, hoverTime) : null),
    [chapters, hoverTime]
  );
  const activeCueText = useMemo(() => {
    if (!captionsEnabled || subtitleCues.length === 0) return '';
    const found = subtitleCues.find((c) => currentTime >= c.start && currentTime <= c.end);
    return found?.text ?? '';
  }, [captionsEnabled, subtitleCues, currentTime]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
    onTimeSample?.(Math.floor(currentTime));
  }, [currentTime, onTimeSample]);

  useEffect(() => {
    onSubtitleCuesChange?.(subtitleCues);
  }, [subtitleCues, onSubtitleCuesChange]);

  useEffect(() => {
    return () => {
      if (subtitleTrackUrl) URL.revokeObjectURL(subtitleTrackUrl);
    };
  }, [subtitleTrackUrl]);

  useEffect(() => {
    const storyboardOnly = video.embedType === 'storyboard' || (!activeSrc && !youtubeId && !vimeoId);
    setUseStoryboard(storyboardOnly);
    setCurrentTime(video.clipStartSeconds ?? initialTime);
    setDuration(video.durationSeconds || 180);
    setPlaying(storyboardOnly);
    setIsBuffering(false);
    setPlaybackError(null);
    setLoopA(null);
    setLoopB(null);
    setShowSpeedMenu(false);
    setShowSleepMenu(false);
    setShowAudioMenu(false);
    setShowCcMenu(false);
    setAudioBoostUnavailable(false);
    setCountdown(null);
    setSleepMessage(null);
    setAutoplayMutedNotice(false);
    setControlsVisible(true);
    setSubtitleCues([]);
    hasAttemptedAutoplayRef.current = null;
    if (normalizedPrimary.upgradedFromHttp) {
      logMediaEvent('player', 'warn', 'upgraded-http-to-https', video.id, {
        originalUrl: rawActiveSrc,
        upgradedUrl: activeSrc,
      });
    }
  }, [
    video.id,
    video.embedType,
    video.durationSeconds,
    video.clipStartSeconds,
    activeSrc,
    rawActiveSrc,
    normalizedPrimary.upgradedFromHttp,
    youtubeId,
    vimeoId,
    initialTime,
  ]);

  // Probe CORS once per active URL so Web Audio EQ/boost never silently mutes non-CORS streams
  useEffect(() => {
    if (!activeSrc || youtubeId || vimeoId || useStoryboard) {
      setCorsAllowed(false);
      return;
    }
    let active = true;
    setCorsAllowed(getCachedCorsSupport(activeSrc));
    void checkCorsSupport(activeSrc).then((ok) => {
      if (active) setCorsAllowed(ok);
    });
    return () => {
      active = false;
    };
  }, [activeSrc, youtubeId, vimeoId, useStoryboard]);

  // Apply account-synced audio & playback preferences when signed in
  useEffect(() => {
    if (!syncedAudioPrefs) return;
    setVolume(syncedAudioPrefs.volume);
    setMuted(syncedAudioPrefs.muted);
    setBoostPct(syncedAudioPrefs.boostPct);
    setEqPreset(syncedAudioPrefs.eqPreset);
    setAmbientMode(syncedAudioPrefs.ambientMode);
    if (typeof syncedAudioPrefs.skipSeconds === 'number') {
      setSkipSeconds(syncedAudioPrefs.skipSeconds);
    }
  }, [syncedAudioPrefs]);

  // Spawn floating emoji burst when user sends a reaction
  useEffect(() => {
    if (!burstReaction) return;
    const id = burstReaction.nonce;
    const leftPct = 20 + Math.random() * 60;
    setFloatingBursts((prev) => [...prev.slice(-8), { id, emoji: burstReaction.emoji, leftPct }]);
    const timer = window.setTimeout(() => {
      setFloatingBursts((prev) => prev.filter((b) => b.id !== id));
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [burstReaction]);

  // Follow Watch Party host playback state for non-host viewers
  useEffect(() => {
    if (!partySync || isPartyHost || youtubeId || vimeoId || useStoryboard) return;
    const el = videoRef.current;
    if (!el) return;
    applyingRemoteSyncRef.current = true;
    const drift = Math.abs(el.currentTime - partySync.currentTimeSeconds);
    if (drift > 2.2) {
      el.currentTime = partySync.currentTimeSeconds;
      setCurrentTime(partySync.currentTimeSeconds);
    }
    if (partySync.isPlaying && el.paused) {
      void el.play().catch(() => {});
    } else if (!partySync.isPlaying && !el.paused) {
      el.pause();
    }
    const timer = window.setTimeout(() => {
      applyingRemoteSyncRef.current = false;
    }, 250);
    return () => window.clearTimeout(timer);
  }, [partySync?.isPlaying, partySync?.currentTimeSeconds, partySync?.updatedAtMs, isPartyHost, youtubeId, vimeoId, useStoryboard]);

  // Keep DOM <video> audio state & CORS-safe Web Audio EQ/Boost synchronized
  useEffect(() => {
    const el = videoRef.current;
    if (!el || useStoryboard || youtubeId || vimeoId) return;
    el.volume = Math.max(0, Math.min(1, volume));
    el.muted = muted;
    if (eqPreset !== 'flat' || boostPct > 100) {
      const ok = applyAudioChainSettings(el, eqPreset, boostPct, corsAllowed && isKnownCors);
      setAudioBoostUnavailable(!ok);
    } else {
      applyAudioChainSettings(el, 'flat', 100, corsAllowed && isKnownCors);
      setAudioBoostUnavailable(false);
    }
  }, [volume, muted, eqPreset, boostPct, video.id, useStoryboard, youtubeId, vimeoId, corsAllowed, isKnownCors]);

  // Apply external timestamp seek request
  useEffect(() => {
    if (!seekRequest || youtubeId) return;
    const clamped = Math.max(0, Math.min(duration || 1, seekRequest.seconds));
    setCurrentTime(clamped);
    setCountdown(null);
    if (!useStoryboard && videoRef.current) {
      videoRef.current.currentTime = clamped;
      void videoRef.current.play().catch(() => {});
    } else {
      setPlaying(true);
    }
  }, [seekRequest, duration, useStoryboard, youtubeId]);

  // Sleep timer scheduling
  useEffect(() => {
    if (sleepTimerRef.current) {
      window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    if (typeof sleepOption === 'number') {
      sleepTimerRef.current = window.setTimeout(() => {
        if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
        setPlaying(false);
        setSleepOption(null);
        setSleepMessage('Sleep timer paused playback.');
      }, sleepOption * 60_000);
    }
    return () => {
      if (sleepTimerRef.current) window.clearTimeout(sleepTimerRef.current);
    };
  }, [sleepOption]);

  // Unlock AudioContext on first user gesture so Safari/iOS/Chrome/TV allow unmuted sound
  useEffect(() => {
    return unlockAudioOnFirstGesture();
  }, []);

  // Keep preference persisted & detect OS background suspension on mobile/Smart TV browsers
  useEffect(() => {
    saveBackgroundAudioPreference(backgroundAudio);
  }, [backgroundAudio]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        wasPlayingWhenHiddenRef.current = playing;
        if (backgroundAudio && playing && videoRef.current) {
          // Ensure playback stays active when moving to background tab / lock screen
          if (videoRef.current.paused) {
            void videoRef.current.play().catch(() => {
              setBgInterrupted(true);
            });
          }
        }
      } else {
        if (backgroundAudio && wasPlayingWhenHiddenRef.current) {
          const el = videoRef.current;
          if (el && el.paused && !el.ended) {
            setBgInterrupted(true);
          } else {
            setBgInterrupted(false);
          }
        }
        wasPlayingWhenHiddenRef.current = false;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [backgroundAudio, playing]);

  // Ambient auto-pause when tab is hidden or after 45 min of inactivity (skipped when Background Audio is ON)
  useEffect(() => {
    try {
      localStorage.setItem('kinoframe_ambient_autopause', ambientAutoPause ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    if (!ambientAutoPause || backgroundAudio || !playing) return;

    const pauseForAmbient = (reason: string) => {
      if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
      setPlaying(false);
      setSleepMessage(reason);
      onNotifyRef.current?.(reason);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        pauseForAmbient('Ambient auto-pause: tab moved to background.');
      }
    };

    let idleTimer = window.setTimeout(() => {
      pauseForAmbient('Ambient auto-pause: paused after 45 minutes idle.');
    }, 45 * 60_000);

    const resetIdle = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        pauseForAmbient('Ambient auto-pause: paused after 45 minutes idle.');
      }, 45 * 60_000);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('mousemove', resetIdle, { passive: true });
    window.addEventListener('keydown', resetIdle, { passive: true });
    window.addEventListener('touchstart', resetIdle, { passive: true });

    return () => {
      window.clearTimeout(idleTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('mousemove', resetIdle);
      window.removeEventListener('keydown', resetIdle);
      window.removeEventListener('touchstart', resetIdle);
    };
  }, [ambientAutoPause, backgroundAudio, playing]);

  const handleVideoEnded = useCallback(() => {
    if (looping) {
      setCurrentTime(0);
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
        void videoRef.current.play().catch(() => {});
      }
      setPlaying(true);
      return;
    }
    setPlaying(false);
    setControlsVisible(true);
    if (sleepOption === 'end') {
      setSleepOption(null);
      setSleepMessage('Paused at end of video (sleep timer).');
      return;
    }
    if (autoplay && nextVideo && onPlayNext) {
      // Advance immediately when hidden/locked so background audio queues never stall on throttled timers
      if (document.hidden && backgroundAudio) {
        onPlayNext(nextVideo);
      } else {
        setCountdown(5);
      }
    }
  }, [looping, sleepOption, autoplay, nextVideo, onPlayNext, backgroundAudio]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      if (nextVideo && onPlayNext) onPlayNext(nextVideo);
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((c) => (c === null ? null : c - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdown, nextVideo, onPlayNext]);

  useEffect(() => {
    if (!useStoryboard || !playing || youtubeId) return;
    const id = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + speed;
        if (next >= duration) {
          handleVideoEnded();
          return looping ? 0 : duration;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [useStoryboard, playing, speed, duration, youtubeId, handleVideoEnded, looping]);

  useEffect(() => {
    if (!onProgress) return;
    const timer = window.setInterval(() => {
      if (playing && currentTimeRef.current > 2) {
        onProgress(Math.floor(currentTimeRef.current));
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [onProgress, playing]);

  const bumpControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (playing) {
      hideTimer.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2800);
    }
  }, [playing]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    if (youtubeId || vimeoId) return;
    setCountdown(null);
    setSleepMessage(null);
    setControlsVisible(true);
    if (useStoryboard) {
      setPlaying((p) => {
        if (!p && currentTimeRef.current >= duration) {
          setCurrentTime(0);
        }
        return !p;
      });
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    resumeAudioContextOnGesture(el);
    if (el.paused) {
      setPlaybackError(null);
      el.volume = Math.max(0, Math.min(1, volume));
      el.muted = muted;
      void el.play().catch((err: unknown) => {
        const isNotAllowed =
          err instanceof DOMException && err.name === 'NotAllowedError';
        logMediaEvent('player', 'warn', 'play-rejected', video.id, {
          name: err instanceof Error ? err.name : 'UnknownError',
          message: err instanceof Error ? err.message : String(err),
        });
        if (isNotAllowed && !el.muted) {
          el.muted = true;
          setMuted(true);
          setAutoplayMutedNotice(true);
          void el.play().catch(() => {
            setPlaying(false);
            setControlsVisible(true);
          });
        } else {
          setPlaying(false);
          setControlsVisible(true);
        }
      });
    } else {
      el.pause();
    }
  }, [useStoryboard, youtubeId, vimeoId, duration, volume, muted, video.id]);

  const seekTo = useCallback(
    (nextTime: number) => {
      setCountdown(null);
      setSleepMessage(null);
      const clamped = Math.max(0, Math.min(duration || 1, nextTime));
      setCurrentTime(clamped);
      if (!useStoryboard && videoRef.current) {
        videoRef.current.currentTime = clamped;
      }
    },
    [duration, useStoryboard]
  );

  // Sync Media Session API (lock screen, notification shade, headphones, Smart TV remotes)
  useEffect(() => {
    updateMediaSessionMetadata({
      id: video.id,
      title: video.title,
      artist: video.channelName || 'KinoFrame',
      album: video.category || 'KinoFrame',
      artworkUrl: video.thumbnailUrl || undefined,
    });
  }, [video.id, video.title, video.channelName, video.category, video.thumbnailUrl]);

  useEffect(() => {
    updateMediaSessionPlaybackState(playing ? 'playing' : 'paused');
    if (playing) setBgInterrupted(false);
  }, [playing]);

  useEffect(() => {
    updateMediaSessionPosition({
      duration,
      position: currentTime,
      playbackRate: speed,
    });
  }, [duration, currentTime, speed]);

  useEffect(() => {
    return bindMediaSessionHandlers(
      {
        onPlay: () => {
          setBgInterrupted(false);
          const el = videoRef.current;
          if (el) {
            resumeAudioContextOnGesture(el);
            void el.play().catch(() => {});
          }
          setPlaying(true);
        },
        onPause: () => {
          videoRef.current?.pause();
          setPlaying(false);
        },
        onStop: () => {
          if (videoRef.current) {
            videoRef.current.pause();
            videoRef.current.currentTime = 0;
          }
          setCurrentTime(0);
          setPlaying(false);
        },
        onSeekBackward: (offset) => seekTo(currentTime - offset),
        onSeekForward: (offset) => seekTo(currentTime + offset),
        onSeekTo: (sec) => seekTo(sec),
        onPreviousTrack: () => {
          if (currentTime > 3 || !prevVideo || !onPlayPrev) {
            seekTo(0);
          } else {
            onPlayPrev(prevVideo);
          }
        },
        onNextTrack:
          nextVideo && onPlayNext ? () => onPlayNext(nextVideo) : undefined,
      },
      skipSeconds
    );
  }, [currentTime, prevVideo, nextVideo, onPlayPrev, onPlayNext, seekTo, skipSeconds]);

  const toggleMute = useCallback(() => {
    setAutoplayMutedNotice(false);
    resumeAudioContextOnGesture(videoRef.current);
    setMuted((prevMuted) => {
      const nextMuted = !prevMuted;
      let nextVol = volume;
      if (!nextMuted && nextVol === 0) {
        nextVol = 0.8;
        setVolume(0.8);
      }
      if (videoRef.current) {
        videoRef.current.muted = nextMuted;
        videoRef.current.volume = nextVol;
        if (!nextMuted && videoRef.current.paused && playing) {
          void videoRef.current.play().catch(() => {});
        }
      }
      saveAudioPreference({ volume: nextVol, muted: nextMuted });
      onAudioPrefsChange?.({ volume: nextVol, muted: nextMuted });
      return nextMuted;
    });
  }, [volume, playing, onAudioPrefsChange]);

  const unmuteFromBanner = useCallback(() => {
    const nextVol = volume > 0 ? volume : 0.8;
    setVolume(nextVol);
    setMuted(false);
    setAutoplayMutedNotice(false);
    saveAudioPreference({ volume: nextVol, muted: false });
    onAudioPrefsChange?.({ volume: nextVol, muted: false });
    const el = videoRef.current;
    if (el) {
      resumeAudioContextOnGesture(el);
      el.muted = false;
      el.volume = nextVol;
      if (el.paused) {
        void el.play().catch(() => {});
      }
    }
  }, [volume, onAudioPrefsChange]);

  const toggleAmbient = () => {
    setAmbientMode((prev) => {
      const next = !prev;
      saveAmbientPreference(next);
      onAudioPrefsChange?.({ ambientMode: next });
      return next;
    });
  };

  const handleEqPresetChange = (preset: EqPreset) => {
    resumeAudioContextOnGesture(videoRef.current);
    setEqPreset(preset);
    saveAudioPreference({ eqPreset: preset });
    onAudioPrefsChange?.({ eqPreset: preset });
  };

  const handleBoostChange = (pct: number) => {
    resumeAudioContextOnGesture(videoRef.current);
    const clamped = Math.max(100, Math.min(200, Math.round(pct)));
    setBoostPct(clamped);
    saveAudioPreference({ boostPct: clamped });
    onAudioPrefsChange?.({ boostPct: clamped });
  };

  const handleSnapshot = () => {
    const el = videoRef.current;
    if (!el || el.videoWidth === 0 || useStoryboard) {
      onNotify?.('Snapshot requires an active MP4 video stream.');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = el.videoWidth;
      canvas.height = el.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${video.id}_${Math.floor(el.currentTime)}s.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      onNotify?.(`Snapshot saved at ${formatClock(el.currentTime)}.`);
    } catch {
      onNotify?.('This remote video server blocks frame snapshots (CORS). Try a local upload.');
    }
  };

  const handleVolumeChange = (val: number) => {
    resumeAudioContextOnGesture(videoRef.current);
    const clamped = Math.max(0, Math.min(1, val));
    const nextMuted = clamped === 0;
    setVolume(clamped);
    setMuted(nextMuted);
    setAutoplayMutedNotice(false);
    saveAudioPreference({ volume: clamped, muted: nextMuted });
    onAudioPrefsChange?.({ volume: clamped, muted: nextMuted });
    if (videoRef.current) {
      videoRef.current.volume = clamped;
      videoRef.current.muted = nextMuted;
    }
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    setShowSpeedMenu(false);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleSkipIntervalChange = (sec: number) => {
    setSkipSeconds(sec);
    saveAudioPreference({ skipSeconds: sec });
    onAudioPrefsChange?.({ skipSeconds: sec });
    onNotify?.(`Seek skip interval set to ${sec}s.`);
  };

  const toggleNativePiP = async () => {
    const el = videoRef.current;
    if (!el) return;
    if (!('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled) {
      onNotify?.('Your browser does not support native Picture-in-Picture for this stream.');
      return;
    }
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setIsNativePiP(false);
      } else {
        await el.requestPictureInPicture();
        setIsNativePiP(true);
      }
    } catch {
      onNotify?.('Start playing the video first to enter Picture-in-Picture.');
    }
  };

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const onEnter = () => setIsNativePiP(true);
    const onLeave = () => setIsNativePiP(false);
    el.addEventListener('enterpictureinpicture', onEnter);
    el.addEventListener('leavepictureinpicture', onLeave);
    return () => {
      el.removeEventListener('enterpictureinpicture', onEnter);
      el.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, [video.id, useStoryboard]);

  const handleSubtitleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const { vttText, cues } = parseSubtitleFileToVtt(text);
      if (subtitleTrackUrl) URL.revokeObjectURL(subtitleTrackUrl);
      const blob = new Blob([vttText], { type: 'text/vtt' });
      setSubtitleTrackUrl(URL.createObjectURL(blob));
      setSubtitleLabel(file.name.slice(0, 32));
      setSubtitleCues(cues);
      setCaptionsEnabled(true);
      setShowCcMenu(false);
    } catch {
      // Ignore unreadable subtitle file
    }
  };

  useEffect(() => {
    if (youtubeId || vimeoId) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.tagName === 'SELECT'
      ) {
        return;
      }
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 't') {
        onToggleTheater();
      } else if (e.key.toLowerCase() === 'c' && subtitleCues.length > 0) {
        setCaptionsEnabled((v) => !v);
      } else if (e.key.toLowerCase() === 'j') {
        seekTo(currentTimeRef.current - skipSeconds);
      } else if (e.key.toLowerCase() === 'l') {
        seekTo(currentTimeRef.current + skipSeconds);
      } else if (e.shiftKey && e.key.toLowerCase() === 'n' && nextVideo && onPlayNext) {
        onPlayNext(nextVideo);
      } else if (e.key.toLowerCase() === 'i' && onMinimize) {
        onMinimize(Math.floor(currentTimeRef.current));
      } else if (e.key === 'ArrowRight') {
        seekTo(currentTimeRef.current + Math.min(skipSeconds, 10));
      } else if (e.key === 'ArrowLeft') {
        seekTo(currentTimeRef.current - Math.min(skipSeconds, 10));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [youtubeId, vimeoId, skipSeconds, togglePlay, toggleMute, onToggleTheater, onMinimize, seekTo, subtitleCues.length, nextVideo, onPlayNext]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="relative w-full">
      {/* Ambient cinema glow behind the player */}
      {ambientMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-4 sm:-inset-6 rounded-3xl overflow-hidden opacity-45 dark:opacity-55 blur-3xl saturate-150 -z-10 transition-opacity duration-500"
        >
          <ThumbnailArt
            src={video.thumbnailUrl}
            theme={video.thumbnailTheme}
            title=""
            category=""
          />
        </div>
      )}

      {youtubeId ? (
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black">
          <iframe
            src={`https://www.youtube.com/embed/${youtubeId}?rel=0&modestbranding=1&playsinline=1`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            allowFullScreen
            className="w-full h-full border-0"
          />
          {onMinimize && (
            <button
              type="button"
              onClick={() => onMinimize(0)}
              aria-label="Minimize to mini player"
              title="Mini player (I)"
              className="absolute top-3 right-3 z-20 w-9 h-9 rounded-lg bg-black/75 hover:bg-black text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : vimeoId ? (
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black">
          <iframe
            src={`https://player.vimeo.com/video/${vimeoId}?playsinline=1`}
            title={video.title}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
          {onMinimize && (
            <button
              type="button"
              onClick={() => onMinimize(0)}
              aria-label="Minimize to mini player"
              title="Mini player (I)"
              className="absolute top-3 right-3 z-20 w-9 h-9 rounded-lg bg-black/75 hover:bg-black text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <div
          ref={containerRef}
          onMouseMove={bumpControls}
          onTouchStart={bumpControls}
          onMouseLeave={() => playing && countdown === null && setControlsVisible(false)}
          className="group relative w-full aspect-video rounded-xl overflow-hidden bg-black select-none"
        >
          {playbackError ? (
            <div className="relative z-10 w-full h-full overflow-hidden bg-[#0a0a0d]">
              <div className="absolute inset-0 opacity-35">
                <ThumbnailArt
                  src={video.thumbnailUrl}
                  theme={video.thumbnailTheme}
                  title={video.title}
                  category={video.category}
                />
              </div>
              <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-6 text-center bg-black/55 backdrop-blur-[2px]">
                <AlertTriangle className="w-9 h-9 text-amber-400 mb-3" />
                <h3 className="font-display text-base sm:text-lg font-semibold text-white">
                  Video playback failed
                </h3>
                <p className="mt-1.5 max-w-md text-xs sm:text-sm text-white/80 leading-relaxed">
                  {playbackError}
                </p>
                {video.codecSummary && (
                  <p className="mt-1.5 text-[11px] font-mono text-white/55">
                    Stream info: {video.codecSummary}
                    {usingBackupSrc ? ' · Backup rendition also failed' : ''}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setUsingBackupSrc(false);
                      setPlaybackError(null);
                      setIsBuffering(true);
                      setRetryNonce((n) => n + 1);
                      hasAttemptedAutoplayRef.current = null;
                    }}
                    className="h-9 px-4 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry stream
                  </button>
                  {backupSrc && !usingBackupSrc && (
                    <button
                      type="button"
                      onClick={() => {
                        setUsingBackupSrc(true);
                        setPlaybackError(null);
                        setIsBuffering(true);
                        setRetryNonce((n) => n + 1);
                        hasAttemptedAutoplayRef.current = null;
                      }}
                      className="h-9 px-4 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      Try backup source
                    </button>
                  )}
                  {activeSrc && (
                    <a
                      href={activeSrc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-4 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open video in new tab
                    </a>
                  )}
                </div>
              </div>
            </div>
          ) : !useStoryboard && activeSrc ? (
            <video
              key={`${video.id}-${retryNonce}`}
              ref={videoRef}
              preload="auto"
              autoPlay
              loop={looping}
              playsInline
              muted={muted}
              crossOrigin={isKnownCors ? 'anonymous' : undefined}
              style={{
                filter: `brightness(${videoFilters.brightness}%) contrast(${videoFilters.contrast}%)`,
              }}
              onClick={() => {
                if (Date.now() < suppressClickUntilRef.current) return;
                togglePlay();
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                handleVideoSurfaceDoubleTap(e.clientX);
              }}
              onTouchEnd={(e) => {
                const touch = e.changedTouches?.[0];
                if (!touch) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const rel = (touch.clientX - rect.left) / (rect.width || 1);
                if (rel > 0.35 && rel < 0.65) return;
                const side: 'left' | 'right' = rel <= 0.35 ? 'left' : 'right';
                const now = Date.now();
                if (
                  lastTapRef.current &&
                  lastTapRef.current.side === side &&
                  now - lastTapRef.current.time < 320
                ) {
                  lastTapRef.current = null;
                  suppressClickUntilRef.current = now + 400;
                  handleVideoSurfaceDoubleTap(touch.clientX);
                } else {
                  lastTapRef.current = { side, time: now };
                }
              }}
              onPlay={() => {
                setPlaying(true);
                setCountdown(null);
                if (isPartyHost && !applyingRemoteSyncRef.current) {
                  onHostPlaybackChange?.({
                    isPlaying: true,
                    currentTimeSeconds: videoRef.current?.currentTime ?? currentTimeRef.current,
                  });
                }
              }}
              onPlaying={() => {
                if (stallTimerRef.current) {
                  window.clearTimeout(stallTimerRef.current);
                  stallTimerRef.current = null;
                }
                setPlaying(true);
                setIsBuffering(false);
                setPlaybackError(null);
                logMediaEvent('player', 'info', 'playing', video.id, {
                  src: activeSrc,
                  muted: videoRef.current?.muted,
                  volume: videoRef.current?.volume,
                  backup: usingBackupSrc,
                });
              }}
              onPause={() => {
                setPlaying(false);
                setControlsVisible(true);
                if (isPartyHost && !applyingRemoteSyncRef.current) {
                  onHostPlaybackChange?.({
                    isPlaying: false,
                    currentTimeSeconds: videoRef.current?.currentTime ?? currentTimeRef.current,
                  });
                }
              }}
              onWaiting={() => {
                setIsBuffering(true);
                logMediaEvent('player', 'warn', 'waiting', video.id, {
                  readyState: videoRef.current?.readyState,
                  networkState: videoRef.current?.networkState,
                });
              }}
              onStalled={() => {
                setIsBuffering(true);
                logMediaEvent('player', 'warn', 'stalled', video.id, {
                  src: activeSrc,
                  readyState: videoRef.current?.readyState,
                  networkState: videoRef.current?.networkState,
                });
                if (!stallTimerRef.current) {
                  stallTimerRef.current = window.setTimeout(() => {
                    stallTimerRef.current = null;
                    const el = videoRef.current;
                    if (el && el.readyState < 3 && !el.paused) {
                      tryBackupOrShowError(
                        'Stream stalled while buffering. Check your connection or retry.',
                        'stalled'
                      );
                    }
                  }, 12_000);
                }
              }}
              onAbort={() => {
                logMediaEvent('player', 'warn', 'abort', video.id, {
                  src: activeSrc,
                  networkState: videoRef.current?.networkState,
                });
                setIsBuffering(false);
              }}
              onCanPlay={(e) => {
                if (stallTimerRef.current) {
                  window.clearTimeout(stallTimerRef.current);
                  stallTimerRef.current = null;
                }
                setIsBuffering(false);
                logMediaEvent('player', 'info', 'canplay', video.id, {
                  src: e.currentTarget.currentSrc || activeSrc,
                  duration: e.currentTarget.duration,
                  muted: e.currentTarget.muted,
                });
              }}
              onEnded={handleVideoEnded}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (el.duration && Number.isFinite(el.duration)) {
                  setDuration(el.duration);
                }
                const startTarget =
                  typeof video.clipStartSeconds === 'number'
                    ? video.clipStartSeconds
                    : initialTime;
                if (startTarget > 0 && startTarget < el.duration) {
                  el.currentTime = startTarget;
                }
                el.volume = Math.max(0, Math.min(1, volume));
                el.muted = muted;
                el.playbackRate = speed;

                const attemptKey = `${video.id}-${retryNonce}`;
                if (hasAttemptedAutoplayRef.current === attemptKey) return;
                hasAttemptedAutoplayRef.current = attemptKey;

                void el.play().catch((err: unknown) => {
                  const isNotAllowed =
                    err instanceof DOMException && err.name === 'NotAllowedError';
                  logMediaEvent('player', 'warn', 'autoplay-blocked', video.id, {
                    name: err instanceof Error ? err.name : 'UnknownError',
                    message: err instanceof Error ? err.message : String(err),
                  });
                  if (isNotAllowed && !el.muted) {
                    el.muted = true;
                    setMuted(true);
                    setAutoplayMutedNotice(true);
                    void el.play().catch(() => {
                      setPlaying(false);
                      setControlsVisible(true);
                    });
                  } else {
                    setPlaying(false);
                    setControlsVisible(true);
                  }
                });
              }}
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                const t = el.currentTime;
                if (loopA !== null && loopB !== null && loopB > loopA && t >= loopB) {
                  el.currentTime = loopA;
                  setCurrentTime(loopA);
                  return;
                }
                if (
                  typeof video.clipEndSeconds === 'number' &&
                  video.clipEndSeconds > (video.clipStartSeconds ?? 0) &&
                  t >= video.clipEndSeconds
                ) {
                  if (looping) {
                    const start = video.clipStartSeconds ?? 0;
                    el.currentTime = start;
                    setCurrentTime(start);
                  } else {
                    el.pause();
                    handleVideoEnded();
                  }
                  return;
                }
                setCurrentTime(t);
              }}
              onSeeked={(e) => {
                if (isPartyHost && !applyingRemoteSyncRef.current) {
                  onHostPlaybackChange?.({
                    currentTimeSeconds: e.currentTarget.currentTime,
                  });
                }
              }}
              onError={(e) => {
                const msg = getMediaErrorMessage(
                  e.currentTarget.error,
                  normalizedPrimary.upgradedFromHttp
                );
                logMediaEvent('player', 'error', 'error', video.id, {
                  src: activeSrc,
                  code: e.currentTarget.error?.code,
                  message: msg,
                  networkState: e.currentTarget.networkState,
                });
                tryBackupOrShowError(msg, 'error');
              }}
              className="relative z-0 w-full h-full object-contain bg-black cursor-pointer"
            >
              {video.localBlobUrl ? (
                <source src={activeSrc} />
              ) : (
                <>
                  <source
                    src={activeSrc}
                    type={
                      video.mimeType && !usingBackupSrc
                        ? video.mimeType
                        : activeSrc.toLowerCase().endsWith('.webm')
                        ? 'video/webm'
                        : 'video/mp4'
                    }
                    onError={
                      !webmSrc && !backupSrc
                        ? () => {
                            const msg = getMediaErrorMessage(
                              videoRef.current?.error ?? null,
                              normalizedPrimary.upgradedFromHttp
                            );
                            logMediaEvent('player', 'error', 'source-failed', video.id, {
                              src: activeSrc,
                              message: msg,
                            });
                            tryBackupOrShowError(msg, 'source-failed');
                          }
                        : undefined
                    }
                  />
                  {backupSrc && !usingBackupSrc && (
                    <source src={backupSrc} type="video/mp4" />
                  )}
                  {webmSrc && (
                    <source
                      src={webmSrc}
                      type="video/webm"
                      onError={() => {
                        const msg = getMediaErrorMessage(
                          videoRef.current?.error ?? null,
                          normalizedPrimary.upgradedFromHttp
                        );
                        logMediaEvent('player', 'error', 'all-sources-failed', video.id, {
                          src: activeSrc,
                          webmSrc,
                          message: msg,
                        });
                        tryBackupOrShowError(msg, 'all-sources-failed');
                      }}
                    />
                  )}
                </>
              )}
            </video>
          ) : (
            <div
              onClick={togglePlay}
              className="relative z-0 w-full h-full overflow-hidden cursor-pointer bg-[#0a0a0d]"
            >
              <div className={`w-full h-full ${playing ? 'animate-ken-burns' : ''}`}>
                <ThumbnailArt
                  src={video.thumbnailUrl}
                  theme={video.thumbnailTheme}
                  title={video.title}
                  category={video.category}
                />
              </div>
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25" />
              <div className="absolute top-4 left-4 flex items-center gap-2 z-20">
                <span className="pointer-events-none text-xs font-medium text-white/85 bg-black/55 backdrop-blur-sm px-2.5 py-1 rounded-md">
                  Visual preview mode
                </span>
                {video.embedType === 'mp4' && activeSrc && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setUseStoryboard(false);
                      setPlaybackError(null);
                      setRetryNonce((n) => n + 1);
                    }}
                    className="text-xs font-medium text-white bg-[#e11d48] hover:bg-[#be123c] px-2.5 py-1 rounded-md transition-colors cursor-pointer"
                  >
                    Retry stream
                  </button>
                )}
              </div>
            </div>
          )}

          {isBuffering && !playbackError && !useStoryboard && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/15">
              <Loader2 className="w-10 h-10 text-white animate-spin drop-shadow-lg" />
            </div>
          )}

          {tapSeekFeedback && (
            <div
              key={tapSeekFeedback.nonce}
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 px-4 py-2 rounded-full bg-black/75 text-white text-sm font-semibold font-mono-num shadow-lg ${
                tapSeekFeedback.side === 'left' ? 'left-8' : 'right-8'
              }`}
            >
              {tapSeekFeedback.side === 'left'
                ? `−${tapSeekFeedback.seconds}s`
                : `+${tapSeekFeedback.seconds}s`}
            </div>
          )}

          {activeCueText && !playbackError && (
            <div className="pointer-events-none absolute inset-x-6 bottom-20 z-20 flex justify-center">
              <span
                className={`max-w-2xl px-3.5 py-1.5 rounded-md font-medium leading-snug text-center whitespace-pre-line shadow-lg ${
                  subtitleStyle.size === 'sm'
                    ? 'text-xs sm:text-sm'
                    : subtitleStyle.size === 'lg'
                    ? 'text-base sm:text-xl'
                    : subtitleStyle.size === 'xl'
                    ? 'text-lg sm:text-2xl'
                    : 'text-sm sm:text-base'
                } ${
                  subtitleStyle.color === 'yellow'
                    ? 'text-yellow-300'
                    : subtitleStyle.color === 'cyan'
                    ? 'text-cyan-300'
                    : 'text-white'
                } ${
                  subtitleStyle.bg === 'dark'
                    ? 'bg-black/85'
                    : subtitleStyle.bg === 'translucent'
                    ? 'bg-black/45 backdrop-blur-sm'
                    : subtitleStyle.bg === 'outline'
                    ? 'bg-transparent [text-shadow:0_2px_4px_rgba(0,0,0,0.95),0_0_2px_rgba(0,0,0,1)]'
                    : 'bg-transparent'
                }`}
              >
                {activeCueText}
              </span>
            </div>
          )}

          {autoplayMutedNotice && !useStoryboard && !playbackError && (
            <button
              type="button"
              onClick={unmuteFromBanner}
              aria-label="Unmute video sound"
              className="absolute top-4 left-4 z-30 h-9 px-3.5 rounded-full bg-[#e11d48] hover:bg-[#be123c] text-white text-xs font-semibold flex items-center gap-2 shadow-lg transition-colors cursor-pointer"
            >
              <VolumeX className="w-4 h-4" />
              <span>Tap to unmute</span>
            </button>
          )}

          {usingBackupSrc && !playbackError && !useStoryboard && (
            <div className="pointer-events-none absolute top-4 right-4 z-20 px-2.5 py-1 rounded-md bg-amber-500/90 text-zinc-950 text-[11px] font-semibold shadow">
              Backup rendition active
            </div>
          )}

          {floatingBursts.length > 0 && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
              {floatingBursts.map((b) => (
                <span
                  key={b.id}
                  className="absolute bottom-20 text-3xl animate-bounce drop-shadow-lg"
                  style={{ left: `${b.leftPct}%` }}
                >
                  {b.emoji}
                </span>
              ))}
            </div>
          )}

          {endScreenVideos.length > 0 &&
            duration > 20 &&
            currentTime >= duration - 15 &&
            countdown === null &&
            !playbackError && (
              <div className="absolute right-4 bottom-20 z-20 hidden sm:flex flex-col gap-2 max-w-[230px]">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-white/80 drop-shadow">
                  Up next from creator
                </div>
                {endScreenVideos.slice(0, 2).map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onPlayNext?.(rec)}
                    className="group/end flex items-center gap-2 p-1.5 rounded-lg bg-black/80 hover:bg-[#e11d48] text-left text-white backdrop-blur-sm border border-white/15 transition-colors cursor-pointer"
                  >
                    <div className="w-16 aspect-video rounded overflow-hidden shrink-0 bg-zinc-900">
                      <ThumbnailArt
                        src={rec.thumbnailUrl}
                        theme={rec.thumbnailTheme}
                        title={rec.title}
                        category={rec.category}
                      />
                    </div>
                    <span className="text-[11px] font-medium line-clamp-2 leading-tight">
                      {rec.title}
                    </span>
                  </button>
                ))}
              </div>
            )}

          {sleepMessage && (
            <div className="absolute top-4 right-4 z-30 px-3 py-1.5 rounded-lg bg-black/80 text-white text-xs font-medium">
              {sleepMessage}
            </div>
          )}

          {bgInterrupted && !playing && !playbackError && (
            <div className="absolute top-4 left-4 right-4 sm:right-auto z-30 flex items-center gap-3 px-3.5 py-2 rounded-xl bg-black/85 border border-white/15 text-white text-xs shadow-xl backdrop-blur-sm">
              <Headphones className="w-4 h-4 text-[#fb7185] shrink-0" />
              <span className="min-w-0">
                {mediaCaps.isSmartTv
                  ? 'TV browser paused background playback.'
                  : mediaCaps.isIos
                    ? 'iOS paused audio when the screen locked or tab hid.'
                    : 'Your browser paused background audio to save power.'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setBgInterrupted(false);
                  togglePlay();
                }}
                className="h-7 px-3 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-white font-semibold shrink-0 cursor-pointer"
              >
                Resume
              </button>
            </div>
          )}

          {/* Custom Skip Intro button */}
          {!playbackError &&
            countdown === null &&
            video.introEndSeconds &&
            video.introEndSeconds > 0 &&
            currentTime >= 1 &&
            currentTime < video.introEndSeconds && (
              <button
                type="button"
                onClick={() => {
                  seekTo(video.introEndSeconds!);
                  onNotify?.(`Skipped intro to ${formatClock(video.introEndSeconds!)}.`);
                }}
                className="absolute right-4 bottom-20 z-30 h-9 px-3.5 rounded-lg bg-black/85 hover:bg-[#e11d48] text-white text-xs font-semibold border border-white/25 flex items-center gap-1.5 shadow-xl transition-colors cursor-pointer"
              >
                <span>Skip intro</span>
                <SkipForward className="w-3.5 h-3.5 fill-white" />
              </button>
            )}

          {/* Autoplay Up Next Countdown Overlay */}
          {countdown !== null && nextVideo && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
              <div className="max-w-md w-full flex flex-col items-center text-center text-white">
                <div className="text-xs font-medium text-white/75 mb-2 font-mono-num">
                  Up next in {countdown}s
                </div>
                <div className="w-full aspect-video max-w-[260px] rounded-lg overflow-hidden mb-3 border border-white/15">
                  <ThumbnailArt
                    src={nextVideo.thumbnailUrl}
                    theme={nextVideo.thumbnailTheme}
                    title={nextVideo.title}
                    category={nextVideo.category}
                  />
                </div>
                <div className="font-display text-base font-semibold leading-snug line-clamp-2 mb-1">
                  {nextVideo.title}
                </div>
                <div className="text-xs text-white/70 mb-4">{nextVideo.channelName}</div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCountdown(null)}
                    className="h-9 px-4 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCountdown(null);
                      onPlayNext?.(nextVideo);
                    }}
                    className="h-9 px-4 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    Play now
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Center play button — stops above bottom controls bar so it never blocks controls */}
          {!playing && !playbackError && countdown === null && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label="Play video"
              className="absolute inset-x-0 top-0 bottom-16 z-10 flex items-center justify-center bg-black/20 cursor-pointer"
            >
              <span className="w-16 h-16 rounded-full bg-[#e11d48] text-white flex items-center justify-center shadow-2xl transition-transform hover:scale-105">
                <Play className="w-7 h-7 fill-white ml-0.5" />
              </span>
            </button>
          )}

          {/* Bottom control bar */}
          {!playbackError && (
          <div
            className={`absolute inset-x-0 bottom-0 z-30 pt-12 pb-3 px-3 sm:px-4 bg-gradient-to-t from-black/90 via-black/55 to-transparent transition-opacity duration-200 ${
              controlsVisible || !playing
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <div
              className="relative flex items-center mb-2.5 pt-2"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                setHoverPct(pct * 100);
                setHoverTime(pct * duration);
              }}
              onMouseLeave={() => setHoverTime(null)}
            >
              {hoverTime !== null && (
                <div
                  className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-black/85 text-white text-[11px] font-mono-num whitespace-nowrap z-20"
                  style={{ left: `${Math.max(8, Math.min(92, hoverPct))}%` }}
                >
                  {formatClock(hoverTime)}
                  {hoveredChapter ? ` · ${hoveredChapter.label}` : ''}
                </div>
              )}

              {/* A-B Loop shaded range overlay */}
              {loopA !== null && loopB !== null && loopB > loopA && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -translate-y-0.5 h-2 rounded-full bg-amber-400/55 z-[5]"
                  style={{
                    left: `${(loopA / Math.max(1, duration)) * 100}%`,
                    width: `${((loopB - loopA) / Math.max(1, duration)) * 100}%`,
                  }}
                />
              )}

              {/* Chapter ticks */}
              {chapters.length > 0 &&
                chapters.slice(1).map((ch) => {
                  const leftPct = (ch.start / Math.max(1, duration)) * 100;
                  return (
                    <span
                      key={ch.start}
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 translate-y-[1px] w-[3px] h-2 bg-black/80 z-10 rounded-full"
                      style={{ left: `${leftPct}%` }}
                    />
                  );
                })}

              {/* Timestamped Emoji Reaction markers */}
              {reactions.slice(0, 40).map((rxn) => {
                const leftPct = Math.max(
                  2,
                  Math.min(98, (rxn.timestampSeconds / Math.max(1, duration)) * 100)
                );
                return (
                  <button
                    key={rxn.id}
                    type="button"
                    onClick={() => seekTo(rxn.timestampSeconds)}
                    title={`${rxn.emoji} at ${formatClock(rxn.timestampSeconds)}`}
                    className="absolute -top-3.5 -translate-x-1/2 text-[11px] leading-none hover:scale-125 transition-transform z-20 cursor-pointer"
                    style={{ left: `${leftPct}%` }}
                  >
                    {rxn.emoji}
                  </button>
                );
              })}

              <input
                type="range"
                min={0}
                max={Math.max(1, duration)}
                step={0.1}
                value={currentTime}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label="Seek timeline"
                className="relative z-10 w-full h-1.5 appearance-none rounded-full bg-white/25 cursor-pointer accent-[#e11d48]"
                style={{
                  background: `linear-gradient(to right, #e11d48 ${progressPct}%, rgba(255,255,255,0.28) ${progressPct}%)`,
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-0.5 sm:gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? 'Pause' : 'Play'}
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  {playing ? (
                    <Pause className="w-5 h-5 fill-white" />
                  ) : (
                    <Play className="w-5 h-5 fill-white ml-0.5" />
                  )}
                </button>

                {nextVideo && onPlayNext && (
                  <button
                    type="button"
                    onClick={() => onPlayNext(nextVideo)}
                    aria-label="Play next video"
                    title="Next video"
                    className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4 fill-white" />
                  </button>
                )}

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                    title={muted || volume === 0 ? 'Unmute (M)' : 'Mute (M)'}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer ${
                      muted || volume === 0 ? 'text-[#fb7185]' : 'text-white'
                    }`}
                  >
                    {muted || volume === 0 ? (
                      <VolumeX className="w-5 h-5" />
                    ) : (
                      <Volume2 className="w-5 h-5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="Volume"
                    className="hidden sm:block w-14 h-1 accent-white cursor-pointer"
                  />
                </div>

                <span className="text-xs font-mono-num text-white/90 whitespace-nowrap ml-1">
                  {formatClock(currentTime)} <span className="text-white/50">/</span>{' '}
                  {formatClock(duration)}
                </span>
                {activeChapter && (
                  <span className="hidden md:inline text-xs text-white/75 truncate max-w-[180px] ml-2">
                    · {activeChapter.label}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (loopA === null) {
                      setLoopA(Math.floor(currentTime));
                      onNotify?.(`Loop point A set at ${formatClock(currentTime)}.`);
                    } else if (loopB === null) {
                      if (currentTime > loopA + 1) {
                        setLoopB(Math.floor(currentTime));
                        onNotify?.(
                          `A-B loop active (${formatClock(loopA)} – ${formatClock(currentTime)}).`
                        );
                      } else {
                        setLoopA(null);
                      }
                    } else {
                      setLoopA(null);
                      setLoopB(null);
                      onNotify?.('A-B loop cleared.');
                    }
                  }}
                  title={
                    loopA === null
                      ? 'Set A-B loop start (A)'
                      : loopB === null
                      ? `Set A-B loop end (A=${formatClock(loopA)})`
                      : `Clear A-B loop (${formatClock(loopA)}–${formatClock(loopB)})`
                  }
                  className={`flex h-8 px-1.5 rounded-md text-[11px] font-mono-num font-semibold items-center justify-center hover:bg-white/15 cursor-pointer ${
                    loopA !== null ? 'text-amber-400' : 'text-white/80'
                  }`}
                >
                  {loopA === null ? 'A-B' : loopB === null ? 'A→?' : 'A⇄B'}
                </button>

                <button
                  type="button"
                  onClick={() => setLooping((l) => !l)}
                  aria-label={looping ? 'Disable single-video loop' : 'Loop single video'}
                  title={looping ? 'Loop on (single video)' : 'Loop video'}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer ${
                    looping ? 'text-[#fb7185]' : ''
                  }`}
                >
                  {looping ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
                </button>

                {onToggleShuffle && (
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    aria-label={shuffleEnabled ? 'Disable shuffle' : 'Shuffle Up next'}
                    title={shuffleEnabled ? 'Shuffle on' : 'Shuffle playlist'}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer ${
                      shuffleEnabled ? 'text-[#fb7185]' : ''
                    }`}
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                )}

                {/* PNG Frame Snapshot */}
                <button
                  type="button"
                  onClick={handleSnapshot}
                  aria-label="Save current frame as PNG"
                  title="Save frame snapshot (PNG)"
                  className="flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/15 cursor-pointer text-white/85"
                >
                  <Camera className="w-4 h-4" />
                </button>

                {/* Equalizer & Volume Boost (100%–200%) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAudioMenu((v) => !v);
                      setShowCcMenu(false);
                      setShowSleepMenu(false);
                      setShowSpeedMenu(false);
                    }}
                    aria-label="Audio equalizer and volume boost"
                    title="Equalizer & boost"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer ${
                      eqPreset !== 'flat' || boostPct > 100 ? 'text-[#fb7185]' : ''
                    }`}
                  >
                    <Sliders className="w-4 h-4" />
                  </button>
                  {showAudioMenu && (
                    <div className="absolute right-0 bottom-10 w-56 rounded-xl bg-[#141418]/95 border border-white/15 p-3 shadow-2xl z-40 space-y-3">
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-medium text-white/85 mb-1">
                          <span>Volume boost</span>
                          <span className="font-mono-num text-[#fb7185]">{boostPct}%</span>
                        </div>
                        <input
                          type="range"
                          min={100}
                          max={200}
                          step={10}
                          value={boostPct}
                          onChange={(e) => handleBoostChange(Number(e.target.value))}
                          className="w-full accent-[#e11d48] cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="text-[10px] uppercase tracking-wide text-white/50">
                          EQ preset
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {EQ_PRESETS.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleEqPresetChange(p.id)}
                              className={`px-2 py-1.5 rounded-md text-[11px] font-medium text-left cursor-pointer ${
                                eqPreset === p.id
                                  ? 'bg-[#e11d48] text-white'
                                  : 'bg-white/10 text-white/80 hover:bg-white/20'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      {audioBoostUnavailable && (
                        <p className="text-[10px] text-amber-300 leading-snug">
                          Web Audio EQ &amp; boost are skipped on non-CORS remote streams so native sound stays enabled. Works fully on CORS-enabled or local uploads.
                        </p>
                      )}
                      <div className="pt-2 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            setBackgroundAudio((prev) => {
                              const next = !prev;
                              onNotify?.(
                                next
                                  ? 'Background audio enabled (lock screen & tab controls active).'
                                  : 'Background audio disabled.'
                              );
                              return next;
                            });
                          }}
                          className="w-full px-2 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-medium flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 text-white/90">
                            <Headphones className="w-3.5 h-3.5 text-[#fb7185]" />
                            Background audio
                          </span>
                          <span
                            className={`text-[10px] font-semibold ${
                              backgroundAudio ? 'text-emerald-400' : 'text-white/45'
                            }`}
                          >
                            {backgroundAudio ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </div>
                      <div className="pt-2 border-t border-white/10 space-y-2">
                        <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-white/50">
                          <span>Picture filters</span>
                          {(videoFilters.brightness !== 100 || videoFilters.contrast !== 100) && (
                            <button
                              type="button"
                              onClick={() => updateVideoFilters({ brightness: 100, contrast: 100 })}
                              className="text-[#fb7185] hover:underline normal-case cursor-pointer"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] text-white/80 mb-0.5">
                            <span>Brightness</span>
                            <span className="font-mono-num">{videoFilters.brightness}%</span>
                          </div>
                          <input
                            type="range"
                            min={50}
                            max={150}
                            step={5}
                            value={videoFilters.brightness}
                            onChange={(e) =>
                              updateVideoFilters({ brightness: Number(e.target.value) })
                            }
                            className="w-full accent-[#e11d48] cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] text-white/80 mb-0.5">
                            <span>Contrast</span>
                            <span className="font-mono-num">{videoFilters.contrast}%</span>
                          </div>
                          <input
                            type="range"
                            min={50}
                            max={150}
                            step={5}
                            value={videoFilters.contrast}
                            onChange={(e) =>
                              updateVideoFilters({ contrast: Number(e.target.value) })
                            }
                            className="w-full accent-[#e11d48] cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Captions / VTT Subtitle Track Menu */}
                <div className="relative">
                  <input
                    ref={subtitleInputRef}
                    type="file"
                    accept=".vtt,.srt,text/vtt"
                    className="hidden"
                    onChange={(e) => void handleSubtitleFile(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowCcMenu((v) => !v);
                      setShowAudioMenu(false);
                      setShowSleepMenu(false);
                      setShowSpeedMenu(false);
                    }}
                    aria-label="Captions and subtitles"
                    title="Captions (C)"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer ${
                      subtitleCues.length > 0 && captionsEnabled ? 'text-[#fb7185]' : ''
                    }`}
                  >
                    <Subtitles className="w-4 h-4" />
                  </button>
                  {showCcMenu && (
                    <div className="absolute right-0 bottom-10 w-44 rounded-lg bg-[#141418]/95 border border-white/15 py-1.5 shadow-xl z-40">
                      <div className="px-3 py-1 text-[10px] font-medium text-white/50">
                        Subtitles / CC
                      </div>
                      {subtitleCues.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setCaptionsEnabled((v) => !v);
                              setShowCcMenu(false);
                            }}
                            className="w-full px-3 py-1.5 text-left text-xs text-white hover:bg-white/10 cursor-pointer flex items-center justify-between"
                          >
                            <span className="truncate">{subtitleLabel || 'Uploaded track'}</span>
                            <span className="text-[#fb7185] font-medium">
                              {captionsEnabled ? 'On' : 'Off'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (subtitleTrackUrl) URL.revokeObjectURL(subtitleTrackUrl);
                              setSubtitleTrackUrl(null);
                              setSubtitleCues([]);
                              setSubtitleLabel('');
                              setShowCcMenu(false);
                            }}
                            className="w-full px-3 py-1.5 text-left text-xs text-white/65 hover:bg-white/10 cursor-pointer"
                          >
                            Remove track
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => subtitleInputRef.current?.click()}
                        className="w-full px-3 py-1.5 text-left text-xs text-[#fb7185] hover:bg-white/10 font-medium cursor-pointer"
                      >
                        Upload .VTT or .SRT
                      </button>
                      {onToggleTranscript && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowCcMenu(false);
                            onToggleTranscript();
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-white/85 hover:bg-white/10 cursor-pointer"
                        >
                          Open transcript
                        </button>
                      )}
                      <div className="mt-1.5 pt-2 px-3 pb-1 border-t border-white/10 space-y-2">
                        <div className="text-[10px] uppercase tracking-wide text-white/50">
                          Caption style
                        </div>
                        <div className="flex items-center gap-1">
                          {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => updateSubtitleStyle({ size: sz })}
                              className={`flex-1 py-1 rounded text-[10px] font-semibold uppercase cursor-pointer ${
                                subtitleStyle.size === sz
                                  ? 'bg-[#e11d48] text-white'
                                  : 'bg-white/10 text-white/75 hover:bg-white/20'
                              }`}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          {(['white', 'yellow', 'cyan'] as const).map((col) => (
                            <button
                              key={col}
                              type="button"
                              onClick={() => updateSubtitleStyle({ color: col })}
                              className={`flex-1 py-1 rounded text-[10px] font-medium capitalize cursor-pointer ${
                                subtitleStyle.color === col
                                  ? 'bg-[#e11d48] text-white'
                                  : 'bg-white/10 text-white/75 hover:bg-white/20'
                              }`}
                            >
                              {col}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              { id: 'dark', label: 'Solid' },
                              { id: 'translucent', label: 'Soft' },
                              { id: 'outline', label: 'Outline' },
                              { id: 'none', label: 'None' },
                            ] as const
                          ).map((bg) => (
                            <button
                              key={bg.id}
                              type="button"
                              onClick={() => updateSubtitleStyle({ bg: bg.id })}
                              className={`py-1 rounded text-[10px] font-medium cursor-pointer ${
                                subtitleStyle.bg === bg.id
                                  ? 'bg-[#e11d48] text-white'
                                  : 'bg-white/10 text-white/75 hover:bg-white/20'
                              }`}
                            >
                              {bg.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {onOpenShortcuts && (
                  <button
                    type="button"
                    onClick={onOpenShortcuts}
                    aria-label="Keyboard shortcuts"
                    title="Keyboard shortcuts (?)"
                    className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/15 cursor-pointer text-white/75"
                  >
                    <Keyboard className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleAmbient}
                  aria-label={ambientMode ? 'Disable ambient glow' : 'Enable ambient glow'}
                  title={ambientMode ? 'Ambient glow on' : 'Ambient glow off'}
                  className={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/15 cursor-pointer ${
                    ambientMode ? 'text-[#fb7185]' : 'text-white/70'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                </button>

                {/* Sleep timer menu */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSleepMenu((v) => !v);
                      setShowAudioMenu(false);
                      setShowCcMenu(false);
                      setShowSpeedMenu(false);
                    }}
                    aria-label="Sleep timer"
                    title={
                      sleepOption
                        ? `Sleep timer: ${sleepOption}`
                        : ambientAutoPause
                        ? 'Sleep timer (Ambient auto-pause on)'
                        : 'Sleep timer'
                    }
                    className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer ${
                      sleepOption || ambientAutoPause ? 'text-[#fb7185]' : ''
                    }`}
                  >
                    <Moon className="w-4 h-4" />
                  </button>
                  {showSleepMenu && (
                    <div className="absolute right-0 bottom-10 w-44 rounded-lg bg-[#141418]/95 border border-white/15 py-1 shadow-xl z-40">
                      <div className="px-3 py-1 text-[10px] font-medium text-white/50">
                        Sleep timer
                      </div>
                      {SLEEP_OPTIONS.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            setSleepOption(opt.minutes);
                            setShowSleepMenu(false);
                            setSleepMessage(null);
                          }}
                          className={`w-full px-3 py-1.5 text-left text-xs hover:bg-white/10 cursor-pointer ${
                            sleepOption === opt.minutes
                              ? 'text-[#fb7185] font-semibold'
                              : 'text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                      <div className="mt-1 pt-1 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            setAmbientAutoPause((prev) => {
                              const next = !prev;
                              onNotify?.(
                                next
                                  ? 'Ambient auto-pause enabled (tab hidden or 45m idle).'
                                  : 'Ambient auto-pause disabled.'
                              );
                              return next;
                            });
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs hover:bg-white/10 cursor-pointer flex items-center justify-between gap-2"
                        >
                          <span className="text-white/90">Ambient auto-pause</span>
                          <span
                            className={`text-[10px] font-semibold ${
                              ambientAutoPause ? 'text-[#fb7185]' : 'text-white/45'
                            }`}
                          >
                            {ambientAutoPause ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Speed menu */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSpeedMenu((v) => !v);
                      setShowAudioMenu(false);
                      setShowCcMenu(false);
                      setShowSleepMenu(false);
                    }}
                    aria-label="Playback speed"
                    className="h-8 px-1.5 rounded-md text-xs font-mono-num hover:bg-white/15 cursor-pointer"
                  >
                    {speed}x
                  </button>
                  {showSpeedMenu && (
                    <div className="absolute right-0 bottom-10 w-36 rounded-lg bg-[#141418]/95 border border-white/15 py-1.5 shadow-xl z-40">
                      <div className="px-3 py-1 text-[10px] font-medium text-white/50">
                        Speed
                      </div>
                      {SPEEDS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => handleSpeedChange(s)}
                          className={`w-full px-3 py-1 text-left text-xs font-mono-num hover:bg-white/10 cursor-pointer ${
                            s === speed ? 'text-[#fb7185] font-semibold' : 'text-white'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                      <div className="mt-1 pt-1 border-t border-white/10 px-3 py-1 text-[10px] font-medium text-white/50">
                        Skip step (J / L)
                      </div>
                      <div className="px-2 pb-1 grid grid-cols-2 gap-1">
                        {SKIP_INTERVALS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => handleSkipIntervalChange(sec)}
                            className={`py-1 rounded text-[11px] font-mono-num cursor-pointer ${
                              skipSeconds === sec
                                ? 'bg-[#e11d48] text-white font-semibold'
                                : 'bg-white/10 text-white/80 hover:bg-white/20'
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {!useStoryboard && !youtubeId && !vimeoId && (
                  <button
                    type="button"
                    onClick={() => void toggleNativePiP()}
                    aria-label={isNativePiP ? 'Exit Picture-in-Picture' : 'Browser Picture-in-Picture'}
                    title="Picture-in-Picture (pop out)"
                    className={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/15 cursor-pointer ${
                      isNativePiP ? 'text-[#fb7185]' : ''
                    }`}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}

                {onMinimize && (
                  <button
                    type="button"
                    onClick={() => onMinimize(Math.floor(currentTimeRef.current))}
                    aria-label="Minimize to mini player"
                    title="Mini player (I)"
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleTheater}
                  aria-label={theaterMode ? 'Exit theater mode' : 'Theater mode'}
                  title={theaterMode ? 'Default view (T)' : 'Theater mode (T)'}
                  className="hidden lg:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  <RectangleHorizontal
                    className={`w-4 h-4 ${theaterMode ? 'text-[#fb7185]' : ''}`}
                  />
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize className="w-4 h-4" />
                  ) : (
                    <Maximize className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
          )}
        </div>
      )}
    </div>
  );
}
