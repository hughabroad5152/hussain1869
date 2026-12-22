export interface BannerPreset {
  id: string;
  label: string;
  className: string;
}

export const BANNER_PRESETS: BannerPreset[] = [
  { id: 'ember', label: 'Ember', className: 'from-[#3f0a17] via-[#881337] to-[#111115]' },
  { id: 'midnight', label: 'Midnight', className: 'from-[#09090b] via-[#1e1b4b] to-[#312e81]' },
  { id: 'ocean', label: 'Ocean', className: 'from-[#082f49] via-[#0369a1] to-[#0f172a]' },
  { id: 'forest', label: 'Forest', className: 'from-[#052e16] via-[#065f46] to-[#111827]' },
  { id: 'sunset', label: 'Sunset', className: 'from-[#431407] via-[#b45309] to-[#4c0519]' },
  { id: 'slate', label: 'Slate', className: 'from-[#09090b] via-[#27272a] to-[#3f3f46]' },
];

export function getBannerGradientClass(styleId?: string): string {
  const match = BANNER_PRESETS.find((b) => b.id === styleId);
  return match?.className ?? BANNER_PRESETS[5].className;
}

export function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim().toLowerCase().replace(/^#+/, '').slice(0, 32);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}
