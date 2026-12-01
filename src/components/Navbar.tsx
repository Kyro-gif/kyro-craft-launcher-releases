import { useState } from 'react';
import {
  Box,
  CircleHelp,
  Globe2,
  Layers3,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Newspaper,
  Pause,
  Play,
  Server,
  Settings2,
  SkipBack,
  SkipForward,
  Shirt,
  Sun,
  Terminal,
  Volume2,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { PageId, ThemeSpec } from '../types/launcher';
import { PixelBrandMark, PixelPlayerFace } from './PixelArt';
import { openExternalUrlBridge } from '../utils/tauriBridge';

const DISCORD_INVITE_URL = 'https://discord.gg/ryKSbr37G5';

const PRIMARY_PAGES: { id: PageId; label: string; Icon: LucideIcon; color: string }[] = [
  { id: 'Play', label: 'Play', Icon: Play, color: '#ffb347' },
  { id: 'Instances', label: 'Instances', Icon: Layers3, color: '#6cb8ff' },
  { id: 'Mods', label: 'Mods', Icon: Box, color: '#62e3a6' },
  { id: 'Servers', label: 'Servers', Icon: Server, color: '#a98bff' },
  { id: 'Worlds', label: 'Worlds', Icon: Globe2, color: '#5ad1d1' },
];

const MORE_PAGES: { id: PageId; label: string; Icon: LucideIcon; color: string }[] = [
  { id: 'Music', label: 'Music', Icon: Music2, color: '#f5a4d5' },
  { id: 'Skins', label: 'Skins', Icon: Shirt, color: '#ff8fc7' },
  { id: 'Shaders', label: 'Shaders', Icon: Sun, color: '#ffd24d' },
  { id: 'News', label: 'News', Icon: Newspaper, color: '#c4a6ff' },
  { id: 'Console', label: 'Console', Icon: Terminal, color: '#9fe870' },
  { id: 'Settings', label: 'Settings', Icon: Settings2, color: '#b4b8d6' },
  { id: 'About', label: 'About', Icon: CircleHelp, color: '#6cb8ff' },
];

interface NavbarProps {
  page: PageId;
  username: string;
  activeTrackTitle: string;
  musicPlaying: boolean;
  volume: number;
  theme: ThemeSpec;
  onNavigate: (page: PageId) => void;
  onSignOut: () => void;
  onToggleMusic: () => void;
  onStepMusic: (direction: 1 | -1) => void;
  onVolumeChange: (volume: number) => void;
}

export function Navbar({
  page,
  username,
  activeTrackTitle,
  musicPlaying,
  volume,
  theme,
  onNavigate,
  onSignOut,
  onToggleMusic,
  onStepMusic,
  onVolumeChange,
}: NavbarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [musicOpen, setMusicOpen] = useState(false);

  const navigate = (nextPage: PageId) => {
    onNavigate(nextPage);
    setMoreOpen(false);
    setMusicOpen(false);
  };

  return (
    <header
      data-tauri-drag-region
      className="relative z-30 flex h-14 shrink-0 items-center gap-1.5 border-b px-4"
      style={{ background: theme.g1, borderColor: theme.panel3 }}
    >
      <button
        type="button"
        onClick={() => navigate('Play')}
        className="mr-3 inline-flex shrink-0 items-center gap-2.5 text-white"
        aria-label="Kyro Craft home"
      >
        <PixelBrandMark className="h-8 w-8 rounded-md" />
        <span className="font-pixel text-xs font-bold tracking-wide lowercase">kyro craft</span>
      </button>

      <nav className="launcher-tabs flex min-w-0 items-center gap-0.5" aria-label="Main navigation">
        {PRIMARY_PAGES.map(({ id, label, Icon, color }) => {
          const active = page === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              aria-current={active ? 'page' : undefined}
              className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-bold transition-colors sm:px-3"
              style={{
                background: active ? `${theme.accent}24` : 'transparent',
                color: active ? '#ffffff' : theme.dim,
              }}
            >
              <Icon size={18} color={color} strokeWidth={2} />
              <span className="tab-label">{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => void openExternalUrlBridge(DISCORD_INVITE_URL)}
          aria-label="Join the Kyro Craft Discord community"
          title="Join the Kyro Craft Discord community"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors hover:bg-[#161920] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ background: '#0f1115', borderColor: '#262b36', color: theme.dim, outlineColor: theme.accent }}
        >
          <MessageCircle size={16} aria-hidden="true" />
          <span className="hidden lg:inline">Discord</span>
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setMusicOpen((open) => !open);
              setMoreOpen(false);
            }}
            aria-label="Music"
            aria-haspopup="true"
            aria-expanded={musicOpen}
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ color: musicOpen ? '#ffffff' : theme.dim, background: musicOpen ? theme.panel2 : 'transparent' }}
          >
            <Music2 size={18} />
          </button>
          {musicOpen && (
            <div className="absolute right-0 top-11 w-56 rounded-xl border p-3" style={{ background: theme.panel2, borderColor: theme.panel3 }}>
              <div className="truncate text-xs font-bold text-white">{activeTrackTitle || 'Nothing playing'}</div>
              <div className="mt-2 flex items-center justify-center gap-2">
                <button type="button" onClick={() => onStepMusic(-1)} aria-label="Previous track" className="rounded p-2 hover:bg-white/10" style={{ color: theme.dim }}><SkipBack size={15} /></button>
                <button
                  type="button"
                  onClick={() => {
                    if (!activeTrackTitle) navigate('Music');
                    else onToggleMusic();
                  }}
                  aria-label={musicPlaying ? 'Pause music' : 'Play music'}
                  className="rounded-md p-2 hover:bg-white/10"
                  style={{ color: theme.accent }}
                >
                  {musicPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button type="button" onClick={() => onStepMusic(1)} aria-label="Next track" className="rounded p-2 hover:bg-white/10" style={{ color: theme.dim }}><SkipForward size={15} /></button>
                <button type="button" onClick={() => setMusicOpen(false)} aria-label="Close music menu" className="ml-1 rounded p-1 hover:bg-white/10" style={{ color: theme.dim }}>
                  <X size={14} />
                </button>
              </div>
              <label className="mt-2 flex items-center gap-2">
                <Volume2 size={14} color={theme.dim} />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  onChange={(event) => onVolumeChange(Number(event.target.value))}
                  className="w-full"
                  style={{ accentColor: theme.accent }}
                  aria-label="Music volume"
                />
              </label>
            </div>
          )}
        </div>

        <div className="me flex items-center gap-2 px-2 text-sm font-bold text-white">
          <PixelPlayerFace className="h-[26px] w-[26px] rounded-md" />
          <span className="me-name">{username || 'Kyro'}</span>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setMoreOpen((open) => !open);
              setMusicOpen(false);
            }}
            aria-label="More"
            aria-haspopup="true"
            aria-expanded={moreOpen}
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ color: moreOpen ? '#ffffff' : theme.dim, background: moreOpen ? theme.panel2 : 'transparent' }}
          >
            <MoreHorizontal size={20} />
          </button>
          {moreOpen && (
            <div className="absolute right-0 top-11 min-w-48 rounded-xl border p-1.5" style={{ background: theme.panel2, borderColor: theme.panel3 }}>
              {MORE_PAGES.map(({ id, label, Icon, color }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-bold hover:bg-white/[0.07]"
                  style={{ color: page === id ? '#ffffff' : theme.dim }}
                >
                  <Icon size={17} color={color} />
                  {label}
                </button>
              ))}
              <div className="my-1 border-t" style={{ borderColor: theme.panel3 }} />
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-bold hover:bg-white/[0.07]"
                style={{ color: theme.dim }}
              >
                <LogOut size={17} color="#ff7a7a" />
                Log out
              </button>
              <div className="px-2.5 pb-1 pt-2 text-[11px]" style={{ color: theme.dim }}>
                Kyro Craft v8.0.0
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
