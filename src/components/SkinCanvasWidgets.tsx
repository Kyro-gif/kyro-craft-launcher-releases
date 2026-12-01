import React, { useEffect, useRef, useState } from 'react';
import {
  drawSkinFront,
  getFallbackSteveSkinDataUrl,
  renderSkinFaceDataUrl,
} from '../utils/canvasArt';
import { ThemeSpec } from '../types/launcher';
import {
  isValidMinecraftIgn,
  searchSkinBridge,
  type SkinSearchItem,
} from '../utils/tauriBridge';

export function SkinFaceThumb({
  src,
  size = 48,
  className = '',
}: {
  src: string;
  size?: number;
  className?: string;
}) {
  const [faceUrl, setFaceUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    renderSkinFaceDataUrl(src || getFallbackSteveSkinDataUrl(), size)
      .then((u) => {
        if (!cancelled) setFaceUrl(u);
      })
      .catch(() => {
        renderSkinFaceDataUrl(getFallbackSteveSkinDataUrl(), size)
          .then((fb) => {
            if (!cancelled) setFaceUrl(fb);
          })
          .catch(() => {});
      });
    return () => {
      cancelled = true;
    };
  }, [src, size]);

  if (!faceUrl) {
    return (
      <div
        className={`rounded-lg bg-black/30 shrink-0 ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <img
      src={faceUrl}
      alt="Skin face"
      className={`rounded-lg pixelated shrink-0 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function SkinBodyCanvas({
  src,
  scale = 7,
  onClick,
  dimmed = false,
}: {
  src: string;
  scale?: number;
  onClick?: () => void;
  dimmed?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const effectiveSrc = src || getFallbackSteveSkinDataUrl();
    drawSkinFront(canvasRef.current, effectiveSrc, scale).catch(() => {});
  }, [src, scale]);

  return (
    <canvas
      ref={canvasRef}
      width={16 * scale}
      height={32 * scale}
      onClick={onClick}
      className={`pixelated block shrink-0 ${onClick ? 'cursor-pointer' : ''} ${dimmed ? 'opacity-65' : ''}`}
      style={{ width: 16 * scale, height: 32 * scale }}
    />
  );
}

export function SkinSearchResultCard({
  item,
  theme,
  selected,
  installing,
  onPreview,
  onInstall,
}: {
  item: SkinSearchItem;
  theme: ThemeSpec;
  selected?: boolean;
  installing?: boolean;
  onPreview: (item: SkinSearchItem) => void;
  onInstall: (item: SkinSearchItem) => void;
}) {
  const displaySrc = item.dataUrl || item.textureUrl || getFallbackSteveSkinDataUrl();
  const isIgn = item.source === 'Exact IGN';

  return (
    <div
      onClick={() => onPreview(item)}
      className="rounded-xl p-2.5 flex flex-col items-center gap-2 border cursor-pointer transition-colors hover:border-white/25"
      style={{
        background: theme.panel2,
        borderColor: selected ? theme.accent : 'rgba(255,255,255,0.06)',
      }}
    >
      <div className="w-full flex items-center justify-between gap-1">
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide shrink-0"
          style={{
            background: isIgn ? `${theme.accent}22` : 'rgba(255,255,255,0.08)',
            color: isIgn ? theme.accent : theme.dim,
          }}
        >
          {isIgn ? 'IGN' : 'Skin'}
        </span>
        {selected && (
          <span className="text-[9px] font-bold" style={{ color: theme.accent }}>
            Previewing
          </span>
        )}
      </div>

      <div
        className="h-[128px] w-[64px] flex items-center justify-center rounded-lg"
        style={{ background: 'rgba(0,0,0,0.22)' }}
      >
        <SkinBodyCanvas src={displaySrc} scale={4} />
      </div>

      <div
        className="font-mono-ui text-xs font-bold truncate max-w-full text-center"
        style={{ color: selected ? theme.accent : '#ffffff' }}
        title={item.name}
      >
        {item.name}
      </div>

      <button
        type="button"
        disabled={installing}
        onClick={(e) => {
          e.stopPropagation();
          onInstall(item);
        }}
        className="w-full h-7 rounded-lg font-mono-ui text-[11px] font-bold cursor-pointer disabled:opacity-60"
        style={{ background: theme.accent, color: '#04130f' }}
      >
        {installing ? 'Saving...' : 'Install & use'}
      </button>
    </div>
  );
}

export function SkinGalleryTile({
  name,
  theme,
  selected,
  onPreview,
  onInstall,
}: {
  name: string;
  theme: ThemeSpec;
  selected?: boolean;
  onPreview: (dataUrl: string, label: string) => void;
  onInstall: (dataUrl: string, name: string) => void;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);

  const clean = name.trim();
  const exactIgn = isValidMinecraftIgn(clean);

  useEffect(() => {
    let cancelled = false;
    setDataUrl('');

    if (!exactIgn) {
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    searchSkinBridge(clean)
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data.dataUrl) {
          setDataUrl(data.dataUrl);
        } else {
          setDataUrl('');
        }
      })
      .catch(() => {
        if (!cancelled) setDataUrl('');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clean, exactIgn]);

  const fallbackUrl = getFallbackSteveSkinDataUrl();
  const displayUrl = dataUrl || fallbackUrl;

  return (
    <div
      onClick={() =>
        onPreview(
          displayUrl,
          dataUrl ? `${name} (preview)` : `${name} (fallback preview)`
        )
      }
      className="rounded-xl p-2.5 flex flex-col items-center gap-2 border cursor-pointer transition-colors hover:border-white/25"
      style={{
        background: theme.panel2,
        borderColor: selected ? theme.accent : 'rgba(255,255,255,0.04)',
      }}
    >
      <div
        className="h-[128px] w-[64px] flex items-center justify-center rounded-lg"
        style={{ background: 'rgba(0,0,0,0.22)' }}
      >
        <SkinBodyCanvas
          src={displayUrl}
          scale={4}
          dimmed={!dataUrl && !loading}
        />
      </div>
      <div className="font-mono-ui text-xs font-bold truncate max-w-full" style={{ color: theme.accent }}>
        {name}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (dataUrl) onInstall(dataUrl, name);
        }}
        disabled={!dataUrl}
        className="w-full h-7 rounded-lg font-mono-ui text-[11px] font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default"
        style={{ background: theme.accent, color: '#04130f' }}
      >
        {loading ? 'Loading...' : dataUrl ? 'Install & use' : 'Skin not found'}
      </button>
    </div>
  );
}
