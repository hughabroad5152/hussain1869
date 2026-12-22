import { useEffect, useRef, useState } from 'react';
import { extractVideoFramePoster } from '../lib/videoFramePoster';
import { ThumbnailTheme } from '../types';
import { ThumbnailArt } from './ThumbnailArt';

interface VideoFramePosterProps {
  videoUrl?: string;
  preferredTime?: number;
  title: string;
  theme: ThumbnailTheme;
  category?: string;
  fallbackSrc?: string;
  className?: string;
  imgClassName?: string;
}

/**
 * Displays a real frame extracted from inside the video itself (no external poster image).
 * Falls back to a seek-and-frozen muted <video> if CORS blocks canvas capture.
 */
export function VideoFramePoster({
  videoUrl,
  preferredTime = 0.5,
  title,
  theme,
  category,
  fallbackSrc,
  className = '',
  imgClassName = '',
}: VideoFramePosterProps) {
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<'loading' | 'extracted' | 'video-freeze' | 'fallback'>('loading');
  const [seekTime, setSeekTime] = useState(preferredTime);
  const [freezeFailed, setFreezeFailed] = useState(false);
  const freezeVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setFreezeFailed(false);
    setFrameUrl(null);
    if (!videoUrl) {
      setMode('fallback');
      return;
    }

    const controller = new AbortController();
    setMode('loading');

    void extractVideoFramePoster(videoUrl, {
      preferredTime,
      signal: controller.signal,
    }).then((result) => {
      if (controller.signal.aborted) return;
      setSeekTime(result.seekTime);
      if (result.mode === 'extracted' && result.dataUrl) {
        setFrameUrl(result.dataUrl);
        setMode('extracted');
      } else if (result.mode === 'video-freeze') {
        setMode('video-freeze');
      } else {
        setMode('fallback');
      }
    });

    return () => {
      controller.abort();
    };
  }, [videoUrl, preferredTime]);

  if (mode === 'extracted' && frameUrl) {
    return (
      <img
        src={frameUrl}
        alt={title}
        loading="lazy"
        className={`w-full h-full object-cover ${imgClassName} ${className}`}
      />
    );
  }

  if (mode === 'video-freeze' && videoUrl && !freezeFailed) {
    return (
      <video
        ref={freezeVideoRef}
        src={`${videoUrl}#t=${Math.max(0.1, seekTime).toFixed(1)}`}
        preload="metadata"
        muted
        playsInline
        aria-label={title}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          const target = Math.min(Math.max(0.1, seekTime), Math.max(0.1, (el.duration || 1) - 0.1));
          try {
            el.currentTime = target;
            el.pause();
          } catch {
            // Safari may restrict seek until data arrives
          }
        }}
        onError={() => setFreezeFailed(true)}
        className={`pointer-events-none w-full h-full object-cover bg-black ${imgClassName} ${className}`}
      />
    );
  }

  return (
    <ThumbnailArt
      src={mode === 'fallback' ? fallbackSrc : undefined}
      theme={theme}
      title={title}
      category={category}
      className={className}
      imgClassName={imgClassName}
    />
  );
}
