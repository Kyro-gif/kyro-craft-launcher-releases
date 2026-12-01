import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Add,
  ArrowUp2,
  CloseCircle,
  Music,
  Musicnote,
  MusicSquareAdd,
  Next,
  Pause,
  Play,
  Previous,
  Radio,
  RepeateMusic,
  RepeateOne,
  SearchNormal1,
  Shuffle,
  Trash,
  VolumeHigh,
} from 'iconsax-reactjs';
import { LauncherConfig, ONLINE_CHIPS, OnlineTrack, ThemeSpec } from '../types/launcher';
import { drawMusicCover, fmtMs } from '../utils/canvasArt';

export interface ActiveTrackSummary {
  key: string;
  title: string;
  artist: string;
  length: number | null;
  thumbnail: string;
}

export interface MusicTabProps {
  theme: ThemeSpec;
  cfg: LauncherConfig;
  updateCfg: (updater: Partial<LauncherConfig> | ((prev: LauncherConfig) => LauncherConfig)) => void;
  musicSubtab: 'My library' | 'YouTube' | 'Queue';
  setMusicSubtab: (tab: 'My library' | 'YouTube' | 'Queue') => void;
  musicSearch: string;
  setMusicSearch: (value: string) => void;
  selectedLibIdx: number;
  setSelectedLibIdx: (idx: number) => void;
  playingTrackIdx: number;
  musicMode: 'library' | 'youtube';
  musicPlaying: boolean;
  musicPaused: boolean;
  trackPos: number;
  trackDur: number;
  ytQuery: string;
  setYtQuery: (value: string) => void;
  ytResults: OnlineTrack[];
  ytStatus: string;
  queue: OnlineTrack[];
  queueIdx: number;
  playingYtTrack: OnlineTrack | null;
  activeTrackInfo: ActiveTrackSummary | null;
  musicErr: string;
  playLibraryIndex: (idx: number) => void;
  ytSearchTracks: (overrideQuery?: string) => void;
  playYoutubeNow: (item: OnlineTrack) => void;
  addToQueue: (item: OnlineTrack, mode?: 'end' | 'next') => void;
  playQueueIndex: (idx: number) => void;
  moveQueueUpNext: (idx: number) => void;
  removeFromQueue: (idx: number) => void;
  shuffleQueue: () => void;
  clearQueue: () => void;
  toggleMusic: () => void;
  stepMusic: (dir: 1 | -1, auto?: boolean) => void;
  handleMusicSeek: (pos: number) => void;
  handleMusicVolume: (vol: number) => void;
  renderVolumeIcon: (vol: number, size: number, color: string) => React.ReactNode;
}

function TrackThumbnail({
  src,
  alt,
  accent,
  active,
  sizeClass = 'w-12 h-10',
  iconSize = 16,
}: {
  src?: string;
  alt: string;
  accent: string;
  active?: boolean;
  sizeClass?: string;
  iconSize?: number;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} rounded-lg shrink-0 flex items-center justify-center border border-white/[0.08]`}
        style={{
          background: active
            ? `linear-gradient(135deg, ${accent}26, rgba(255,255,255,0.03))`
            : 'rgba(255,255,255,0.04)',
          color: active ? accent : 'rgba(255,255,255,0.45)',
        }}
      >
        <Musicnote size={iconSize} color="currentColor" variant={active ? 'Bold' : 'Linear'} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-lg object-cover shrink-0 border border-white/[0.08] bg-black/40`}
    />
  );
}

