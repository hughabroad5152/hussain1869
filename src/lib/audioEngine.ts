import { EqPreset } from '../types';

export interface EqPresetConfig {
  id: EqPreset;
  label: string;
  lowDb: number;
  midDb: number;
  highDb: number;
}

export const EQ_PRESETS: EqPresetConfig[] = [
  { id: 'flat', label: 'Flat', lowDb: 0, midDb: 0, highDb: 0 },
  { id: 'bass', label: 'Bass boost', lowDb: 7, midDb: -1, highDb: 1 },
  { id: 'vocal', label: 'Vocal clarity', lowDb: -2, midDb: 5, highDb: 3 },
  { id: 'cinema', label: 'Cinema', lowDb: 5, midDb: 1, highDb: 4 },
  { id: 'night', label: 'Night mode', lowDb: -4, midDb: 2, highDb: -3 },
];

export function getEqPresetConfig(preset: EqPreset): EqPresetConfig {
  return EQ_PRESETS.find((p) => p.id === preset) ?? EQ_PRESETS[0];
}

interface AttachedChain {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  gain: GainNode;
}

const elementChains = new WeakMap<HTMLVideoElement, AttachedChain>();

/**
 * Resumes an existing suspended AudioContext during a user gesture (click/tap)
 * so Chrome, Safari, Firefox, and mobile browsers never silence routed audio.
 */
export function resumeAudioContextOnGesture(el: HTMLVideoElement | null): void {
  if (!el) return;
  const existing = elementChains.get(el);
  if (existing && existing.ctx.state === 'suspended') {
    void existing.ctx.resume().catch((err) => {
      console.warn('[KinoFrame:audio] Failed to resume AudioContext:', err);
    });
  }
}

/**
 * Safely attaches a Web Audio API EQ + Gain boost chain (100%–200%) to a <video> element.
 * IMPORTANT: Never call createMediaElementSource() on a cross-origin video that lacks
 * CORS headers, because browsers do not throw — they silently output zeroes (no sound).
 */
export function ensureAudioChain(
  el: HTMLVideoElement,
  corsSafe: boolean
): AttachedChain | null {
  const existing = elementChains.get(el);
  if (existing) return existing;

  if (!corsSafe) {
    console.warn(
      '[KinoFrame:audio] Skipping Web Audio EQ/boost for cross-origin video without CORS headers to prevent silent playback.'
    );
    return null;
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(el);

    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 180;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1200;
    mid.Q.value = 1.0;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 5000;

    const gain = ctx.createGain();
    gain.gain.value = 1;

    source.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(gain);
    gain.connect(ctx.destination);

    const chain: AttachedChain = { ctx, source, low, mid, high, gain };
    elementChains.set(el, chain);
    return chain;
  } catch (err) {
    console.warn('[KinoFrame:audio] Could not initialize Web Audio chain:', err);
    return null;
  }
}

export function applyAudioChainSettings(
  el: HTMLVideoElement,
  preset: EqPreset,
  boostPct: number,
  corsSafe: boolean
): boolean {
  const isDefault = preset === 'flat' && boostPct <= 100;
  const existing = elementChains.get(el);
  if (!existing && isDefault) return true;

  const chain = existing ?? ensureAudioChain(el, corsSafe);
  if (!chain) return false;

  if (chain.ctx.state === 'suspended') {
    void chain.ctx.resume().catch(() => {});
  }

  const cfg = getEqPresetConfig(preset);
  chain.low.gain.value = cfg.lowDb;
  chain.mid.gain.value = cfg.midDb;
  chain.high.gain.value = cfg.highDb;
  chain.gain.gain.value = Math.max(1, Math.min(2, boostPct / 100));
  return true;
}
