export interface LocalVideoInspection {
  sha256: string;
  fileSizeBytes: number;
  mimeType: string;
  container: string;
  videoCodec: string;
  audioCodec: string;
  hasAudioTrack: boolean | null;
  hasFastStart: boolean | null;
  codecSummary: string;
  warnings: string[];
  isWebSafe: boolean;
}

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Computes SHA-256 hex digest using Web Crypto.
 * For very large files (> 256 MB) where single-buffer hashing would spike RAM,
 * returns '' so the upload can proceed without crashing the tab.
 */
export async function computeFileSha256(
  file: File,
  onProgress?: (label: string) => void
): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return '';
  if (file.size > 256 * 1024 * 1024) {
    onProgress?.('Skipping full-file SHA-256 (large file > 256 MB); verifying size & ETags...');
    return '';
  }
  onProgress?.('Calculating SHA-256 checksum...');
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return toHex(digest);
}

/**
 * Inspects the opening bytes of an MP4/MOV/WebM file in the browser to detect
 * H.264/AAC compatibility, missing audio tracks, and fast-start (moov before mdat).
 */
export async function inspectLocalVideoFile(
  file: File,
  onProgress?: (label: string) => void
): Promise<LocalVideoInspection> {
  const warnings: string[] = [];
  const mimeType = (file.type || 'video/mp4').toLowerCase();
  const sha256 = await computeFileSha256(file, onProgress);

  if (mimeType.includes('webm')) {
    return {
      sha256,
      fileSizeBytes: file.size,
      mimeType,
      container: 'webm',
      videoCodec: 'vp8/vp9/av1',
      audioCodec: 'opus/vorbis',
      hasAudioTrack: null,
      hasFastStart: null,
      codecSummary: 'WEBM · Browser-native stream',
      warnings,
      isWebSafe: true,
    };
  }

  // Read first 512 KB and tail 512 KB (moov atom sits at end when non-faststart)
  const headSlice = await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer();
  const headView = new DataView(headSlice);
  const headBytes = new Uint8Array(headSlice);

  let moovOffset = -1;
  let mdatOffset = -1;
  let offset = 0;

  while (offset + 8 <= headView.byteLength) {
    let size = headView.getUint32(offset, false);
    const type =
      String.fromCharCode(headBytes[offset + 4]) +
      String.fromCharCode(headBytes[offset + 5]) +
      String.fromCharCode(headBytes[offset + 6]) +
      String.fromCharCode(headBytes[offset + 7]);
    let headerLen = 8;
    if (size === 1) {
      if (offset + 16 > headView.byteLength) break;
      const hi = headView.getUint32(offset + 8, false);
      const lo = headView.getUint32(offset + 12, false);
      size = hi * 2 ** 32 + lo;
      headerLen = 16;
    } else if (size === 0) {
      size = headView.byteLength - offset;
    }
    if (type === 'moov' && moovOffset === -1) moovOffset = offset;
    if (type === 'mdat' && mdatOffset === -1) mdatOffset = offset;
    if (size < headerLen) break;
    offset += size;
  }

  let sampleBytes = headBytes;
  if (moovOffset === -1 && file.size > 512 * 1024) {
    const tailStart = Math.max(0, file.size - 512 * 1024);
    const tailSlice = await file.slice(tailStart, file.size).arrayBuffer();
    const tailBytes = new Uint8Array(tailSlice);
    const merged = new Uint8Array(headBytes.length + tailBytes.length);
    merged.set(headBytes, 0);
    merged.set(tailBytes, headBytes.length);
    sampleBytes = merged;
  }

  let ascii = '';
  const step = Math.min(sampleBytes.length, 1024 * 1024);
  for (let i = 0; i < step; i++) {
    const code = sampleBytes[i];
    ascii += code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
  }

  const hasFastStart =
    moovOffset !== -1 && (mdatOffset === -1 || moovOffset < mdatOffset)
      ? true
      : mdatOffset !== -1 && moovOffset === -1
      ? false
      : moovOffset !== -1 && mdatOffset !== -1
      ? moovOffset < mdatOffset
      : null;

  let videoCodec = 'unknown';
  let isWebSafe = true;
  if (ascii.includes('avc1') || ascii.includes('avc3')) videoCodec = 'h264';
  else if (ascii.includes('hvc1') || ascii.includes('hev1')) {
    videoCodec = 'hevc';
    isWebSafe = false;
    warnings.push('HEVC/H.265 detected. Some browsers cannot play this video—H.264 MP4 is recommended.');
  } else if (ascii.includes('av01')) videoCodec = 'av1';
  else if (ascii.includes('vp09')) videoCodec = 'vp9';

  let audioCodec = 'unknown';
  let hasAudioTrack: boolean | null = null;
  if (ascii.includes('mp4a')) {
    audioCodec = 'aac';
    hasAudioTrack = true;
  } else if (ascii.includes('ac-3') || ascii.includes('ec-3')) {
    audioCodec = ascii.includes('ec-3') ? 'e-ac-3' : 'ac-3';
    hasAudioTrack = true;
    isWebSafe = false;
    warnings.push('AC-3/E-AC-3 audio detected. Browsers play this silently—re-encode audio to AAC.');
  } else if (ascii.includes('sowt') || ascii.includes('twos') || ascii.includes('lpcm')) {
    audioCodec = 'pcm';
    hasAudioTrack = true;
    isWebSafe = false;
    warnings.push('Uncompressed PCM audio detected. Convert audio to AAC for reliable playback.');
  } else if (ascii.includes('Opus')) {
    audioCodec = 'opus';
    hasAudioTrack = true;
  } else if (moovOffset !== -1 && !ascii.includes('soun')) {
    audioCodec = 'none';
    hasAudioTrack = false;
    warnings.push('No audio track detected in this video. Viewers will hear silence.');
  }

  if (hasFastStart === false) {
    warnings.push('MP4 moov index is at the end of the file. Fast-start optimization makes streaming and seeking start instantly.');
  }

  const container = mimeType.includes('quicktime') ? 'MOV' : 'MP4';
  const codecSummary = [
    container,
    videoCodec !== 'unknown' ? videoCodec.toUpperCase() : 'Video',
    hasAudioTrack === false
      ? 'No audio'
      : audioCodec !== 'unknown'
      ? audioCodec.toUpperCase()
      : 'Audio unchecked',
    hasFastStart === true ? 'Fast-start' : hasFastStart === false ? 'Late moov' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    sha256,
    fileSizeBytes: file.size,
    mimeType,
    container: container.toLowerCase(),
    videoCodec,
    audioCodec,
    hasAudioTrack,
    hasFastStart,
    codecSummary,
    warnings,
    isWebSafe,
  };
}

/**
 * Converts a data URL (captured frame) into a JPEG Blob for durable poster upload.
 */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  try {
    const res = await fetch(dataUrl);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