export function MusicTab({
  theme,
  cfg,
  updateCfg,
  musicSubtab,
  setMusicSubtab,
  musicSearch,
  setMusicSearch,
  selectedLibIdx,
  setSelectedLibIdx,
  playingTrackIdx,
  musicMode,
  musicPlaying,
  musicPaused,
  trackPos,
  trackDur,
  ytQuery,
  setYtQuery,
  ytResults,
  ytStatus,
  queue,
  queueIdx,
  playingYtTrack,
  activeTrackInfo,
  musicErr,
  playLibraryIndex,
  ytSearchTracks,
  playYoutubeNow,
  addToQueue,
  playQueueIndex,
  moveQueueUpNext,
  removeFromQueue,
  shuffleQueue,
  clearQueue,
  toggleMusic,
  stepMusic,
  handleMusicSeek,
  handleMusicVolume,
  renderVolumeIcon,
}: MusicTabProps) {
  const coverCanvasRef = useRef<HTMLCanvasElement>(null);
  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const [selectedYtId, setSelectedYtId] = useState<string | null>(null);
  const [activeMood, setActiveMood] = useState<string>('');
  const [previousTab, setPreviousTab] = useState<'My library' | 'YouTube'>('YouTube');

  const libRowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const ytRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const queueRowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const lastNonZeroVolRef = useRef<number>(cfg.music.volume > 0.02 ? cfg.music.volume : 0.6);

  const isPlayingNow = musicPlaying && !musicPaused;

  useEffect(() => {
    setCoverImgFailed(false);
  }, [activeTrackInfo?.thumbnail]);

  useEffect(() => {
    if (coverCanvasRef.current && (!activeTrackInfo?.thumbnail || coverImgFailed)) {
      drawMusicCover(coverCanvasRef.current, activeTrackInfo?.key || 'kyro craft', theme);
    }
  }, [activeTrackInfo, coverImgFailed, theme]);

  useEffect(() => {
    if (cfg.music.volume > 0.02) {
      lastNonZeroVolRef.current = cfg.music.volume;
    }
  }, [cfg.music.volume]);

  useEffect(() => {
    if (playingYtTrack?.id) {
      setSelectedYtId(playingYtTrack.id);
    }
  }, [playingYtTrack?.id]);

  // Smooth scroll-into-view when active/selected track changes
  useEffect(() => {
    if (musicSubtab !== 'My library') return;
    const targetIdx = musicMode === 'library' && playingTrackIdx >= 0 ? playingTrackIdx : selectedLibIdx;
    if (targetIdx >= 0 && libRowRefs.current[targetIdx]) {
      libRowRefs.current[targetIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [musicSubtab, musicMode, playingTrackIdx, selectedLibIdx]);

  useEffect(() => {
    if (musicSubtab !== 'YouTube') return;
    const targetId = selectedYtId || (musicMode === 'youtube' ? playingYtTrack?.id : null);
    if (targetId && ytRowRefs.current[targetId]) {
      ytRowRefs.current[targetId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [musicSubtab, musicMode, selectedYtId, playingYtTrack?.id, ytResults]);

  useEffect(() => {
    if (musicSubtab !== 'Queue') return;
    if (queueIdx >= 0 && queueRowRefs.current[queueIdx]) {
      queueRowRefs.current[queueIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [musicSubtab, queueIdx, queue.length]);

  const filteredLibrary = useMemo(() => {
    const q = musicSearch.trim().toLowerCase();
    return cfg.music.tracks
      .map((track, idx) => ({ track, idx }))
      .filter(({ track }) => {
        if (!q) return true;
        return (
          track.title.toLowerCase().includes(q) ||
          (track.artist || '').toLowerCase().includes(q)
        );
      });
  }, [cfg.music.tracks, musicSearch]);

  const activeLibFocus = useMemo(() => {
    const focusIdx =
      musicMode === 'library' && playingTrackIdx >= 0 && cfg.music.tracks[playingTrackIdx]
        ? playingTrackIdx
        : selectedLibIdx >= 0 && cfg.music.tracks[selectedLibIdx]
          ? selectedLibIdx
          : -1;
    if (focusIdx < 0) return null;
    return {
      idx: focusIdx,
      track: cfg.music.tracks[focusIdx],
      isCurrentlyPlaying: musicMode === 'library' && playingTrackIdx === focusIdx && musicPlaying,
    };
  }, [cfg.music.tracks, musicMode, musicPlaying, playingTrackIdx, selectedLibIdx]);

  const activeYtFocus = useMemo(() => {
    const targetId = selectedYtId || (musicMode === 'youtube' ? playingYtTrack?.id : null);
    const inResults = targetId ? ytResults.find((item) => item.id === targetId) : null;
    if (inResults) {
      return {
        item: inResults,
        isCurrentlyPlaying: musicMode === 'youtube' && playingYtTrack?.id === inResults.id && musicPlaying,
      };
    }
    if (musicMode === 'youtube' && playingYtTrack) {
      return {
        item: playingYtTrack,
        isCurrentlyPlaying: musicPlaying,
      };
    }
    return null;
  }, [musicMode, musicPlaying, playingYtTrack, selectedYtId, ytResults]);

  const activeQueueItem = useMemo(() => {
    if (queueIdx >= 0 && queue[queueIdx]) {
      return {
        idx: queueIdx,
        item: queue[queueIdx],
        isCurrentlyPlaying: musicMode === 'youtube' && musicPlaying,
      };
    }
    return null;
  }, [musicMode, musicPlaying, queue, queueIdx]);

  const progressPct = trackDur > 0 ? Math.min(100, Math.max(0, (trackPos / trackDur) * 100)) : 0;
  const volPct = Math.round(Math.min(1, Math.max(0, cfg.music.volume)) * 100);
  const radioEnabled = cfg.music.auto_radio !== false;

  const handleTabSwitch = (tab: 'My library' | 'YouTube' | 'Queue') => {
    if (tab !== 'Queue') setPreviousTab(tab);
    setMusicSubtab(tab);
  };

  const handleQueueToggle = () => {
    if (musicSubtab === 'Queue') {
      setMusicSubtab(previousTab);
    } else {
      setMusicSubtab('Queue');
    }
  };

  return (
    <div className="flex-1 min-h-0 min-w-0 grid grid-cols-1 lg:grid-cols-5 gap-3.5 font-mono-ui">
      {/* Left 60% Panel: Track Browser */}
      <div
        className="lg:col-span-3 min-w-0 rounded-2xl p-4 flex flex-col min-h-0 border border-white/[0.06]"
        style={{ background: theme.panel }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight" style={{ color: theme.accent }}>
              Music
            </h2>
            {activeTrackInfo && isPlayingNow && (
              <span
                className="text-[11px] truncate max-w-[220px] flex items-center gap-1.5"
                style={{ color: theme.dim }}
              >
                <span aria-hidden="true">·</span>
                <VolumeHigh size={12} color={theme.accent} variant="Bold" className="shrink-0" />
                <span className="truncate">{activeTrackInfo.title}</span>
              </span>
            )}
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl border border-white/[0.06]"
            style={{ background: theme.bg }}
          >
            {(['My library', 'YouTube', 'Queue'] as const).map((tab) => {
              const isTabActive = musicSubtab === tab;
              return (
                <button
                  key={tab}
                  onClick={() => handleTabSwitch(tab)}
                  className="h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0 tabular-nums"
                  style={{
                    background: isTabActive ? theme.panel2 : 'transparent',
                    color: isTabActive ? theme.accent : theme.dim,
                  }}
                >
                  {tab === 'Queue' ? `Queue (${queue.length})` : tab}
                </button>
              );
            })}
          </div>
        </div>

        {/* ---------- MY LIBRARY TAB ---------- */}
        {musicSubtab === 'My library' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <SearchNormal1
                  size={14}
                  color={theme.dim}
                  variant="Linear"
                  className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={musicSearch}
                  onChange={(e) => setMusicSearch(e.target.value)}
                  placeholder="Filter local library..."
                  className="w-full h-9 rounded-xl pl-8 pr-3 text-xs text-white border border-white/10 focus:outline-none transition-colors"
                  style={{
                    background: theme.bg,
                    borderColor: musicSearch ? theme.accent : 'rgba(255,255,255,0.1)',
                  }}
                />
              </div>

              <label
                className="h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
                style={{ background: theme.accent, color: '#04130f' }}
              >
                <MusicSquareAdd size={15} color="currentColor" variant="Linear" />
                <span>Add Songs</span>
                <input
                  type="file"
                  multiple
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    if (!files.length) return;
                    const added = files.map((f) => ({
                      id: `${f.name}-${f.size}`,
                      title: f.name.replace(/\.[^.]+$/, ''),
                      artist: 'Local file',
                      length: null,
                      url: URL.createObjectURL(f),
                      source: 'local' as const,
                    }));
                    updateCfg((prev) => ({
                      ...prev,
                      music: { ...prev.music, tracks: [...prev.music.tracks, ...added] },
                    }));
                  }}
                />
              </label>

              <button
                disabled={selectedLibIdx < 0}
                onClick={() => {
                  if (selectedLibIdx < 0) return;
                  updateCfg((prev) => ({
                    ...prev,
                    music: {
                      ...prev.music,
                      tracks: prev.music.tracks.filter((_, idx) => idx !== selectedLibIdx),
                    },
                  }));
                  setSelectedLibIdx(-1);
                }}
                className="h-9 px-3 rounded-xl text-xs text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/[0.08] whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-default transition-colors hover:bg-white/[0.05]"
                style={{ background: 'rgba(255,255,255,0.03)' }}
              >
                <Trash size={14} color="currentColor" variant="Linear" />
                <span>Remove</span>
              </button>
            </div>

            {/* Pinned Active / Selected Track Spotlight */}
            {activeLibFocus && (
              <div
                className="rounded-xl p-2.5 flex items-center gap-3 border transition-colors"
                style={{
                  background: `linear-gradient(90deg, ${theme.accent}18 0%, rgba(255,255,255,0.025) 70%)`,
                  borderColor: `${theme.accent}70`,
                }}
              >
                <TrackThumbnail
                  src={activeLibFocus.track.thumbnail}
                  alt={activeLibFocus.track.title}
                  accent={theme.accent}
                  active
                  sizeClass="w-11 h-11"
                  iconSize={18}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: theme.accent }}>
                    {activeLibFocus.isCurrentlyPlaying ? (
                      <VolumeHigh size={12} color="currentColor" variant="Bold" />
                    ) : (
                      <Musicnote size={12} color="currentColor" variant="Bold" />
                    )}
                    <span>{activeLibFocus.isCurrentlyPlaying ? 'Now Playing' : 'Active Selection'}</span>
                  </div>
                  <div className="text-[13px] font-semibold text-white truncate mt-0.5">
                    {activeLibFocus.track.title}
                  </div>
                  <div className="text-[11px] truncate tabular-nums" style={{ color: theme.dim }}>
                    {activeLibFocus.track.artist || 'Local Library'}
                    {activeLibFocus.track.length ? ` · ${fmtMs(activeLibFocus.track.length)}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => {
                      if (activeLibFocus.isCurrentlyPlaying) toggleMusic();
                      else playLibraryIndex(activeLibFocus.idx);
                    }}
                    className="h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-transform active:scale-95"
                    style={{ background: theme.accent, color: '#04130f' }}
                  >
                    {activeLibFocus.isCurrentlyPlaying && !musicPaused ? (
                      <Pause size={13} color="currentColor" variant="Bold" />
                    ) : (
                      <Play size={13} color="currentColor" variant="Bold" />
                    )}
                    <span>{activeLibFocus.isCurrentlyPlaying && !musicPaused ? 'Pause' : 'Play'}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
              {cfg.music.tracks.length === 0 ? (
                <div
                  className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-4 rounded-xl border border-dashed border-white/10"
                  style={{ background: 'rgba(0,0,0,0.16)' }}
                >
                  <Musicnote size={24} color={theme.dim} variant="Linear" className="mb-2 opacity-70" />
                  <div className="text-xs font-medium text-white/80">Your local library is empty</div>
                  <div className="text-[11px] mt-1" style={{ color: theme.dim }}>
                    Add audio files with Add Songs or stream tracks from the YouTube tab.
                  </div>
                </div>
              ) : filteredLibrary.length === 0 ? (
                <div className="text-center py-10 text-xs" style={{ color: theme.dim }}>
                  No local tracks match &ldquo;{musicSearch}&rdquo;.
                </div>
              ) : (
                filteredLibrary.map(({ track: t, idx }) => {
                  const isPlayingRow = musicPlaying && musicMode === 'library' && playingTrackIdx === idx;
                  const isSelected = selectedLibIdx === idx;
                  const isHighlighted = isPlayingRow || isSelected;
                  return (
                    <div
                      key={`${t.id}-${idx}`}
                      ref={(el) => {
                        libRowRefs.current[idx] = el;
                      }}
                      onClick={() => setSelectedLibIdx(idx)}
                      onDoubleClick={() => playLibraryIndex(idx)}
                      className="group rounded-xl px-3 py-2 flex items-center gap-3 cursor-pointer border transition-colors duration-150"
                      style={{
                        background: isHighlighted ? `${theme.accent}12` : 'rgba(255,255,255,0.025)',
                        borderColor: isHighlighted ? `${theme.accent}70` : 'rgba(255,255,255,0.06)',
                      }}
                    >
                      <span
                        className="w-6 text-center text-[11px] font-mono tabular-nums shrink-0 flex items-center justify-center"
                        style={{ color: isHighlighted ? theme.accent : theme.dim }}
                      >
                        {isPlayingRow ? (
                          <VolumeHigh size={14} color="currentColor" variant="Bold" />
                        ) : (
                          String(idx + 1).padStart(2, '0')
                        )}
                      </span>
                      <TrackThumbnail
                        src={t.thumbnail}
                        alt={t.title}
                        accent={theme.accent}
                        active={isHighlighted}
                        sizeClass="w-10 h-10"
                        iconSize={15}
                      />
                      <div className="flex-1 min-w-0">
                        <div
                          className="text-[13px] font-semibold truncate"
                          style={{ color: isHighlighted ? theme.accent : '#ffffff' }}
                        >
                          {t.title}
                        </div>
                        <div className="text-[11px] truncate tabular-nums" style={{ color: theme.dim }}>
                          {t.artist || 'Local file'}
                          {t.length ? ` · ${fmtMs(t.length)}` : ''}
                          {isPlayingRow ? ' · Playing' : isSelected ? ' · Selected' : ''}
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLibIdx(idx);
                          playLibraryIndex(idx);
                        }}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-opacity ${
                          isHighlighted ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'
                        }`}
                        style={{
                          background: isHighlighted ? theme.accent : 'rgba(255,255,255,0.07)',
                          color: isHighlighted ? '#04130f' : '#ffffff',
                        }}
                        title="Play track"
                      >
                        <Play size={12} color="currentColor" variant="Bold" />
                        <span>Play</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="text-[11px]" style={{ color: theme.dim }}>
              Click to focus a track or double-click to play immediately. Music continues across tabs.
            </div>
          </div>
        )}

        {/* ---------- YOUTUBE TAB ---------- */}
        {musicSubtab === 'YouTube' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <SearchNormal1
                  size={14}
                  color={theme.dim}
                  variant="Linear"
                  className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={ytQuery}
                  onChange={(e) => {
                    setYtQuery(e.target.value);
                    if (activeMood && e.target.value.trim().toLowerCase() !== activeMood.toLowerCase()) {
                      setActiveMood('');
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setActiveMood('');
                      ytSearchTracks();
                    }
                  }}
                  placeholder="Search song name, artist, or vibe (Phonk, Lo-fi, Minecraft OST)..."
                  className="w-full h-9 rounded-xl pl-8 pr-3 text-xs text-white border border-white/10 focus:outline-none transition-colors"
                  style={{
                    background: theme.bg,
                    borderColor: ytQuery ? theme.accent : 'rgba(255,255,255,0.1)',
                  }}
                />
              </div>
              <button
                onClick={() => {
                  setActiveMood('');
                  ytSearchTracks();
                }}
                className="h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
                style={{ background: theme.accent, color: '#04130f' }}
              >
                <SearchNormal1 size={14} color="currentColor" variant="Linear" />
                <span>Search</span>
              </button>
            </div>

            {/* Sleek Selectable Genre / Mood Filter Chips */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5 min-w-0">
              {ONLINE_CHIPS.map((ch) => {
                const isChipActive =
                  activeMood === ch || ytQuery.trim().toLowerCase() === ch.toLowerCase();
                return (
                  <button
                    key={ch}
                    onClick={() => {
                      setActiveMood(ch);
                      setYtQuery(ch);
                      ytSearchTracks(ch);
                    }}
                    className="h-7 px-2 rounded-lg text-[11px] font-medium cursor-pointer truncate border transition-colors duration-150 whitespace-nowrap"
                    style={{
                      background: isChipActive ? `${theme.accent}1f` : 'rgba(255,255,255,0.03)',
                      borderColor: isChipActive ? theme.accent : 'rgba(255,255,255,0.07)',
                      color: isChipActive ? theme.accent : 'rgba(255,255,255,0.78)',
                    }}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>

            {/* Pinned Active / Now Playing Spotlight at top of YouTube view */}
            {activeYtFocus && (
              <div
                className="rounded-xl p-2.5 flex items-center gap-3 border transition-colors"
                style={{
                  background: `linear-gradient(90deg, ${theme.accent}18 0%, rgba(255,255,255,0.025) 75%)`,
                  borderColor: `${theme.accent}75`,
                }}
              >
                <TrackThumbnail
                  src={activeYtFocus.item.thumbnail}
                  alt={activeYtFocus.item.title}
                  accent={theme.accent}
                  active
                  sizeClass="w-14 h-10"
                  iconSize={17}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: theme.accent }}>
                    {activeYtFocus.isCurrentlyPlaying ? (
                      <VolumeHigh size={12} color="currentColor" variant="Bold" />
                    ) : (
                      <Musicnote size={12} color="currentColor" variant="Bold" />
                    )}
                    <span>{activeYtFocus.isCurrentlyPlaying ? 'Now Playing' : 'Active Track'}</span>
                  </div>
                  <div className="text-[13px] font-semibold text-white truncate mt-0.5">
                    {activeYtFocus.item.title}
                  </div>
                  <div className="text-[11px] truncate tabular-nums" style={{ color: theme.dim }}>
                    {activeYtFocus.item.artist || 'YouTube'}
                    {activeYtFocus.item.type === 'playlist'
                      ? ` · ${activeYtFocus.item.videoCount || 0} tracks`
                      : activeYtFocus.item.length
                        ? ` · ${fmtMs(activeYtFocus.item.length)}`
                        : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => {
                      if (activeYtFocus.isCurrentlyPlaying) toggleMusic();
                      else playYoutubeNow(activeYtFocus.item);
                    }}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    style={{ background: theme.accent, color: '#04130f' }}
                  >
                    {activeYtFocus.isCurrentlyPlaying && !musicPaused ? (
                      <Pause size={12} color="currentColor" variant="Bold" />
                    ) : (
                      <Play size={12} color="currentColor" variant="Bold" />
                    )}
                    <span>{activeYtFocus.isCurrentlyPlaying && !musicPaused ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    onClick={() => addToQueue(activeYtFocus.item, 'end')}
                    className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1 border border-white/[0.08] whitespace-nowrap shrink-0 hover:bg-white/[0.06]"
                    style={{ background: 'rgba(255,255,255,0.04)' }}
                  >
                    <Add size={13} color="currentColor" variant="Linear" />
                    <span>Queue</span>
                  </button>
                  <button
                    onClick={() => addToQueue(activeYtFocus.item, 'next')}
                    className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1 border border-white/[0.08] whitespace-nowrap shrink-0 hover:bg-white/[0.06]"
                    style={{ background: 'rgba(255,255,255,0.04)' }}
                  >
                    <Next size={12} color="currentColor" variant="Linear" />
                    <span>Next</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="text-[11px] truncate" style={{ color: theme.dim }}>
                {ytStatus}
              </div>
              {ytResults.length > 0 && (
                <button
                  onClick={() => {
                    const first = ytResults.find((r) => r.type !== 'playlist') || ytResults[0];
                    if (first) {
                      setSelectedYtId(first.id);
                      playYoutubeNow(first);
                    }
                  }}
                  className="h-6 px-2.5 rounded-lg text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 border transition-colors hover:opacity-90"
                  style={{
                    background: `${theme.accent}1f`,
                    borderColor: `${theme.accent}70`,
                    color: theme.accent,
                  }}
                  title="Play first track and auto-fill queue with this vibe"
                >
                  <Radio size={11} color="currentColor" variant="Linear" />
                  <span>Play Radio</span>
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
              {ytResults.map((it, idx) => {
                const isPlaylist = it.type === 'playlist';
                const isPlayingCard = musicMode === 'youtube' && playingYtTrack?.id === it.id && musicPlaying;
                const isSelectedCard = selectedYtId === it.id;
                const isHighlighted = isPlayingCard || isSelectedCard;

                return (
                  <div
                    key={`${it.id}-${idx}`}
                    ref={(el) => {
                      ytRowRefs.current[it.id] = el;
                    }}
                    onClick={() => setSelectedYtId(it.id)}
                    onDoubleClick={() => {
                      setSelectedYtId(it.id);
                      playYoutubeNow(it);
                    }}
                    className="rounded-xl p-2.5 flex items-center gap-3 cursor-pointer border transition-colors duration-150 hover:bg-white/[0.04]"
                    style={{
                      background: isHighlighted ? `${theme.accent}12` : 'rgba(255,255,255,0.025)',
                      borderColor: isHighlighted ? `${theme.accent}75` : 'rgba(255,255,255,0.06)',
                    }}
                  >
                    <TrackThumbnail
                      src={it.thumbnail}
                      alt={it.title}
                      accent={theme.accent}
                      active={isHighlighted}
                      sizeClass="w-14 h-10"
                      iconSize={16}
                    />
                    <div className="flex-1 min-w-0">
                      <div
                        className="text-[13px] font-semibold truncate flex items-center gap-1.5"
                        style={{ color: isHighlighted ? theme.accent : '#ffffff' }}
                      >
                        {isPlayingCard && (
                          <VolumeHigh size={13} color="currentColor" variant="Bold" className="shrink-0" />
                        )}
                        <span className="truncate">{it.title}</span>
                      </div>
                      <div className="text-[11px] truncate tabular-nums mt-0.5" style={{ color: theme.dim }}>
                        {isPlaylist ? 'Playlist · ' : ''}
                        {it.artist || 'YouTube'}
                        {isPlaylist
                          ? ` · ${it.videoCount || 0} tracks`
                          : it.length
                            ? ` · ${fmtMs(it.length)}`
                            : ''}
                        {isPlayingCard ? ' · Playing' : isSelectedCard ? ' · Selected' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedYtId(it.id);
                          playYoutubeNow(it);
                        }}
                        className="h-7 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
                        style={{ background: theme.accent, color: '#04130f' }}
                      >
                        <Play size={12} color="currentColor" variant="Bold" />
                        <span>Play</span>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedYtId(it.id);
                          addToQueue(it, 'end');
                        }}
                        className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1 border border-white/[0.08] whitespace-nowrap shrink-0 hover:bg-white/[0.06]"
                        style={{ background: 'rgba(255,255,255,0.03)' }}
                      >
                        <Add size={13} color="currentColor" variant="Linear" />
                        <span>Queue</span>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedYtId(it.id);
                          addToQueue(it, 'next');
                        }}
                        className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1 border border-white/[0.08] whitespace-nowrap shrink-0 hover:bg-white/[0.06]"
                        style={{ background: 'rgba(255,255,255,0.03)' }}
                      >
                        <Next size={12} color="currentColor" variant="Linear" />
                        <span>Next</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ---------- QUEUE TAB ---------- */}
        {musicSubtab === 'Queue' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs tabular-nums" style={{ color: theme.dim }}>
                {queue.length
                  ? `${queue.length} track${queue.length === 1 ? '' : 's'} queued`
                  : 'Queue is empty'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={shuffleQueue}
                  disabled={queue.length < 2}
                  className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/[0.08] whitespace-nowrap shrink-0 disabled:opacity-40 hover:bg-white/[0.05]"
                  style={{ background: 'rgba(255,255,255,0.03)' }}
                >
                  <Shuffle size={12} color="currentColor" variant="Linear" />
                  <span>Shuffle</span>
                </button>
                <button
                  onClick={clearQueue}
                  disabled={queue.length === 0}
                  className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/[0.08] whitespace-nowrap shrink-0 disabled:opacity-40 hover:bg-white/[0.05]"
                  style={{ background: 'rgba(255,255,255,0.03)' }}
                >
                  <Trash size={12} color="currentColor" variant="Linear" />
                  <span>Clear queue</span>
                </button>
              </div>
            </div>

            {/* Pinned Active Queue Item Spotlight */}
            {activeQueueItem && (
              <div
                className="rounded-xl p-2.5 flex items-center gap-3 border"
                style={{
                  background: `linear-gradient(90deg, ${theme.accent}18 0%, rgba(255,255,255,0.025) 75%)`,
                  borderColor: `${theme.accent}75`,
                }}
              >
                <TrackThumbnail
                  src={activeQueueItem.item.thumbnail}
                  alt={activeQueueItem.item.title}
                  accent={theme.accent}
                  active
                  sizeClass="w-14 h-10"
                  iconSize={16}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums" style={{ color: theme.accent }}>
                    <VolumeHigh size={12} color="currentColor" variant="Bold" />
                    <span>Now Playing · #{activeQueueItem.idx + 1} in Queue</span>
                  </div>
                  <div className="text-[13px] font-semibold text-white truncate mt-0.5">
                    {activeQueueItem.item.title}
                  </div>
                  <div className="text-[11px] truncate tabular-nums" style={{ color: theme.dim }}>
                    {activeQueueItem.item.artist || 'YouTube'}
                    {activeQueueItem.item.length ? ` · ${fmtMs(activeQueueItem.item.length)}` : ''}
                  </div>
                </div>
                <button
                  onClick={() => {
                    if (activeQueueItem.isCurrentlyPlaying) toggleMusic();
                    else playQueueIndex(activeQueueItem.idx);
                  }}
                  className="h-7 px-3 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  style={{ background: theme.accent, color: '#04130f' }}
                >
                  {activeQueueItem.isCurrentlyPlaying && !musicPaused ? (
                    <Pause size={12} color="currentColor" variant="Bold" />
                  ) : (
                    <Play size={12} color="currentColor" variant="Bold" />
                  )}
                  <span>{activeQueueItem.isCurrentlyPlaying && !musicPaused ? 'Pause' : 'Play'}</span>
                </button>
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
              {queue.length === 0 ? (
                <div
                  className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-4 rounded-xl border border-dashed border-white/10"
                  style={{ background: 'rgba(0,0,0,0.16)' }}
                >
                  <Music size={24} color={theme.dim} variant="Linear" className="mb-2 opacity-70" />
                  <div className="text-xs font-medium text-white/80">Your queue is empty</div>
                  <div className="text-[11px] mt-1" style={{ color: theme.dim }}>
                    Search a song or click a genre chip in YouTube and hit Play — similar tracks queue automatically.
                  </div>
                </div>
              ) : (
                queue.map((item, idx) => {
                  const active = idx === queueIdx && musicMode === 'youtube';
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      ref={(el) => {
                        queueRowRefs.current[idx] = el;
                      }}
                      onDoubleClick={() => playQueueIndex(idx)}
                      className="rounded-xl p-2.5 flex items-center gap-3 cursor-pointer border transition-colors duration-150 hover:bg-white/[0.04]"
                      style={{
                        background: active ? `${theme.accent}12` : 'rgba(255,255,255,0.025)',
                        borderColor: active ? `${theme.accent}75` : 'rgba(255,255,255,0.06)',
                      }}
                    >
                      <span
                        className="w-6 text-center text-[11px] font-mono tabular-nums shrink-0 flex items-center justify-center"
                        style={{ color: active ? theme.accent : theme.dim }}
                      >
                        {active ? (
                          <VolumeHigh size={14} color="currentColor" variant="Bold" />
                        ) : (
                          String(idx + 1).padStart(2, '0')
                        )}
                      </span>
                      <TrackThumbnail
                        src={item.thumbnail}
                        alt={item.title}
                        accent={theme.accent}
                        active={active}
                        sizeClass="w-12 h-9"
                        iconSize={15}
                      />
                      <div className="flex-1 min-w-0">
                        <div
                          className="text-[13px] font-semibold truncate"
                          style={{ color: active ? theme.accent : '#ffffff' }}
                        >
                          {item.title}
                        </div>
                        <div className="text-[11px] truncate tabular-nums mt-0.5" style={{ color: theme.dim }}>
                          {item.artist || 'YouTube'}
                          {item.length ? ` · ${fmtMs(item.length)}` : ''}
                          {active ? ' · Now Playing' : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            playQueueIndex(idx);
                          }}
                          className="h-7 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center justify-center"
                          style={{ background: theme.accent, color: '#04130f' }}
                          title="Play track"
                        >
                          <Play size={12} color="currentColor" variant="Bold" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            moveQueueUpNext(idx);
                          }}
                          className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1 border border-white/[0.08] whitespace-nowrap shrink-0 hover:bg-white/[0.06]"
                          style={{ background: 'rgba(255,255,255,0.03)' }}
                        >
                          <ArrowUp2 size={12} color="currentColor" variant="Linear" />
                          <span>Next</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFromQueue(idx);
                          }}
                          className="h-7 px-2 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center justify-center border border-white/[0.08] hover:bg-white/[0.06]"
                          style={{ background: 'rgba(255,255,255,0.03)' }}
                          title="Remove from queue"
                        >
                          <CloseCircle size={13} color="currentColor" variant="Linear" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="text-[11px]" style={{ color: theme.dim }}>
              Tracks play in order automatically. Use loop, shuffle, and Auto-Radio controls on the right.
            </div>
          </div>
        )}
      </div>

      {/* Right 40% Panel: Now Playing */}
      <div
        className="lg:col-span-2 min-w-0 rounded-2xl p-4 flex flex-col justify-between min-h-0 overflow-y-auto overflow-x-hidden border border-white/[0.06]"
        style={{ background: theme.panel }}
      >
        <div className="flex items-center justify-between gap-2 w-full min-w-0">
          <h3 className="text-sm font-semibold tracking-tight text-white truncate">Now Playing</h3>
          <button
            onClick={handleQueueToggle}
            className="h-7 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 tabular-nums"
            style={{
              background: musicSubtab === 'Queue' ? `${theme.accent}1f` : 'rgba(255,255,255,0.03)',
              borderColor: musicSubtab === 'Queue' ? theme.accent : 'rgba(255,255,255,0.08)',
              color: musicSubtab === 'Queue' ? theme.accent : theme.dim,
            }}
            title="Toggle Queue view"
          >
            <Music size={13} color="currentColor" variant="Linear" />
            <span>Queue · {queue.length}</span>
          </button>
        </div>

        <div className="flex flex-col items-center w-full min-w-0 my-auto py-3">
          {/* Rounded Square Cover with Subtle Ambient Glow */}
          <div className="relative">
            {isPlayingNow && (
              <div
                aria-hidden="true"
                className="absolute -inset-4 rounded-3xl opacity-65 pointer-events-none"
                style={{
                  background: `radial-gradient(circle, ${theme.accent}40 0%, transparent 70%)`,
                }}
              />
            )}
            <div
              className="relative w-44 h-44 rounded-2xl overflow-hidden border border-white/10 flex items-center justify-center"
              style={{
                background: 'rgba(0,0,0,0.3)',
                boxShadow: isPlayingNow ? `0 14px 34px -10px ${theme.accent}44` : '0 10px 24px -12px rgba(0,0,0,0.6)',
              }}
            >
              {activeTrackInfo?.thumbnail && !coverImgFailed ? (
                <img
                  src={activeTrackInfo.thumbnail}
                  alt={activeTrackInfo.title}
                  referrerPolicy="no-referrer"
                  onError={() => setCoverImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : activeTrackInfo ? (
                <canvas ref={coverCanvasRef} width={176} height={176} className="w-full h-full block" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2" style={{ background: theme.bg }}>
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center border border-white/[0.08]"
                    style={{ background: 'rgba(255,255,255,0.03)', color: theme.dim }}
                  >
                    <Musicnote size={22} color="currentColor" variant="Linear" />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 w-full min-w-0 text-center px-1">
            <div className="text-[15px] font-semibold text-white line-clamp-2 break-words leading-snug">
              {activeTrackInfo ? activeTrackInfo.title : 'Nothing playing'}
            </div>
            <div className="text-xs truncate mt-1" style={{ color: theme.dim }}>
              {activeTrackInfo
                ? `${activeTrackInfo.artist || (musicMode === 'youtube' ? 'YouTube' : 'Local Library')} · ${
                    musicMode === 'youtube' ? 'YouTube' : 'Library'
                  }`
                : 'Select a local track or pick a song/vibe in YouTube Radio'}
            </div>
          </div>

          {/* Interactive Seek / Progress Bar */}
          <div className="w-full min-w-0 mt-4">
            <div className="relative h-5 flex items-center group">
              <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.09)' }}>
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{ width: `${progressPct}%`, background: theme.accent }}
                />
              </div>
              <input
                type="range"
                aria-label="Seek track position"
                min={0}
                max={trackDur || 1}
                step={0.5}
                value={Math.min(trackPos, trackDur || 1)}
                disabled={!trackDur}
                onChange={(e) => handleMusicSeek(Number(e.target.value))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums" style={{ color: theme.dim }}>
              <span>{musicPlaying || trackPos > 0 ? fmtMs(trackPos) : '0:00'}</span>
              <span>{trackDur ? fmtMs(trackDur) : '0:00'}</span>
            </div>
          </div>

          {/* Center Transport Controls */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3 w-full min-w-0">
            <button
              onClick={() =>
                updateCfg((p) => ({ ...p, music: { ...p.music, shuffle: !p.music.shuffle } }))
              }
              className="w-9 h-9 rounded-xl cursor-pointer inline-flex items-center justify-center border transition-colors"
              style={{
                background: cfg.music.shuffle ? `${theme.accent}22` : 'rgba(255,255,255,0.03)',
                borderColor: cfg.music.shuffle ? theme.accent : 'rgba(255,255,255,0.07)',
                color: cfg.music.shuffle ? theme.accent : theme.dim,
              }}
              title="Shuffle"
            >
              <Shuffle size={16} color="currentColor" variant="Linear" />
            </button>

            <button
              onClick={() => stepMusic(-1)}
              className="w-9 h-9 rounded-xl text-white cursor-pointer inline-flex items-center justify-center border border-white/[0.07] hover:bg-white/[0.06] transition-colors"
              style={{ background: 'rgba(255,255,255,0.03)' }}
              title="Previous"
            >
              <Previous size={16} color="currentColor" variant="Linear" />
            </button>

            <button
              onClick={toggleMusic}
              className="w-12 h-12 rounded-full cursor-pointer inline-flex items-center justify-center transition-transform duration-150 hover:scale-[1.04] active:scale-[0.96] shadow-md"
              style={{ background: theme.accent, color: '#04130f' }}
              title="Play / Pause"
            >
              {isPlayingNow ? (
                <Pause size={21} color="currentColor" variant="Bold" />
              ) : (
                <Play size={21} color="currentColor" variant="Bold" />
              )}
            </button>

            <button
              onClick={() => stepMusic(1)}
              className="w-9 h-9 rounded-xl text-white cursor-pointer inline-flex items-center justify-center border border-white/[0.07] hover:bg-white/[0.06] transition-colors"
              style={{ background: 'rgba(255,255,255,0.03)' }}
              title="Next"
            >
              <Next size={16} color="currentColor" variant="Linear" />
            </button>

            <button
              onClick={() => {
                const order: ('off' | 'all' | 'one')[] = ['off', 'all', 'one'];
                const next = order[(order.indexOf(cfg.music.repeat) + 1) % 3];
                updateCfg((p) => ({ ...p, music: { ...p.music, repeat: next } }));
              }}
              className="h-9 px-2.5 rounded-xl text-[11px] cursor-pointer inline-flex items-center justify-center gap-1 border transition-colors whitespace-nowrap shrink-0"
              style={{
                background: cfg.music.repeat !== 'off' ? `${theme.accent}22` : 'rgba(255,255,255,0.03)',
                borderColor: cfg.music.repeat !== 'off' ? theme.accent : 'rgba(255,255,255,0.07)',
                color: cfg.music.repeat !== 'off' ? theme.accent : theme.dim,
                fontWeight: cfg.music.repeat !== 'off' ? 600 : 400,
              }}
              title="Loop mode"
            >
              {cfg.music.repeat === 'one' ? (
                <RepeateOne size={14} color="currentColor" variant="Linear" />
              ) : (
                <RepeateMusic size={14} color="currentColor" variant="Linear" />
              )}
              <span>{({ off: 'Off', all: 'Queue', one: 'Track' } as const)[cfg.music.repeat]}</span>
            </button>
          </div>
        </div>

        {/* Bottom Controls: Auto-Radio, Volume & Launch Preferences */}
        <div className="w-full min-w-0 space-y-3 pt-3 border-t border-white/[0.06]">
          <button
            onClick={() =>
              updateCfg((p) => ({
                ...p,
                music: { ...p.music, auto_radio: p.music.auto_radio === false },
              }))
            }
            className="w-full max-w-full min-w-0 h-8 px-3 rounded-xl text-[11px] font-semibold cursor-pointer border transition-colors inline-flex items-center justify-center gap-1.5"
            style={{
              background: radioEnabled ? `${theme.accent}18` : 'rgba(255,255,255,0.03)',
              borderColor: radioEnabled ? `${theme.accent}90` : 'rgba(255,255,255,0.08)',
              color: radioEnabled ? theme.accent : theme.dim,
            }}
            title="Continuously find and queue related YouTube songs"
          >
            <Radio size={14} color="currentColor" variant="Linear" className="shrink-0" />
            <span className="truncate">{radioEnabled ? 'Auto-Radio: ON' : 'Auto-Radio: OFF'}</span>
          </button>

          <div className="w-full min-w-0 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (cfg.music.volume > 0.01) {
                  lastNonZeroVolRef.current = cfg.music.volume;
                  handleMusicVolume(0);
                } else {
                  handleMusicVolume(lastNonZeroVolRef.current || 0.6);
                }
              }}
              className="shrink-0 cursor-pointer inline-flex items-center justify-center hover:opacity-80"
              title="Mute / Unmute"
            >
              {renderVolumeIcon(cfg.music.volume, 16, cfg.music.volume <= 0.01 ? theme.accent : theme.dim)}
            </button>
            <div className="relative flex-1 min-w-0 h-5 flex items-center">
              <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.09)' }}>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${volPct}%`, background: theme.accent }}
                />
              </div>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.01}
                value={cfg.music.volume}
                onChange={(e) => handleMusicVolume(Number(e.target.value))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            <span className="w-9 shrink-0 text-right text-[11px] font-mono tabular-nums" style={{ color: theme.dim }}>
              {volPct}%
            </span>
          </div>

          <div className="w-full min-w-0 space-y-2 text-xs pt-1" style={{ color: theme.dim }}>
            <label className="w-full min-w-0 flex items-center gap-2 cursor-pointer hover:text-white transition-colors">
              <input
                type="checkbox"
                checked={cfg.music.autoplay}
                onChange={(e) =>
                  updateCfg((p) => ({ ...p, music: { ...p.music, autoplay: e.target.checked } }))
                }
                className="shrink-0"
                style={{ accentColor: theme.accent }}
              />
              <span className="min-w-0 leading-snug break-words">Autoplay when launcher opens</span>
            </label>
            <label className="w-full min-w-0 flex items-center gap-2 cursor-pointer hover:text-white transition-colors">
              <input
                type="checkbox"
                checked={cfg.music.mute_mc}
                onChange={(e) =>
                  updateCfg((p) => ({ ...p, music: { ...p.music, mute_mc: e.target.checked } }))
                }
                className="shrink-0"
                style={{ accentColor: theme.accent }}
              />
              <span className="min-w-0 leading-snug break-words">Mute Minecraft&apos;s own music</span>
            </label>
          </div>
          {musicErr && <div className="text-xs text-rose-400 break-words">{musicErr}</div>}
        </div>
      </div>
    </div>
  );
}
