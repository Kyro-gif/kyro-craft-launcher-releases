import { SkinFaceThumb } from './SkinCanvasWidgets';
import { PixelPlayerFace } from './PixelArt';
import type { LauncherInstance, ThemeSpec } from '../types/launcher';

interface PlayHeroProps {
  instance: LauncherInstance;
  username: string;
  activeSkin: string;
  theme: ThemeSpec;
}

function formatLastPlayed(timestamp?: number): string {
  if (!timestamp) return 'Never launched';
  return `Last played ${new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

function PixelLandscape({ theme }: { theme: ThemeSpec }) {
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 160 40"
      preserveAspectRatio="xMidYMax slice"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="kyro-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#231c4f" />
          <stop offset=".52" stopColor="#5b3a86" />
          <stop offset=".86" stopColor="#e77d66" />
          <stop offset="1" stopColor="#ffb26b" />
        </linearGradient>
        <linearGradient id="kyro-hills" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#67417f" />
          <stop offset="1" stopColor="#241d48" />
        </linearGradient>
      </defs>
      <rect width="160" height="40" fill="url(#kyro-sky)" />
      <g fill="#fff" opacity=".75">
        <rect x="11" y="6" width="1" height="1" />
        <rect x="23" y="13" width="1" height="1" />
        <rect x="37" y="4" width="1" height="1" />
        <rect x="50" y="11" width="1" height="1" />
        <rect x="68" y="5" width="1" height="1" />
        <rect x="83" y="13" width="1" height="1" />
        <rect x="99" y="7" width="1" height="1" />
        <rect x="145" y="7" width="1" height="1" />
      </g>
      <g fill="#f7b3c8" opacity=".62">
        <path d="M17 10h14v2h-4v1H20v-1h-3z" />
        <path d="M69 6h11v2h-3v1h-6V8h-2z" />
        <path d="M128 12h13v2h-4v1h-7v-1h-2z" />
      </g>
      <path d="M0 29 10 25 17 27 26 23 35 27 43 21 51 24 61 19 70 24 79 21 90 26 99 20 110 24 121 19 132 25 141 21 150 25 160 22v18H0z" fill="#79508e" />
      <path d="M0 33 9 29 19 31 30 26 40 30 51 27 62 31 75 25 85 29 97 25 109 30 121 26 132 31 144 27 153 30 160 28v12H0z" fill="url(#kyro-hills)" />
      <path d="M0 37 11 34 21 36 31 32 41 35 52 33 62 36 72 31 84 35 95 32 105 36 117 32 128 35 139 33 150 36 160 34v6H0z" fill="#211c3e" />
      <g fill="#191631">
        <path d="M14 31h2v-3h2v-3h2v3h2v3h2v9H14z" />
        <path d="M42 34h2v-3h2v-4h2v4h2v3h2v6H42z" />
        <path d="M104 32h2v-4h2v-3h2v3h2v4h2v8h-10z" />
        <path d="M137 34h2v-3h2v-4h2v4h2v3h2v6h-10z" />
      </g>
      <g fill={theme.accent} opacity=".7">
        <rect x="29" y="37" width="3" height="1" />
        <rect x="76" y="36" width="2" height="1" />
        <rect x="123" y="37" width="3" height="1" />
      </g>
      <path d="M114 18v1m-1-1h3m-2-1v3" stroke="#ffe3a3" strokeWidth=".7" />
    </svg>
  );
}

export function PlayHero({ instance, username, activeSkin, theme }: PlayHeroProps) {
  return (
    <section className="relative mb-3 h-[200px] shrink-0 overflow-hidden rounded-2xl">
      <PixelLandscape theme={theme} />
      <div className="absolute inset-0 bg-gradient-to-r from-[#181a28]/50 via-transparent to-[#181a28]/10" />
      <div className="absolute left-7 top-6 max-w-[75%] text-white">
        <h1 className="font-pixel text-2xl font-bold lowercase leading-tight sm:text-3xl">ready to play?</h1>
        <p className="mt-2 text-sm font-bold text-white/85">
          Instance: <span className="text-white">{instance.name}</span> ({instance.mc_version}, {instance.loader})
        </p>
        <span className="mt-2 inline-flex rounded-full bg-[#201637]/60 px-3 py-1 text-[11px] text-white/80">
          {formatLastPlayed(instance.lastPlayedAt)}
        </span>
      </div>
      <div className="absolute right-6 top-5 flex flex-col items-center gap-1.5">
        <div className="flex h-[66px] w-[66px] items-center justify-center overflow-hidden rounded-xl border-[3px] border-white/80 bg-[#2a2e46]">
          {activeSkin ? (
            <SkinFaceThumb src={activeSkin} size={60} className="pixelated" />
          ) : (
            <PixelPlayerFace className="h-full w-full" />
          )}
        </div>
        <span className="max-w-28 truncate rounded-full bg-[#201637]/70 px-3 py-0.5 text-xs font-extrabold text-white">
          {username || 'Player'}
        </span>
      </div>
    </section>
  );
}
