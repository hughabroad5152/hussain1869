import { useEffect, useState } from 'react';
import { ThumbnailTheme } from '../types';

interface ThumbnailArtProps {
  src?: string;
  theme: ThumbnailTheme;
  title: string;
  category?: string;
  className?: string;
  imgClassName?: string;
}

const THEME_CONFIG: Record<
  Exclude<ThumbnailTheme, 'photo'>,
  { bg: string; label: string; accent: string; sub: string }
> = {
  cosmos: {
    bg: 'from-[#091224] via-[#10254b] to-[#0a1931]',
    label: 'L2 Halo Orbit',
    accent: '#60a5fa',
    sub: 'Astrophysics Essay',
  },
  systems: {
    bg: 'from-[#071c17] via-[#0d332a] to-[#061814]',
    label: 'Render Pipeline',
    accent: '#34d399',
    sub: 'Graphics Engineering',
  },
  culinary: {
    bg: 'from-[#281509] via-[#542c11] to-[#1e1007]',
    label: '72h Ferment',
    accent: '#f59e0b',
    sub: 'Baking Science',
  },
  skate: {
    bg: 'from-[#260b14] via-[#4c1125] to-[#17070c]',
    label: 'Dusk Lines',
    accent: '#fb7185',
    sub: 'Motion Study',
  },
  cinema: {
    bg: 'from-[#141418] via-[#272730] to-[#0e0e11]',
    label: 'Feature Reel',
    accent: '#e11d48',
    sub: 'Original Film',
  },
  midnight: {
    bg: 'from-[#121024] via-[#231f42] to-[#0c0a18]',
    label: 'Studio Session',
    accent: '#a78bfa',
    sub: 'Audio & Visual',
  },
};

export function ThumbnailArt({
  src,
  theme,
  title,
  category,
  className = '',
  imgClassName = '',
}: ThumbnailArtProps) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  if (src && !errored) {
    return (
      <img
        src={src}
        alt={title}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={`w-full h-full object-cover ${imgClassName}`}
      />
    );
  }

  const key: Exclude<ThumbnailTheme, 'photo'> = theme === 'photo' ? 'cinema' : theme;
  const cfg = THEME_CONFIG[key];

  return (
    <div
      className={`relative w-full h-full bg-gradient-to-br ${cfg.bg} overflow-hidden flex flex-col justify-between p-4 sm:p-5 select-none ${imgClassName} ${className}`}
    >
      {/* Bespoke domain vector composition */}
      <svg
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-55 pointer-events-none"
        aria-hidden="true"
      >
        {key === 'cosmos' && (
          <g fill="none" stroke={cfg.accent}>
            <ellipse cx="430" cy="180" rx="180" ry="74" strokeOpacity="0.45" strokeWidth="1.5" />
            <ellipse cx="430" cy="180" rx="120" ry="48" strokeOpacity="0.35" strokeDasharray="5 6" />
            <ellipse cx="430" cy="180" rx="64" ry="26" strokeOpacity="0.55" />
            <circle cx="430" cy="180" r="14" fill={cfg.accent} fillOpacity="0.85" stroke="none" />
            <circle cx="310" cy="145" r="5" fill="#e0f2fe" stroke="none" />
            <circle cx="520" cy="210" r="4" fill="#bae6fd" stroke="none" />
            <circle cx="150" cy="82" r="2" fill="#ffffff" stroke="none" opacity="0.6" />
            <circle cx="230" cy="270" r="2.2" fill="#ffffff" stroke="none" opacity="0.5" />
            <circle cx="560" cy="70" r="2" fill="#ffffff" stroke="none" opacity="0.65" />
            <circle cx="96" cy="215" r="1.5" fill="#ffffff" stroke="none" opacity="0.45" />
          </g>
        )}
        {key === 'systems' && (
          <g fill="none" stroke={cfg.accent}>
            <polygon points="360,62 548,142 486,294 298,214" strokeOpacity="0.5" strokeWidth="1.5" />
            <polygon points="360,62 486,294 548,142" strokeOpacity="0.28" strokeWidth="1" />
            <line x1="298" y1="214" x2="548" y2="142" strokeOpacity="0.35" strokeDasharray="4 6" />
            <circle cx="360" cy="62" r="4.5" fill={cfg.accent} stroke="none" />
            <circle cx="548" cy="142" r="4.5" fill={cfg.accent} stroke="none" />
            <circle cx="486" cy="294" r="4.5" fill={cfg.accent} stroke="none" />
            <circle cx="298" cy="214" r="4.5" fill={cfg.accent} stroke="none" />
            <path d="M40 310 L600 310 M40 270 L600 270 M40 230 L600 230" strokeOpacity="0.08" />
          </g>
        )}
        {key === 'culinary' && (
          <g fill="none" stroke={cfg.accent}>
            <circle cx="460" cy="180" r="112" strokeOpacity="0.45" strokeWidth="2" />
            <circle cx="460" cy="180" r="84" strokeOpacity="0.28" strokeDasharray="8 8" />
            <path d="M398 112 Q460 180 522 248" strokeOpacity="0.55" strokeWidth="2" />
            <path d="M424 100 Q468 176 502 260" strokeOpacity="0.3" strokeWidth="1.5" />
            <path d="M380 144 Q464 176 534 218" strokeOpacity="0.3" strokeWidth="1.5" />
          </g>
        )}
        {key === 'skate' && (
          <g fill="none" stroke={cfg.accent}>
            <path d="M0 290 Q180 230 330 165 T640 72" strokeWidth="2.5" strokeOpacity="0.65" />
            <path d="M0 325 Q200 260 350 198 T640 112" strokeWidth="1.5" strokeOpacity="0.35" />
            <path d="M0 355 Q230 290 385 228 T640 156" strokeWidth="1" strokeOpacity="0.22" />
            <circle cx="478" cy="120" r="34" fill={cfg.accent} fillOpacity="0.22" strokeOpacity="0.5" />
          </g>
        )}
        {(key === 'cinema' || key === 'midnight') && (
          <g fill="none" stroke={cfg.accent}>
            <rect x="330" y="64" width="236" height="156" rx="10" strokeOpacity="0.4" strokeWidth="1.5" />
            <line x1="330" y1="142" x2="566" y2="142" strokeOpacity="0.2" strokeDasharray="4 6" />
            <line x1="448" y1="64" x2="448" y2="220" strokeOpacity="0.2" strokeDasharray="4 6" />
            <circle cx="448" cy="142" r="28" strokeOpacity="0.5" strokeWidth="1.5" />
          </g>
        )}
      </svg>

      <div className="relative z-10 text-[11px] font-medium text-white/75 tracking-wide">
        {category || cfg.sub}
      </div>

      <div className="relative z-10 max-w-[78%]">
        <div className="font-display text-xl sm:text-2xl font-semibold text-white leading-tight tracking-tight">
          {cfg.label}
        </div>
        <div className="mt-1 text-xs text-white/70 line-clamp-1">{title}</div>
      </div>
    </div>
  );
}
