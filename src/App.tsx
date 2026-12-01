import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Add,
  ArchiveAdd,
  Box1,
  Clock,
  CloseCircle,
  CommandSquare,
  Copy,
  Cpu,
  DocumentDownload,
  Driver,
  Edit2,
  ExportSquare,
  Flash,
  FolderAdd,
  FolderOpen,
  Gallery,
  Game,
  Global,
  Import as ImportIcon,
  InfoCircle,
  Layer,
  LogoutCurve,
  Magicpen,
  Music,
  Musicnote,
  Next,
  Pause,
  Play,
  Previous,
  RecordCircle,
  Refresh2,
  SearchNormal1,
  Setting2,
  TickCircle,
  Trash,
  User,
  UserSearch,
  UserSquare,
  VolumeHigh,
  VolumeLow1,
  VolumeSlash,
} from 'iconsax-reactjs';
import { Newspaper } from 'lucide-react';
import {
  DEFAULT_CONFIG,
  DEFAULT_INSTANCE_BG,
  DEFAULT_JVM_ARGS,
  DEFAULT_OFFLINE_NEWS,
  FALLBACK_VERSIONS,
  GALLERY_PLAYERS,
  InstanceLoader,
  LauncherConfig,
  LauncherInstance,
  LocalFolderInspection,
  McNewsItem,
  OnlineTrack,
  PageId,
  THEMES,
} from './types/launcher';
import { fmtMs, fmtTime, getFallbackSteveSkinDataUrl, hexRgb, lerpColor, readImageFileAsDataUrl } from './utils/canvasArt';
import { inspectLocalFileList } from './utils/localInstanceInspector';
import { clearBrandingBlob, isVideoFile, loadBrandingBlob, saveBrandingBlob } from './utils/mediaStore';
import {
  CURATED_SHADERS,
  HARDWARE_TIERS,
  inferShaderTierFromCategories,
} from './data/curatedShaders';
import {
  AllVersionsModal,
  CloneInstanceModal,
  ConfirmModal,
  EditInstanceModal,
  ImportLocalFolderModal,
  LoginOverlay,
  SyncConfigsModal,
} from './components/Overlays';
import { SkinBodyCanvas, SkinFaceThumb, SkinGalleryTile, SkinSearchResultCard } from './components/SkinCanvasWidgets';
import { MusicTab } from './components/MusicTab';
import { NewsTab } from './components/NewsTab';
import { Navbar } from './components/Navbar';
import { InstanceOverview } from './components/InstanceOverview';
import { PlayHero } from './components/PlayHero';
import { BottomActionBar } from './components/BottomActionBar';
import { LogDrawer } from './components/LogDrawer';
import { readPackArchiveMeta, readZipEntries } from './utils/browserZip';
import { ContentPackEntry, JavaRuntimeEntry, ScreenshotEntry } from './types/launcher';
import {
  checkInstanceInstalledBridge,
  deleteInstanceFilesBridge,
  enrichCuratedShadersBridge,
  fetchMinecraftNewsBridge,
  getSystemInfoBridge,
  installMinecraftVersionBridge,
  type InstallStatusPayload,
  isTauriRuntime,
  killMinecraftBridge,
  launchMinecraftBridge,
  openExternalUrlBridge,
  openFolderBridge,
  relatedYoutubeMusicBridge,
  resolveYoutubeAudioBridge,
  saveSkinToInstanceBridge,
  searchCurseForgeBridge,
  searchModrinthBridge,
  searchSkinsCatalogBridge,
  searchYoutubeMusicBridge,
  type SkinSearchItem,
  subscribeMinecraftEvents,
} from './utils/tauriBridge';
import { getRelatedFallbackTracks } from './data/youtubeMusicCatalog';
import { checkForLauncherUpdate, type LauncherUpdate } from './utils/updateBridge';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const STORAGE_KEY = 'kyro_craft_web_cfg_v8';

function loadStoredConfig(): LauncherConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const safeBg = typeof parsed.bgDataUrl === 'string' && !parsed.bgDataUrl.startsWith('blob:') ? parsed.bgDataUrl : '';
      const rawInsts = Array.isArray(parsed.instances) && parsed.instances.length ? parsed.instances : DEFAULT_CONFIG.instances;
      const instances = rawInsts.map((inst: LauncherInstance) => ({
        ...inst,
        mods: Array.isArray(inst.mods) ? inst.mods : [],
        resourcepacks: Array.isArray(inst.resourcepacks) ? inst.resourcepacks : [],
        shaderpacks: Array.isArray(inst.shaderpacks) ? inst.shaderpacks : [],
        worlds: Array.isArray(inst.worlds) ? inst.worlds : [],
      }));
      const restParsed = parsed && typeof parsed === 'object' ? { ...parsed } : {};
      delete restParsed.curseforge_api_key;
      delete restParsed.intro;
      const safeJvmArgs =
        typeof restParsed.jvm_args === 'string' && restParsed.jvm_args.trim()
          ? restParsed.jvm_args
          : DEFAULT_JVM_ARGS;
      return {
        ...DEFAULT_CONFIG,
        ...restParsed,
        theme: restParsed.theme === 'Neon Mint' ? 'Graphite' : restParsed.theme || DEFAULT_CONFIG.theme,
        jvm_args: safeJvmArgs,
        bgDataUrl: safeBg,
        bgIsVideo: safeBg ? Boolean(restParsed.bgIsVideo) : false,
        recent_servers: Array.isArray(restParsed.recent_servers) ? restParsed.recent_servers : [],
        discovered_javas: Array.isArray(restParsed.discovered_javas) ? restParsed.discovered_javas : [],
        screenshots: Array.isArray(restParsed.screenshots) ? restParsed.screenshots : [],
        music: { ...DEFAULT_CONFIG.music, ...(restParsed.music || {}) },
        instances,
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_CONFIG;
}

function getRequiredJavaMajorWeb(mcVersion = ''): number {
  const m = String(mcVersion || '').trim().match(/^1\.(\d+)(?:\.(\d+))?/);
  if (m) {
    const minor = parseInt(m[1], 10);
    const patch = parseInt(m[2] || '0', 10);
    if (minor <= 16) return 8;
    if (minor >= 21 || (minor === 20 && patch >= 5)) return 21;
    return 17;
  }
  const snap = String(mcVersion || '').trim().match(/^(\d{2})w/i);
  if (snap) {
    const yy = parseInt(snap[1], 10);
    if (yy >= 24) return 21;
    if (yy >= 21) return 17;
    return 8;
  }
  return 17;
}

function buildVersionIdForLoader(mcVersion: string, loader: InstanceLoader, loaderVer = ''): string {
  if (loader === 'Fabric') return `fabric-loader-${loaderVer || '0.16.9'}-${mcVersion}`;
  if (loader === 'Quilt') return `quilt-loader-${loaderVer || '0.26.4'}-${mcVersion}`;
  if (loader === 'Forge') return `${mcVersion}-forge-${loaderVer || 'latest'}`;
  if (loader === 'NeoForge') return `neoforge-${loaderVer || mcVersion}`;
  return mcVersion;
}

function supportsQuickPlayWeb(mcVersion = ''): boolean {
  const m = String(mcVersion || '').trim().match(/^(\d+)\.(\d+)/);
  if (m) {
    const maj = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    return maj > 1 || (maj === 1 && min >= 20);
  }
  const snap = String(mcVersion || '').trim().match(/^(\d{2})w(\d{2})/i);
  if (snap) {
    const yy = parseInt(snap[1], 10);
    const ww = parseInt(snap[2], 10);
    return yy > 23 || (yy === 23 && ww >= 14);
  }
  return true;
}

const NAV_ITEMS: { id: PageId; label: string }[] = [
  { id: 'Play', label: 'Play' },
  { id: 'Instances', label: 'Instances' },
  { id: 'Servers', label: 'Servers' },
  { id: 'Mods', label: 'Mods' },
  { id: 'Shaders', label: 'Shaders' },
  { id: 'Skins', label: 'Skins' },
  { id: 'Music', label: 'Music' },
  { id: 'Worlds', label: 'Worlds' },
  { id: 'News', label: 'News' },
  { id: 'Console', label: 'Console' },
  { id: 'Settings', label: 'Settings' },
  { id: 'About', label: 'About' },
];

function renderNavIcon(id: PageId, color: string) {
  const props = { size: 18, color, variant: 'Linear' as const };
  switch (id) {
    case 'Play':
      return <Play {...props} />;
    case 'Instances':
      return <Layer {...props} />;
    case 'Servers':
      return <Driver {...props} />;
    case 'Mods':
      return <Box1 {...props} />;
    case 'Shaders':
      return <Magicpen {...props} />;
    case 'Skins':
      return <UserSquare {...props} />;
    case 'Music':
      return <Music {...props} />;
    case 'Worlds':
      return <Global {...props} />;
    case 'News':
      return <Newspaper size={18} color={color} />;
    case 'Console':
      return <CommandSquare {...props} />;
    case 'Settings':
      return <Setting2 {...props} />;
    case 'About':
      return <InfoCircle {...props} />;
  }
}

function renderVolumeIcon(vol: number, size: number, color: string) {
  if (vol <= 0.01) return <VolumeSlash size={size} color={color} variant="Linear" />;
  if (vol <= 0.5) return <VolumeLow1 size={size} color={color} variant="Linear" />;
  return <VolumeHigh size={size} color={color} variant="Linear" />;
}

interface ContentHit {
  source?: 'modrinth' | 'curseforge';
  contentType?: 'mod' | 'modpack' | 'resourcepack' | 'shader';
  project_id: string;
  slug?: string;
  title: string;
  author: string;
  description: string;
  downloads: number;
  icon_url?: string;
  categories?: string[];
  mcVersion?: string;
  loader?: string;
  pageUrl?: string;
}

export default function App() {
  const [cfg, setCfg] = useState<LauncherConfig>(() => loadStoredConfig());
  const [page, setPage] = useState<PageId>('Play');
  const [signedIn, setSignedIn] = useState<boolean>(() => {
    const c = loadStoredConfig();
    return Boolean(c.remember?.name);
  });
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [confirmPrompt, setConfirmPrompt] = useState<{
    msg: string;
    title?: string;
    confirmLabel?: string;
    danger?: boolean;
    resolve: (v: boolean) => void;
  } | null>(null);
  const [installStatusMap, setInstallStatusMap] = useState<Record<string, InstallStatusPayload>>({});
  const [installingInstName, setInstallingInstName] = useState<string | null>(null);
  const [deletingInstName, setDeletingInstName] = useState<string | null>(null);

  // Live Launcher Status & Console
  const [footerStatus, setFooterStatus] = useState('Idle');
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [gameRunning, setGameRunning] = useState(false);
  const [showLogDrawer, setShowLogDrawer] = useState(false);
  const [launcherUpdate, setLauncherUpdate] = useState<LauncherUpdate | null>(null);
  const [updateProgress, setUpdateProgress] = useState<{ downloaded: number; total: number | null } | null>(null);
  const [updateError, setUpdateError] = useState('');
  const [logs, setLogs] = useState<string>(() => {
    const t = new Date().toTimeString().slice(0, 8);
    return (
      `Launcher and game logs appear here (downloads, installs, errors, Minecraft output).\n` +
      `[${t}] Kyro Craft Launcher 8.0 ready.\n`
    );
  });

  // Play tab state
  const [initialNewsCache] = useState<{ items: McNewsItem[]; source: 'CACHED' | 'OFFLINE' }>(() => {
    try {
      const raw = localStorage.getItem('kyro_mc_news_cache_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
          return { items: parsed.items, source: 'CACHED' };
        }
      }
    } catch {
      // ignore invalid cache
    }
    return { items: DEFAULT_OFFLINE_NEWS, source: 'OFFLINE' };
  });
  const [newsItems, setNewsItems] = useState<McNewsItem[]>(initialNewsCache.items);
  const [newsSource, setNewsSource] = useState<'LIVE' | 'CACHED' | 'OFFLINE'>(initialNewsCache.source);
  const [activeNewsPreview, setActiveNewsPreview] = useState<McNewsItem | null>(null);
  const [allVersions, setAllVersions] = useState<{ id: string; type: string }[]>(
    FALLBACK_VERSIONS.map((id) => ({ id, type: 'release' }))
  );
  const [instBgFailed, setInstBgFailed] = useState(false);

  // Instances tab form
  const [newInstName, setNewInstName] = useState('');
  const [newInstDesc, setNewInstDesc] = useState('');
  const [newInstIcon, setNewInstIcon] = useState('');
  const [newInstIconFailed, setNewInstIconFailed] = useState(false);
  const [editingInstName, setEditingInstName] = useState<string | null>(null);
  const [cloningInstName, setCloningInstName] = useState<string | null>(null);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [localInspection, setLocalInspection] = useState<LocalFolderInspection | null>(null);
  const localFolderInputRef = useRef<HTMLInputElement>(null);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [newInstVer, setNewInstVer] = useState('1.20.4');
  const [newInstLoader, setNewInstLoader] = useState<InstanceLoader>('Vanilla');
  const [newInstRam, setNewInstRam] = useState(4);
  const [instStatus, setInstStatus] = useState('');

  // Servers tab
  const [srvName, setSrvName] = useState('');
  const [srvAddr, setSrvAddr] = useState('');
  const [srvStatusMap, setSrvStatusMap] = useState<Record<string, { online: boolean | null; latencyMs?: number; text: string }>>({});

  // Mods & Content tab
  const [modsSubtab, setModsSubtab] = useState<'Installed' | 'Browse Content'>('Installed');
  const [installedKind, setInstalledKind] = useState<'mods' | 'resourcepacks' | 'shaderpacks'>('mods');
  const [contentProvider, setContentProvider] = useState<'modrinth' | 'curseforge'>('modrinth');
  const [contentType, setContentType] = useState<'mod' | 'modpack' | 'resourcepack' | 'shader'>('mod');
  const [loaderSwitchTarget, setLoaderSwitchTarget] = useState<InstanceLoader>('Vanilla');
  const [browseMcMode, setBrowseMcMode] = useState<'All' | 'instance'>('instance');
  const [browseMcExplicit, setBrowseMcExplicit] = useState(false);
  const [browseLoader, setBrowseLoader] = useState<'All' | 'Fabric' | 'Forge' | 'NeoForge' | 'Quilt'>(() => {
    const initLoader = loadStoredConfig().instances.find((i) => i.name === loadStoredConfig().selected)?.loader;
    return initLoader === 'Fabric' || initLoader === 'Forge' || initLoader === 'NeoForge' || initLoader === 'Quilt'
      ? initLoader
      : 'All';
  });
  const [browseLoaderExplicit, setBrowseLoaderExplicit] = useState(false);
  const [mrQuery, setMrQuery] = useState('');
  const [mrSort, setMrSort] = useState('Popular');
  const [mrHits, setMrHits] = useState<ContentHit[]>([]);
  const [mrTotal, setMrTotal] = useState(0);
  const [mrOffset, setMrOffset] = useState(0);
  const [mrStatus, setMrStatus] = useState('');
  const [mrLoadedKey, setMrLoadedKey] = useState<string | null>(null);

  // Shaders tab
  const [shaderSubtab, setShaderSubtab] = useState<'Curated Picks' | 'Browse Modrinth' | 'Installed'>('Curated Picks');
  const [shaderTargetName, setShaderTargetName] = useState<string>(() => loadStoredConfig().selected);
  const [shaderFilter, setShaderFilter] = useState<'all' | 'low' | 'midhigh' | 'asian'>('all');
  const [shaderCuratedQuery, setShaderCuratedQuery] = useState('');
  const [curatedEnrichment, setCuratedEnrichment] = useState<Record<string, { icon_url: string; downloads: number; loaders: string[] }>>({});
  const [shaderStatus, setShaderStatus] = useState('');
  const [shaderFallbackState, setShaderFallbackState] = useState<{ query: string; loading: boolean; hits: ContentHit[] }>({
    query: '',
    loading: false,
    hits: [],
  });
  const [shaderMrQuery, setShaderMrQuery] = useState('');
  const [shaderMrMcMode, setShaderMrMcMode] = useState<'instance' | 'All'>('instance');
  const [shaderMrLoader, setShaderMrLoader] = useState<'' | 'iris' | 'oculus' | 'optifine'>('');
  const [shaderMrSort, setShaderMrSort] = useState('Popular');
  const [shaderMrHits, setShaderMrHits] = useState<ContentHit[]>([]);
  const [shaderMrTotal, setShaderMrTotal] = useState(0);
  const [shaderMrOffset, setShaderMrOffset] = useState(0);
  const [shaderMrStatus, setShaderMrStatus] = useState('');
  const [shaderMrLoadedKey, setShaderMrLoadedKey] = useState<string | null>(null);

  // Skins tab
  const [skinsSubtab, setSkinsSubtab] = useState<'My skins' | 'Browse'>('My skins');
  const [skinUserInput, setSkinUserInput] = useState('');
  const [skinBrowseUser, setSkinBrowseUser] = useState('');
  const [skinBrowseResult, setSkinBrowseResult] = useState<string | null>(null);
  const [skinSearchHits, setSkinSearchHits] = useState<SkinSearchItem[]>([]);
  const [skinSearchBusy, setSkinSearchBusy] = useState(false);
  const [skinInstallingId, setSkinInstallingId] = useState<string | null>(null);
  const [skinBrowseStatus, setSkinBrowseStatus] = useState('Click a skin to preview it on the right.');
  const [skinStatus, setSkinStatus] = useState('');
  const [skinPreviewCustom, setSkinPreviewCustom] = useState<{ dataUrl: string; label: string } | null>(null);

  // Music & YouTube Queue state
  const audioRef = useRef<HTMLAudioElement>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytApiPromiseRef = useRef<Promise<any> | null>(null);
  const ytPlayTokenRef = useRef(0);
  const radioLoadingRef = useRef(false);
  const radioSeedRef = useRef<string>('');
  const consecutiveErrRef = useRef(0);
  const queueRef = useRef<OnlineTrack[]>(cfg.music.queue || []);
  const autoRadioEnabledRef = useRef<boolean>(cfg.music.auto_radio !== false);
  const playedIdsRef = useRef<string[]>([]);
  const playedTitlesRef = useRef<string[]>([]);
  const [musicSubtab, setMusicSubtab] = useState<'My library' | 'YouTube' | 'Queue'>('My library');
  const [musicSearch, setMusicSearch] = useState('');
  const [selectedLibIdx, setSelectedLibIdx] = useState(-1);
  const [playingTrackIdx, setPlayingTrackIdx] = useState(-1);
  const [musicMode, setMusicMode] = useState<'library' | 'youtube'>('library');
  const [musicEngine, setMusicEngine] = useState<'audio' | 'embed'>('audio');
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicPaused, setMusicPaused] = useState(false);
  const [trackPos, setTrackPos] = useState(0);
  const [trackDur, setTrackDur] = useState(0);
  const [ytQuery, setYtQuery] = useState('');
  const [ytResults, setYtResults] = useState<OnlineTrack[]>([]);
  const [ytStatus, setYtStatus] = useState('Search any song, artist, or pick a genre chip for automatic YouTube Radio.');
  const [ytLoadedOnce, setYtLoadedOnce] = useState(false);
  const [queueIdx, setQueueIdx] = useState(-1);
  const [playingYtTrack, setPlayingYtTrack] = useState<OnlineTrack | null>(null);
  const [musicErr, setMusicErr] = useState('');

  // Worlds & Screenshots tab
  const [worldsSubtab, setWorldsSubtab] = useState<'Worlds' | 'Screenshots'>('Worlds');
  const [worldsMsg, setWorldsMsg] = useState('');
  const [shotsScope, setShotsScope] = useState<'all' | 'instance'>('all');
  const [shotsMsg, setShotsMsg] = useState('');

  // Settings tab
  const [pendingTheme, setPendingTheme] = useState(cfg.theme);
  const [themeMsg, setThemeMsg] = useState(`Current theme: ${cfg.theme}`);
  const [settingsMsg, setSettingsMsg] = useState('');
  const [javaStatus, setJavaStatus] = useState('');
  const [javaBusy, setJavaBusy] = useState(false);
  const [bgFileName, setBgFileName] = useState('');
  const [brandMsg, setBrandMsg] = useState(
    'Custom backgrounds are shown behind secondary launcher tabs.'
  );
  const bgObjUrlRef = useRef<string | null>(null);

  const theme = THEMES[cfg.theme] || THEMES['Neon Mint'];
  const currentInst: LauncherInstance = useMemo(
    () => cfg.instances.find((i) => i.name === cfg.selected) || cfg.instances[0],
    [cfg.instances, cfg.selected]
  );

  const effectiveBg = useMemo(() => {
    const instBg = (currentInst.bgDataUrl || '').trim();
    if (instBg && instBg !== DEFAULT_INSTANCE_BG && !instBgFailed) {
      return { url: instBg, isVideo: false, isCustomInstance: true };
    }
    if (cfg.bgDataUrl) {
      return { url: cfg.bgDataUrl, isVideo: Boolean(cfg.bgIsVideo), isCustomInstance: false };
    }
    return { url: '', isVideo: false, isCustomInstance: false };
  }, [currentInst.bgDataUrl, instBgFailed, cfg.bgDataUrl, cfg.bgIsVideo]);

  const filteredVersions = useMemo(() => {
    const list = allVersions
      .filter((v) => v.type === 'release' || (showSnapshots && v.type === 'snapshot'))
      .map((v) => v.id);
    return list.length ? list : FALLBACK_VERSIONS;
  }, [allVersions, showSnapshots]);

  const appendLog = useCallback((msg: string) => {
    const stamp = new Date().toTimeString().slice(0, 8);
    setLogs((prev) => `${prev}[${stamp}] ${msg}\n`);
  }, []);

  const updateCfg = useCallback((updater: Partial<LauncherConfig> | ((prev: LauncherConfig) => LauncherConfig)) => {
    setCfg((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota issues for large media in localStorage
      }
      return next;
    });
  }, []);

  const askConfirm = useCallback(
    (msg: string, opts?: { title?: string; confirmLabel?: string; danger?: boolean }) => {
      return new Promise<boolean>((resolve) => {
        setConfirmPrompt({
          msg,
          title: opts?.title,
          confirmLabel: opts?.confirmLabel,
          danger: opts?.danger,
          resolve,
        });
      });
    },
    []
  );

  // Apply CSS custom properties whenever theme changes
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--accent', theme.accent);
    root.setProperty('--accent-hover', lerpColor(theme.accent, '#000000', 0.22));
    root.setProperty('--accent2', theme.accent2);
    root.setProperty('--bg', theme.bg);
    root.setProperty('--panel', theme.panel);
    root.setProperty('--panel2', theme.panel2);
    root.setProperty('--panel3', theme.panel3);
    root.setProperty('--dim', theme.dim);
    root.setProperty('--g1', theme.g1);
    root.setProperty('--g2', theme.g2);
  }, [theme]);

  // Fetch Mojang news, versions, system specs, and Tauri events on mount
  useEffect(() => {
    const hadStoredCfg = (() => {
      try {
        return Boolean(localStorage.getItem(STORAGE_KEY));
      } catch {
        return false;
      }
    })();

    fetch('/api/mc/versions')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && Array.isArray(d.versions) && d.versions.length) {
          setAllVersions(d.versions);
        }
      })
      .catch(() => {});

    fetchMinecraftNewsBridge()
      .then((d) => {
        if (Array.isArray(d.items) && d.items.length > 0) {
          setNewsItems(d.items);
          setNewsSource(d.source);
          if (d.source === 'LIVE') {
            try {
              localStorage.setItem('kyro_mc_news_cache_v1', JSON.stringify({ cachedAt: Date.now(), items: d.items }));
            } catch {
              // ignore storage quota errors
            }
          }
        }
      })
      .catch(() => {
        // Silently keep cached or offline fallback items
      });

    getSystemInfoBridge()
      .then((sys) => {
        updateCfg((prev) => {
          const existingJavas = prev.discovered_javas || [];
          const mergedJavas = sys.javas.length
            ? [
                ...sys.javas,
                ...existingJavas.filter(
                  (ej) => !sys.javas.some((lj) => lj.path === ej.path || (ej.downloadUrl && lj.major === ej.major && lj.version === ej.version))
                ),
              ]
            : existingJavas;
          const nextInstances =
            !hadStoredCfg && sys.lowRamMode
              ? prev.instances.map((inst) =>
                  inst.name === 'Default' ? { ...inst, ram: sys.recommendedRamGb } : inst
                )
              : prev.instances;
          return {
            ...prev,
            dl_threads: !hadStoredCfg && sys.lowRamMode ? 12 : prev.dl_threads,
            discovered_javas: mergedJavas,
            instances: nextInstances,
            system_info: {
              totalRamMb: sys.totalRamMb,
              availableRamMb: sys.availableRamMb,
              totalRamGb: sys.totalRamGb,
              availableRamGb: sys.availableRamGb,
              recommendedRamGb: sys.recommendedRamGb,
              lowRamMode: sys.lowRamMode,
              os: sys.os,
              arch: sys.arch,
            },
          };
        });
        if (!hadStoredCfg && sys.lowRamMode) {
          setNewInstRam(sys.recommendedRamGb);
          appendLog(
            `Detected ${sys.totalRamGb} GB system RAM — auto-recommended ${sys.recommendedRamGb} GB JVM allocation for smooth performance.`
          );
        }
      })
      .catch(() => {});

    let unlistenMc: (() => void) | null = null;
    subscribeMinecraftEvents({
      onLog: (line, stream) => {
        const prefix = stream === 'stderr' ? '[STDERR] ' : '';
        appendLog(`${prefix}${line}`);
      },
      onExit: (code, killed) => {
        setGameRunning(false);
        setBusy(false);
        setProgress(0);
        setFooterStatus('Idle');
        appendLog(
          killed
            ? 'Minecraft process terminated by user.'
            : `Minecraft exited (code ${code ?? 0}).`
        );
        updateCfg((prev) => ({ ...prev, playtime: prev.playtime + 60 }));
      },
    })
      .then((fn) => {
        unlistenMc = fn;
      })
      .catch(() => {});

    // Rehydrate saved custom background blob from IndexedDB
    let cancelled = false;
    (async () => {
      const storedBg = await loadBrandingBlob('bg');
      if (cancelled) return;
      if (storedBg) {
        const objUrl = URL.createObjectURL(storedBg.blob);
        if (bgObjUrlRef.current) URL.revokeObjectURL(bgObjUrlRef.current);
        bgObjUrlRef.current = objUrl;
        setBgFileName(storedBg.name || 'Custom background');
        setCfg((p) => ({ ...p, bgDataUrl: objUrl, bgIsVideo: storedBg.isVideo }));
      }
    })();

    return () => {
      cancelled = true;
      unlistenMc?.();
      if (bgObjUrlRef.current) URL.revokeObjectURL(bgObjUrlRef.current);
    };
  }, [appendLog, updateCfg]);

  useEffect(() => {
    let cancelled = false;
    void checkForLauncherUpdate()
      .then((update) => {
        if (!cancelled && update) setLauncherUpdate(update);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const installLauncherUpdate = async () => {
    if (!launcherUpdate) return;
    setUpdateError('');
    setUpdateProgress({ downloaded: 0, total: null });
    try {
      await launcherUpdate.install((downloaded, total) => {
        setUpdateProgress({ downloaded, total });
      });
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : String(error));
      setUpdateProgress(null);
    }
  };

  // Refresh Servers when entering Servers page
  const pingAllServers = useCallback(() => {
    cfg.servers.forEach((srv) => {
      setSrvStatusMap((prev) => ({
        ...prev,
        [srv.address]: { online: null, text: `${srv.address}   •   checking...` },
      }));
      fetch(`/api/server/ping?address=${encodeURIComponent(srv.address)}`)
        .then((r) => r.json())
        .then((d) => {
          setSrvStatusMap((prev) => ({ ...prev, [srv.address]: d }));
        })
        .catch(() => {
          setSrvStatusMap((prev) => ({
            ...prev,
            [srv.address]: { online: null, text: `${srv.address}   •   status unavailable` },
          }));
        });
    });
  }, [cfg.servers]);

  useEffect(() => {
    if (page === 'Servers') pingAllServers();
  }, [page, pingAllServers]);

  useEffect(() => {
    setLoaderSwitchTarget(currentInst.loader);
    if (contentType !== 'modpack') {
      setBrowseLoader(
        currentInst.loader === 'Fabric' ||
          currentInst.loader === 'Forge' ||
          currentInst.loader === 'NeoForge' ||
          currentInst.loader === 'Quilt'
          ? currentInst.loader
          : 'All'
      );
    }
    setMrOffset(0);
    setMrLoadedKey(null);
  }, [currentInst.name, currentInst.loader, contentType]);

  const mrSearchSeqRef = useRef(0);

  // Unified Content Search (Modrinth + CurseForge via Rust Tauri invoke)
  const searchContent = useCallback(
    async (append = false) => {
      const seq = ++mrSearchSeqRef.current;
      const isModpack = contentType === 'modpack';
      const effMc =
        isModpack && !browseMcExplicit
          ? 'All'
          : browseMcMode === 'All'
            ? 'All'
            : currentInst.mc_version;
      const mcLabel = effMc === 'All' ? 'All Versions' : effMc;
      const effLoader = isModpack && !browseLoaderExplicit ? 'All' : browseLoader;
      const apiLoader = effLoader === 'All' ? '' : effLoader;
      const loaderText = effLoader === 'All' ? 'All Loaders' : effLoader;
      const normalizedQuery = mrQuery.trim().replace(/\s+/g, ' ');
      const offset = append ? mrOffset : 0;
      const searchKey = `${contentProvider}:${contentType}:${effMc}:${effLoader}:${mrSort}:${browseMcExplicit ? '1' : '0'}:${browseLoaderExplicit ? '1' : '0'}`;
      const label =
        contentType === 'modpack'
          ? 'modpacks'
          : contentType === 'resourcepack'
            ? 'resource packs'
            : contentType === 'shader'
              ? 'shaders'
              : 'mods';
      setMrStatus(
        normalizedQuery
          ? `Searching ${contentProvider === 'curseforge' ? 'CurseForge' : 'Modrinth'} (${loaderText} • ${mcLabel}) for '${normalizedQuery}'...`
          : `Loading popular ${effLoader === 'All' ? '' : `${effLoader} `}${label} for ${mcLabel}...`
      );
      try {
        const data =
          contentProvider === 'curseforge'
            ? await searchCurseForgeBridge({
                contentType,
                query: normalizedQuery,
                mcVersion: effMc,
                loader: apiLoader,
                explicitVersion: browseMcExplicit,
                explicitLoader: browseLoaderExplicit,
                sort: mrSort,
                offset,
              })
            : await searchModrinthBridge({
                contentType,
                query: normalizedQuery,
                mcVersion: effMc,
                loader: apiLoader,
                sort: mrSort,
                offset,
              });
        if (seq !== mrSearchSeqRef.current) return;
        const hits: ContentHit[] = (data.hits || []) as ContentHit[];
        const total = data.total_hits || hits.length;
        if (data.error && hits.length === 0) {
          setMrHits([]);
          setMrTotal(0);
          setMrOffset(0);
          setMrLoadedKey(searchKey);
          setMrStatus(data.error);
          appendLog(`[${contentProvider}] ${data.error}`);
          return;
        }
        setMrHits((prev) => (append ? [...prev, ...hits] : hits));
        setMrTotal(total);
        setMrOffset(offset + hits.length);
        setMrLoadedKey(searchKey);
        setMrStatus(
          hits.length || append
            ? `Showing ${offset + hits.length} of ${total.toLocaleString()} ${label} (${contentProvider === 'curseforge' ? 'CurseForge' : 'Modrinth'} • ${mcLabel} • ${loaderText}).`
            : data.error || `No ${effLoader === 'All' ? '' : `${effLoader} `}${label} found for ${mcLabel}. Try another search term or filter.`
        );
      } catch (err: any) {
        if (seq !== mrSearchSeqRef.current) return;
        const msg = err?.message || String(err) || 'network error';
        setMrStatus(`Could not load ${label}: ${msg}`);
        appendLog(`[${contentProvider}] ${msg}`);
      }
    },
    [
      currentInst.mc_version,
      browseMcMode,
      browseMcExplicit,
      browseLoader,
      browseLoaderExplicit,
      mrOffset,
      mrQuery,
      mrSort,
      contentProvider,
      contentType,
      appendLog,
    ]
  );

  // Shaders tab helpers & live Modrinth shader browser
  const shaderTargetInst: LauncherInstance = useMemo(
    () => cfg.instances.find((i) => i.name === shaderTargetName) || currentInst,
    [cfg.instances, shaderTargetName, currentInst]
  );

  useEffect(() => {
    if (!cfg.instances.some((i) => i.name === shaderTargetName)) {
      setShaderTargetName(currentInst.name);
    }
  }, [cfg.instances, shaderTargetName, currentInst.name]);

  useEffect(() => {
    if (page !== 'Shaders' || Object.keys(curatedEnrichment).length > 0) return;
    const ids = CURATED_SHADERS.filter((s) => s.installMode === 'modrinth').map((s) => s.projectId);
    if (!ids.length) return;
    enrichCuratedShadersBridge(ids).then((projects) => {
      if (Object.keys(projects).length > 0) setCuratedEnrichment(projects);
    });
  }, [page, curatedEnrichment]);

  const filteredCuratedShaders = useMemo(() => {
    const q = shaderCuratedQuery.trim().toLowerCase();
    return CURATED_SHADERS.filter((item) => {
      if (shaderFilter === 'low' && item.tier !== 'low') return false;
      if (shaderFilter === 'midhigh' && item.tier !== 'mid' && item.tier !== 'high') return false;
      if (shaderFilter === 'asian' && item.region !== 'Chinese' && item.region !== 'Japanese / Anime') return false;
      if (q) {
        const hay = `${item.title} ${item.author} ${item.style} ${item.region} ${item.description} ${item.shortNote}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [shaderFilter, shaderCuratedQuery]);

  const shaderFallbackSeqRef = useRef(0);
  useEffect(() => {
    if (page !== 'Shaders' || shaderSubtab !== 'Curated Picks') return;
    const q = shaderCuratedQuery.trim();
    if (filteredCuratedShaders.length > 0 || q.length < 2) {
      if (shaderFallbackState.query || shaderFallbackState.loading || shaderFallbackState.hits.length) {
        setShaderFallbackState({ query: '', loading: false, hits: [] });
      }
      return;
    }
    const seq = ++shaderFallbackSeqRef.current;
    setShaderFallbackState({ query: q, loading: true, hits: [] });
    const timer = setTimeout(async () => {
      try {
        const data = await searchModrinthBridge({
          contentType: 'shader',
          query: q,
          mcVersion: 'All',
          sort: 'Popular',
          offset: 0,
        });
        if (seq !== shaderFallbackSeqRef.current) return;
        setShaderFallbackState({
          query: q,
          loading: false,
          hits: Array.isArray(data?.hits) ? (data.hits as ContentHit[]) : [],
        });
      } catch {
        if (seq !== shaderFallbackSeqRef.current) return;
        setShaderFallbackState({ query: q, loading: false, hits: [] });
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [page, shaderSubtab, shaderCuratedQuery, filteredCuratedShaders.length]);

  const resetCuratedShaderFilters = useCallback(() => {
    setShaderFilter('all');
    setShaderCuratedQuery('');
    setShaderFallbackState({ query: '', loading: false, hits: [] });
  }, []);

  const shaderMrSeqRef = useRef(0);
  const searchModrinthShaders = useCallback(
    async (append = false) => {
      const seq = ++shaderMrSeqRef.current;
      const mcVal = shaderMrMcMode === 'All' ? 'All' : shaderTargetInst.mc_version;
      const offset = append ? shaderMrOffset : 0;
      const key = `${mcVal}:${shaderMrLoader}:${shaderMrSort}`;
      setShaderMrStatus(
        shaderMrQuery.trim()
          ? `Searching Modrinth shaders for '${shaderMrQuery.trim()}'...`
          : `Loading popular Modrinth shaders${mcVal === 'All' ? '' : ` for MC ${mcVal}`}...`
      );
      try {
        const data = await searchModrinthBridge({
          contentType: 'shader',
          query: shaderMrQuery.trim(),
          mcVersion: mcVal,
          shaderLoader: shaderMrLoader,
          sort: shaderMrSort,
          offset,
        });
        if (seq !== shaderMrSeqRef.current) return;
        const hits: ContentHit[] = (data.hits || []) as ContentHit[];
        const total = data.total_hits || hits.length;
        setShaderMrHits((prev) => (append ? [...prev, ...hits] : hits));
        setShaderMrTotal(total);
        setShaderMrOffset(offset + hits.length);
        setShaderMrLoadedKey(key);
        setShaderMrStatus(
          `Showing ${offset + hits.length} of ${total.toLocaleString()} shaders on Modrinth${mcVal === 'All' ? '' : ` (MC ${mcVal})`}.`
        );
      } catch (err: any) {
        if (seq !== shaderMrSeqRef.current) return;
        setShaderMrStatus(`Modrinth shader search error: ${err?.message || 'network error'}`);
      }
    },
    [shaderMrMcMode, shaderTargetInst.mc_version, shaderMrOffset, shaderMrLoader, shaderMrSort, shaderMrQuery]
  );

  useEffect(() => {
    if (page === 'Shaders' && shaderSubtab === 'Browse Modrinth') {
      const mcVal = shaderMrMcMode === 'All' ? 'All' : shaderTargetInst.mc_version;
      const key = `${mcVal}:${shaderMrLoader}:${shaderMrSort}`;
      if (shaderMrLoadedKey !== key) {
        searchModrinthShaders(false);
      }
    }
  }, [page, shaderSubtab, shaderMrMcMode, shaderTargetInst.mc_version, shaderMrLoader, shaderMrSort, shaderMrLoadedKey, searchModrinthShaders]);

  const installShaderToTarget = useCallback(
    async (item: { title: string; projectId: string; slug?: string; icon_url?: string; description?: string; installMode?: 'modrinth' | 'external'; pageUrl?: string }) => {
      if (item.installMode === 'external' && item.pageUrl) {
        setShaderStatus(`Official download hosted externally: ${item.pageUrl}`);
        appendLog(`External shader reference: ${item.title} -> ${item.pageUrl}`);
        return;
      }
      const filename = `${item.slug || item.projectId}-${shaderTargetInst.mc_version}.zip`;
      const packEntry: ContentPackEntry = {
        filename,
        name: item.title,
        enabled: true,
        sizeKb: 340,
        iconDataUrl: item.icon_url || '',
        description: (item.description || '').slice(0, 120),
      };
      updateCfg((prev) => ({
        ...prev,
        instances: prev.instances.map((i) => {
          if (i.name !== shaderTargetInst.name) return i;
          const cur = i.shaderpacks || [];
          if (cur.some((x) => x.filename === filename || x.name.toLowerCase() === item.title.toLowerCase())) return i;
          return { ...i, shaderpacks: [...cur, packEntry] };
        }),
      }));
      setShaderStatus(`Installed ${item.title} (${filename}) into '${shaderTargetInst.name}'/shaderpacks.`);
      setShaderMrStatus(`Installed ${item.title} (${filename}) into '${shaderTargetInst.name}'/shaderpacks.`);
      appendLog(`Installed shader ${item.title} -> ${shaderTargetInst.name}/shaderpacks/${filename}`);
    },
    [shaderTargetInst.name, shaderTargetInst.mc_version, updateCfg, appendLog]
  );

  useEffect(() => {
    const effMc = browseMcMode === 'All' ? 'All' : currentInst.mc_version;
    const searchKey = `${contentProvider}:${contentType}:${effMc}:${browseLoader}:${mrSort}`;
    if (page === 'Mods' && modsSubtab === 'Browse Content' && mrLoadedKey !== searchKey) {
      searchContent(false);
    }
  }, [page, modsSubtab, mrLoadedKey, currentInst.mc_version, browseMcMode, browseLoader, contentProvider, contentType, mrSort, searchContent]);

  // Music Cover Canvas & Active Track Sync
  const queue = useMemo(() => cfg.music.queue || [], [cfg.music.queue]);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => {
    autoRadioEnabledRef.current = cfg.music.auto_radio !== false;
  }, [cfg.music.auto_radio]);

  const activeTrackInfo = useMemo(() => {
    if (musicMode === 'youtube' && playingYtTrack) {
      return {
        key: playingYtTrack.id,
        title: playingYtTrack.title,
        artist: playingYtTrack.artist || 'YouTube',
        length: playingYtTrack.length,
        thumbnail: playingYtTrack.thumbnail,
      };
    }
    if (playingTrackIdx >= 0 && cfg.music.tracks[playingTrackIdx]) {
      const t = cfg.music.tracks[playingTrackIdx];
      return {
        key: t.id,
        title: t.title,
        artist: t.artist,
        length: t.length,
        thumbnail: t.thumbnail || '',
      };
    }
    return null;
  }, [musicMode, playingYtTrack, playingTrackIdx, cfg.music.tracks]);

  // Hidden YouTube IFrame Player API helpers
  const loadYouTubeIframeApi = useCallback(() => {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (ytApiPromiseRef.current) return ytApiPromiseRef.current;
    ytApiPromiseRef.current = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (prev) prev();
        resolve(window.YT);
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    });
    return ytApiPromiseRef.current;
  }, []);

  const stopEmbedPlayer = useCallback(() => {
    if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        // ignore
      }
    }
  }, []);

  const stepMusicRef = useRef<(dir: 1 | -1, auto?: boolean) => void>(() => {});

  const playWithYtEmbed = useCallback(
    async (videoId: string, volume: number) => {
      const YT = await loadYouTubeIframeApi();
      const volPct = Math.round(Math.max(0, Math.min(1, volume)) * 100);

      if (ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
        ytPlayerRef.current.setVolume(volPct);
        ytPlayerRef.current.loadVideoById(videoId);
        return;
      }

      await new Promise<void>((resolve) => {
        const host = document.getElementById('yt-embed-host');
        if (host) host.innerHTML = '<div id="yt-player-frame"></div>';
        ytPlayerRef.current = new YT.Player('yt-player-frame', {
          height: '1',
          width: '1',
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            rel: 0,
            playsinline: 1,
          },
          events: {
            onReady: (ev: any) => {
              ev.target.setVolume(volPct);
              ev.target.playVideo();
              resolve();
            },
            onStateChange: (ev: any) => {
              if (ev.data === YT.PlayerState.PLAYING) {
                consecutiveErrRef.current = 0;
              } else if (ev.data === YT.PlayerState.ENDED) {
                stepMusicRef.current(1, true);
              }
            },
            onError: () => {
              if (autoRadioEnabledRef.current && consecutiveErrRef.current < 4) {
                consecutiveErrRef.current += 1;
                stepMusicRef.current(1, true);
              } else {
                setMusicErr('YouTube track unavailable for embedded playback; try another track.');
              }
            },
          },
        });
      });
    },
    [loadYouTubeIframeApi]
  );

  // Sync seek & duration when playing via YouTube IFrame Embed engine
  useEffect(() => {
    if (musicEngine !== 'embed' || !musicPlaying) return;
    const id = setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p) return;
      try {
        const cur = Number(p.getCurrentTime?.() || 0);
        const dur = Number(p.getDuration?.() || playingYtTrack?.length || 0);
        setTrackPos(cur);
        if (dur > 0) setTrackDur(dur);
      } catch {
        // ignore
      }
    }, 300);
    return () => clearInterval(id);
  }, [musicEngine, musicPlaying, playingYtTrack]);

  // Local Library Playback
  const playLibraryIndex = useCallback(
    async (idx: number) => {
      const tracks = cfg.music.tracks;
      if (!tracks.length || !audioRef.current) return;
      const i = ((idx % tracks.length) + tracks.length) % tracks.length;
      const t = tracks[i];
      stopEmbedPlayer();
      setMusicEngine('audio');
      audioRef.current.src = t.url;
      audioRef.current.volume = cfg.music.volume;
      try {
        await audioRef.current.play();
        setMusicMode('library');
        setPlayingTrackIdx(i);
        setMusicPlaying(true);
        setMusicPaused(false);
        setMusicErr('');
        updateCfg((p) => ({ ...p, music: { ...p.music, last: t.id } }));
      } catch (err: any) {
        setMusicErr(`Cannot play track: ${err?.message || 'unsupported format'}`);
      }
    },
    [cfg.music.tracks, cfg.music.volume, stopEmbedPlayer, updateCfg]
  );

  // YouTube Search & Automatic Radio Queue Playback (Piped/Invidious + Built-in Catalog)
  const ytSearchTracks = useCallback(
    async (overrideQuery?: string) => {
      const q = (overrideQuery !== undefined ? overrideQuery : ytQuery).trim().replace(/\s+/g, ' ');
      setYtStatus(q ? `Searching YouTube tracks for '${q}'...` : 'Loading popular YouTube radio tracks...');
      try {
        const { tracks: list, fallbackUsed } = await searchYoutubeMusicBridge(q);
        setYtResults(list);
        setYtLoadedOnce(true);
        if (q) radioSeedRef.current = q;
        setYtStatus(
          list.length
            ? `${list.length} playable track${list.length === 1 ? '' : 's'}${q ? ` for '${q}'` : ''}${fallbackUsed ? ' (curated radio)' : ''}. Click Play to start Auto-Radio.`
            : 'No matching tracks found.'
        );
      } catch (err: any) {
        setYtStatus(`Could not search tracks: ${err?.message || 'network error'}`);
      }
    },
    [ytQuery]
  );

  useEffect(() => {
    if (page === 'Music' && musicSubtab === 'YouTube' && !ytLoadedOnce) {
      ytSearchTracks();
    }
  }, [page, musicSubtab, ytLoadedOnce, ytSearchTracks]);

  // Background queue replenishment whenever remaining upcoming tracks run low (<= 2 left)
  const replenishRadioQueue = useCallback(
    async (seedTrack: OnlineTrack, currentQueue: OnlineTrack[]) => {
      if (radioLoadingRef.current || !autoRadioEnabledRef.current) return;
      radioLoadingRef.current = true;
      try {
        const excludeIds = Array.from(
          new Set([...playedIdsRef.current, ...currentQueue.map((q) => q.id)])
        );
        const excludeTitles = Array.from(
          new Set([...playedTitlesRef.current, ...currentQueue.map((q) => q.title)])
        );
        const more = await relatedYoutubeMusicBridge({
          currentTrack: seedTrack,
          seedQuery: radioSeedRef.current || seedTrack.genre,
          excludeIds,
          excludeTitles,
          count: 6,
        });
        if (!more.length) return;
        updateCfg((p) => {
          const prevQ = p.music.queue || [];
          const existing = new Set(prevQ.map((q) => q.id));
          const uniqueMore = more.filter((m) => m?.id && !existing.has(m.id));
          if (!uniqueMore.length) return p;
          const nextQ = [...prevQ, ...uniqueMore].slice(0, 200);
          queueRef.current = nextQ;
          return {
            ...p,
            music: { ...p.music, queue: nextQ },
          };
        });
      } catch {
        // ignore background replenishment error
      } finally {
        radioLoadingRef.current = false;
      }
    },
    [updateCfg]
  );

  const playQueueIndex = useCallback(
    async (idx: number, overrideQueue?: OnlineTrack[]) => {
      const list = overrideQueue || queueRef.current;
      if (idx < 0 || idx >= list.length || !audioRef.current) return;
      const item = list[idx];
      const token = ++ytPlayTokenRef.current;
      if (item.id && !playedIdsRef.current.includes(item.id)) {
        playedIdsRef.current = [...playedIdsRef.current.slice(-99), item.id];
      }
      if (item.title && !playedTitlesRef.current.includes(item.title)) {
        playedTitlesRef.current = [...playedTitlesRef.current.slice(-99), item.title];
      }
      setQueueIdx(idx);
      setYtStatus(`Loading '${item.title}'...`);
      setMusicErr('');

      // Proactively top up queue when running low (<= 2 upcoming tracks left)
      const remainingUpcoming = list.length - 1 - idx;
      if (autoRadioEnabledRef.current && remainingUpcoming <= 2) {
        void replenishRadioQueue(item, list);
      }

      try {
        const res = await resolveYoutubeAudioBridge(item.id);
        if (token !== ytPlayTokenRef.current) return;
        if (!res.ok) throw new Error('Stream unavailable');

        setMusicMode('youtube');
        setPlayingYtTrack({
          ...item,
          length: res.length || item.length,
        });
        setTrackPos(0);
        setTrackDur(res.length || item.length || 0);

        if (res.mode === 'embed' || !res.streamUrl) {
          audioRef.current.pause();
          setMusicEngine('embed');
          await playWithYtEmbed(res.videoId || item.id, cfg.music.volume);
        } else {
          stopEmbedPlayer();
          setMusicEngine('audio');
          audioRef.current.src = res.streamUrl;
          audioRef.current.volume = cfg.music.volume;
          await audioRef.current.play();
        }

        consecutiveErrRef.current = 0;
        setMusicPlaying(true);
        setMusicPaused(false);
        setYtStatus(
          autoRadioEnabledRef.current
            ? `Radio Playing: ${item.title} (${list.length} queued)`
            : `Playing: ${item.title}`
        );
      } catch (err: any) {
        if (autoRadioEnabledRef.current && consecutiveErrRef.current < 4 && idx + 1 < list.length) {
          consecutiveErrRef.current += 1;
          void playQueueIndex(idx + 1, list);
          return;
        }
        setMusicErr(`Playback failed: ${err?.message || 'stream error'}`);
        setYtStatus(`Could not play '${item.title}'.`);
      }
    },
    [cfg.music.volume, playWithYtEmbed, replenishRadioQueue, stopEmbedPlayer]
  );

  const playNextAutoRadio = useCallback(async () => {
    if (radioLoadingRef.current) return false;
    const activeQ = queueRef.current;
    const cur = (queueIdx >= 0 && activeQ[queueIdx]) || playingYtTrack;
    if (!cur) return false;

    radioLoadingRef.current = true;
    const token = ytPlayTokenRef.current;
    setYtStatus(`Auto-Radio: queuing similar tracks like '${cur.title}'...`);
    try {
      const excludeIds = Array.from(new Set([...playedIdsRef.current, ...activeQ.map((q) => q.id)]));
      const excludeTitles = Array.from(new Set([...playedTitlesRef.current, ...activeQ.map((q) => q.title)]));
      const batch = await relatedYoutubeMusicBridge({
        currentTrack: cur,
        seedQuery: radioSeedRef.current || cur.genre,
        excludeIds,
        excludeTitles,
        count: 6,
      });
      if (token !== ytPlayTokenRef.current) return false;
      if (batch.length > 0) {
        const nextIdx = activeQ.length;
        const nextQueue = [...activeQ, ...batch].slice(0, 200);
        queueRef.current = nextQueue;
        updateCfg((p) => ({
          ...p,
          music: { ...p.music, queue: nextQueue },
        }));
        await playQueueIndex(Math.min(nextIdx, nextQueue.length - 1), nextQueue);
        return true;
      }
      setYtStatus('Auto-Radio could not find additional tracks.');
      return false;
    } catch {
      return false;
    } finally {
      radioLoadingRef.current = false;
    }
  }, [queueIdx, playingYtTrack, playQueueIndex, updateCfg]);

  const addToQueue = useCallback(
    async (item: OnlineTrack, mode: 'end' | 'next' = 'end') => {
      if (item.type === 'playlist' && item.listId) {
        setYtStatus(`Loading tracks from playlist '${item.title}'...`);
        try {
          const res = await fetch(`/api/music/yt/playlist?listId=${encodeURIComponent(item.listId)}`).then((r) => r.json());
          if (!res.ok) throw new Error(res.error || 'Could not load playlist');
          const entries: OnlineTrack[] = (res.tracks || []).map((t: OnlineTrack) => ({ ...t }));
          if (!entries.length) {
            setYtStatus(`Playlist '${item.title}' had no playable tracks.`);
            return;
          }
          let nextQueue: OnlineTrack[] = [];
          if (mode === 'next') {
            const insertAt = queueIdx >= 0 ? queueIdx + 1 : 0;
            nextQueue = [...queue];
            nextQueue.splice(insertAt, 0, ...entries);
            setYtStatus(`Queued ${entries.length} tracks next from '${item.title}'.`);
          } else {
            nextQueue = [...queue, ...entries];
            setYtStatus(`Added ${entries.length} tracks from playlist '${item.title}' to queue.`);
          }
          const capped = nextQueue.slice(0, 200);
          queueRef.current = capped;
          updateCfg((p) => ({
            ...p,
            music: { ...p.music, queue: capped },
          }));
        } catch (err: any) {
          setYtStatus(`Could not load playlist: ${err?.message || 'error'}`);
        }
        return;
      }

      const entry = { ...item };
      let nextQueue: OnlineTrack[] = [];
      if (mode === 'next') {
        const insertAt = queueIdx >= 0 ? queueIdx + 1 : 0;
        nextQueue = [...queue];
        nextQueue.splice(insertAt, 0, entry);
        setYtStatus(`Queued next: ${entry.title}`);
      } else {
        nextQueue = [...queue, entry];
        setYtStatus(`Added to queue (#${nextQueue.length}): ${entry.title}`);
      }
      const capped = nextQueue.slice(0, 200);
      queueRef.current = capped;
      updateCfg((p) => ({
        ...p,
        music: { ...p.music, queue: capped },
      }));
    },
    [queue, queueIdx, updateCfg]
  );

  const playYoutubeNow = useCallback(
    async (item: OnlineTrack) => {
      if (item.type === 'playlist' && item.listId) {
        setYtStatus(`Loading playlist '${item.title}'...`);
        try {
          const res = await fetch(`/api/music/yt/playlist?listId=${encodeURIComponent(item.listId)}`).then((r) => r.json());
          if (!res.ok) throw new Error(res.error || 'Could not load playlist');
          const entries: OnlineTrack[] = (res.tracks || []).map((t: OnlineTrack) => ({ ...t }));
          if (!entries.length) {
            setYtStatus(`Playlist '${item.title}' had no playable tracks.`);
            return;
          }
          const insertAt = queueIdx >= 0 ? queueIdx + 1 : queue.length;
          const nextQueue = [...queue];
          nextQueue.splice(insertAt, 0, ...entries);
          const capped = nextQueue.slice(0, 200);
          queueRef.current = capped;
          updateCfg((p) => ({
            ...p,
            music: { ...p.music, queue: capped },
          }));
          if (insertAt < capped.length) {
            await playQueueIndex(insertAt, capped);
          }
          setYtStatus(`Playing playlist (${entries.length} tracks): ${item.title}`);
        } catch (err: any) {
          setYtStatus(`Could not play playlist: ${err?.message || 'error'}`);
        }
        return;
      }

      const seed = ytQuery.trim() || item.genre || radioSeedRef.current || item.artist || item.title;
      radioSeedRef.current = seed;
      const taggedItem: OnlineTrack = { ...item, genre: item.genre || seed };

      // Build immediate Queue starting with the selected track + related tracks from this search/genre
      const seen = new Set<string>([taggedItem.id]);
      const seenTitles = new Set<string>([taggedItem.title.trim().toLowerCase()]);
      const relatedQueue: OnlineTrack[] = [];

      for (const cand of ytResults) {
        if (cand.type === 'playlist' || !cand.id || seen.has(cand.id)) continue;
        seen.add(cand.id);
        seenTitles.add(cand.title.trim().toLowerCase());
        relatedQueue.push({ ...cand, genre: cand.genre || seed });
        if (relatedQueue.length >= 10) break;
      }

      // Immediately ensure at least 8 related tracks in the queue using genre-matched catalog
      if (relatedQueue.length < 8) {
        const fbRelated = getRelatedFallbackTracks(
          taggedItem,
          seed,
          seen,
          seenTitles,
          8 - relatedQueue.length
        );
        for (const fb of fbRelated) {
          if (!seen.has(fb.id)) {
            seen.add(fb.id);
            relatedQueue.push(fb);
          }
        }
      }

      const nextQueue = [taggedItem, ...relatedQueue].slice(0, 200);
      queueRef.current = nextQueue;
      updateCfg((p) => ({
        ...p,
        music: {
          ...p.music,
          auto_radio: p.music.auto_radio !== false,
          queue: nextQueue,
        },
      }));

      await playQueueIndex(0, nextQueue);

      // Also fetch additional live Piped/Invidious related tracks in background to enrich the radio tail
      if (autoRadioEnabledRef.current) {
        void relatedYoutubeMusicBridge({
          currentTrack: taggedItem,
          seedQuery: seed,
          excludeIds: Array.from(seen),
          excludeTitles: Array.from(seenTitles),
          count: 5,
        }).then((liveRelated) => {
          if (!liveRelated.length) return;
          updateCfg((p) => {
            const curQ = p.music.queue || [];
            if (!curQ.length || curQ[0]?.id !== taggedItem.id) return p;
            const curIds = new Set(curQ.map((q) => q.id));
            const extras = liveRelated.filter((r) => r?.id && !curIds.has(r.id));
            if (!extras.length) return p;
            const merged = [...curQ, ...extras].slice(0, 200);
            queueRef.current = merged;
            return { ...p, music: { ...p.music, queue: merged } };
          });
        }).catch(() => {});
      }
    },
    [ytQuery, ytResults, queue, queueIdx, playQueueIndex, updateCfg]
  );

  const removeFromQueue = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= queue.length) return;
      const nextQueue = queue.filter((_, i) => i !== idx);
      queueRef.current = nextQueue;
      updateCfg((p) => ({
        ...p,
        music: { ...p.music, queue: nextQueue },
      }));

      if (idx < queueIdx) {
        setQueueIdx(queueIdx - 1);
      } else if (idx === queueIdx) {
        if (nextQueue.length > 0) {
          const targetIdx = Math.min(idx, nextQueue.length - 1);
          playQueueIndex(targetIdx, nextQueue);
        } else {
          setQueueIdx(-1);
          audioRef.current?.pause();
          stopEmbedPlayer();
          setMusicPlaying(false);
          setMusicPaused(false);
          setPlayingYtTrack(null);
        }
      }
    },
    [queue, queueIdx, playQueueIndex, stopEmbedPlayer, updateCfg]
  );

  const moveQueueUpNext = useCallback(
    (idx: number) => {
      if (idx <= 0 || idx === queueIdx || idx >= queue.length) return;
      const nextQueue = [...queue];
      const [moved] = nextQueue.splice(idx, 1);
      let adjustedCur = queueIdx;
      if (idx < adjustedCur) adjustedCur--;
      const target = Math.max(0, adjustedCur + 1);
      nextQueue.splice(target, 0, moved);
      if (adjustedCur !== queueIdx) setQueueIdx(adjustedCur);
      queueRef.current = nextQueue;
      updateCfg((p) => ({
        ...p,
        music: { ...p.music, queue: nextQueue },
      }));
    },
    [queue, queueIdx, updateCfg]
  );

  const shuffleQueue = useCallback(() => {
    if (queue.length < 2) return;
    const activeItem = queueIdx >= 0 && queueIdx < queue.length ? queue[queueIdx] : null;
    const rest = queue.filter((_, i) => i !== queueIdx);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const nextQueue = activeItem ? [activeItem, ...rest] : rest;
    if (activeItem) setQueueIdx(0);
    queueRef.current = nextQueue;
    updateCfg((p) => ({
      ...p,
      music: { ...p.music, queue: nextQueue },
    }));
  }, [queue, queueIdx, updateCfg]);

  const clearQueue = useCallback(() => {
    playedIdsRef.current = [];
    playedTitlesRef.current = [];
    queueRef.current = [];
    updateCfg((p) => ({
      ...p,
      music: { ...p.music, queue: [] },
    }));
    setQueueIdx(-1);
    if (musicMode === 'youtube') {
      audioRef.current?.pause();
      stopEmbedPlayer();
      setMusicPlaying(false);
      setMusicPaused(false);
      setPlayingYtTrack(null);
    }
  }, [musicMode, stopEmbedPlayer, updateCfg]);

  const toggleMusic = async () => {
    if (!audioRef.current) return;
    if (musicMode === 'library' && cfg.music.tracks.length === 0 && queue.length === 0) {
      setPage('Music');
      setFooterStatus('Add songs or search YouTube in the Music tab first.');
      return;
    }
    if (!musicPlaying) {
      if (queue.length > 0 && (musicMode === 'youtube' || cfg.music.tracks.length === 0)) {
        await playQueueIndex(Math.max(0, queueIdx));
      } else {
        await playLibraryIndex(playingTrackIdx >= 0 ? playingTrackIdx : 0);
      }
      return;
    }
    if (musicPaused) {
      if (musicEngine === 'embed' && ytPlayerRef.current) ytPlayerRef.current.playVideo();
      else await audioRef.current.play();
      setMusicPaused(false);
    } else {
      if (musicEngine === 'embed' && ytPlayerRef.current) ytPlayerRef.current.pauseVideo();
      else audioRef.current.pause();
      setMusicPaused(true);
    }
  };

  const stepMusic = useCallback(
    async (dir: 1 | -1, auto = false) => {
      const radioEnabled = cfg.music.auto_radio !== false;
      if (musicMode === 'youtube') {
        const n = queue.length;
        if (!n) {
          if (dir === 1 && radioEnabled && playingYtTrack) {
            const played = await playNextAutoRadio();
            if (played) return;
          }
          setMusicPlaying(false);
          setMusicPaused(false);
          return;
        }
        if (dir === -1 && !auto && trackPos > 3) {
          if (musicEngine === 'embed' && ytPlayerRef.current) ytPlayerRef.current.seekTo(0, true);
          else if (audioRef.current) audioRef.current.currentTime = 0;
          setTrackPos(0);
          return;
        }
        if (auto && cfg.music.repeat === 'one') {
          await playQueueIndex(Math.max(0, queueIdx));
          return;
        }
        if (dir === 1) {
          if (cfg.music.shuffle && n > 1) {
            let next = Math.floor(Math.random() * n);
            if (next === queueIdx) next = (next + 1) % n;
            await playQueueIndex(next);
            return;
          }
          const next = queueIdx + 1;
          if (next < n) {
            await playQueueIndex(next);
            return;
          }
          if (radioEnabled) {
            const played = await playNextAutoRadio();
            if (played) return;
          }
          if (auto && cfg.music.repeat === 'off') {
            setMusicPlaying(false);
            setMusicPaused(false);
            return;
          }
          await playQueueIndex(0);
          return;
        }
        const prev = queueIdx > 0 ? queueIdx - 1 : n - 1;
        await playQueueIndex(prev);
        return;
      }

      const n = cfg.music.tracks.length;
      if (!n) return;
      if (auto && cfg.music.repeat === 'one') {
        await playLibraryIndex(playingTrackIdx);
        return;
      }
      if (auto && cfg.music.repeat === 'off' && !cfg.music.shuffle && playingTrackIdx + 1 >= n) {
        setMusicPlaying(false);
        setMusicPaused(false);
        return;
      }
      const next = cfg.music.shuffle ? Math.floor(Math.random() * n) : (playingTrackIdx + dir + n) % n;
      await playLibraryIndex(next);
    },
    [
      musicMode,
      queue,
      playingYtTrack,
      trackPos,
      musicEngine,
      queueIdx,
      cfg.music.auto_radio,
      cfg.music.repeat,
      cfg.music.shuffle,
      cfg.music.tracks.length,
      playingTrackIdx,
      playNextAutoRadio,
      playQueueIndex,
      playLibraryIndex,
    ]
  );

  useEffect(() => {
    stepMusicRef.current = (dir, auto) => {
      void stepMusic(dir, auto);
    };
  }, [stepMusic]);

  const handleMusicSeek = (v: number) => {
    setTrackPos(v);
    if (musicEngine === 'embed' && ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
      ytPlayerRef.current.seekTo(v, true);
    } else if (audioRef.current) {
      audioRef.current.currentTime = v;
    }
  };

  const handleMusicVolume = (vol: number) => {
    if (audioRef.current) audioRef.current.volume = vol;
    if (ytPlayerRef.current && typeof ytPlayerRef.current.setVolume === 'function') {
      ytPlayerRef.current.setVolume(Math.round(vol * 100));
    }
    updateCfg((p) => ({ ...p, music: { ...p.music, volume: vol } }));
  };

  const refreshInstallStatuses = useCallback(
    async (instancesList: LauncherInstance[] = cfg.instances) => {
      const entries = await Promise.all(
        instancesList.map(async (inst) => {
          try {
            const st = await checkInstanceInstalledBridge({
              gameDir: inst.dir,
              version: inst.version,
              mcVersion: inst.mc_version,
              loader: inst.loader,
            });
            return [inst.name, st] as const;
          } catch {
            return [
              inst.name,
              { installed: false, resolvedVersion: null, instanceExists: false, versionDir: inst.dir },
            ] as const;
          }
        })
      );
      setInstallStatusMap(Object.fromEntries(entries));
    },
    [cfg.instances]
  );

  useEffect(() => {
    void refreshInstallStatuses(cfg.instances);
  }, [cfg.instances, refreshInstallStatuses]);

  const handleInstallInstance = useCallback(
    async (inst: LauncherInstance) => {
      if (busy || gameRunning || installingInstName || deletingInstName) return;
      setInstallingInstName(inst.name);
      setBusy(true);
      setProgress(0.35);
      setFooterStatus(`Installing ${inst.name} (${inst.mc_version}, ${inst.loader})...`);
      setInstStatus(`Installing ${inst.name} (${inst.mc_version}, ${inst.loader})...`);
      appendLog(`Installing ${inst.name} (${inst.version})...`);

      const reqJava = getRequiredJavaMajorWeb(inst.mc_version);
      const matchedLocalJava = (cfg.discovered_javas || []).find(
        (j) => j.major === reqJava && j.path && !j.downloadUrl
      );
      const effectiveJava = (cfg.java_path || '').trim() || matchedLocalJava?.path || '';

      try {
        const res = await installMinecraftVersionBridge({
          instanceName: inst.name,
          version: inst.version,
          mcVersion: inst.mc_version,
          loader: inst.loader,
          ramGb: inst.ram,
          gameDir: inst.dir,
          username: cfg.username || 'Player',
          uuid: cfg.uuid || '00000000-0000-3000-8000-000000000000',
          javaPath: effectiveJava || undefined,
          jvmArgs: cfg.jvm_args || DEFAULT_JVM_ARGS,
          width: cfg.width,
          height: cfg.height,
          fullscreen: cfg.fullscreen,
        });
        if (res.resolvedVersion && res.resolvedVersion !== inst.version) {
          updateCfg((prev) => ({
            ...prev,
            instances: prev.instances.map((x) =>
              x.name === inst.name ? { ...x, version: res.resolvedVersion } : x
            ),
          }));
        }
        await refreshInstallStatuses();
        setProgress(0);
        setBusy(false);
        setInstallingInstName(null);
        setFooterStatus(res.message || `Installed ${inst.name} cleanly.`);
        setInstStatus(res.message || `Installed ${inst.name} cleanly.`);
        appendLog(`[INFO] ${res.message}`);
      } catch (err: any) {
        const errMsg = typeof err === 'string' ? err : err?.message || `Failed to install ${inst.name}`;
        setProgress(0);
        setBusy(false);
        setInstallingInstName(null);
        setFooterStatus(errMsg);
        setInstStatus(errMsg);
        appendLog(`[ERROR] ${errMsg}`);
      }
    },
    [
      appendLog,
      busy,
      cfg.discovered_javas,
      cfg.fullscreen,
      cfg.height,
      cfg.java_path,
      cfg.jvm_args,
      cfg.username,
      cfg.uuid,
      cfg.width,
      deletingInstName,
      gameRunning,
      installingInstName,
      refreshInstallStatuses,
      updateCfg,
    ]
  );

  const handleDeleteInstance = useCallback(
    async (inst: LauncherInstance) => {
      if (busy || installingInstName || deletingInstName) return;
      if (gameRunning && currentInst.name === inst.name) {
        await askConfirm(`Stop '${inst.name}' before deleting its files.`);
        return;
      }
      const isDefault = inst.name === 'Default';
      const msg = inst.importedFromLocal
        ? `Unlink imported instance '${inst.name}' from Kyro Craft Launcher?\n\nYour local folder files on disk will stay untouched.`
        : isDefault
          ? `Remove downloaded version files for 'Default' (${inst.mc_version}, ${inst.loader})?\n\nThe Default profile will stay in your list as Not Installed.`
          : `Permanently delete '${inst.name}' (${inst.mc_version}, ${inst.loader}) and its instance/version files on disk?\n\nWorlds, mods, and configs inside '${inst.dir}' will be removed.`;

      const ok = await askConfirm(msg, {
        title: inst.importedFromLocal ? 'Unlink Local Instance' : 'Delete Instance',
        confirmLabel: inst.importedFromLocal ? 'Unlink' : 'Delete',
        danger: true,
      });
      if (!ok) return;

      setDeletingInstName(inst.name);
      try {
        const res = await deleteInstanceFilesBridge({
          gameDir: inst.dir,
          version: inst.version,
          mcVersion: inst.mc_version,
          loader: inst.loader,
          deleteInstanceDir: !inst.importedFromLocal && !isDefault,
          deleteVersionDir: !inst.importedFromLocal,
        });

        let nextInstances = cfg.instances;
        if (!isDefault) {
          nextInstances = cfg.instances.filter((x) => x.name !== inst.name);
          updateCfg((prev) => {
            const left = prev.instances.filter((x) => x.name !== inst.name);
            return {
              ...prev,
              instances: left,
              selected: prev.selected === inst.name ? (left[0]?.name || 'Default') : prev.selected,
            };
          });
        }
        await refreshInstallStatuses(nextInstances);
        const statusMsg = inst.importedFromLocal
          ? `Unlinked '${inst.name}' (local folder kept intact).`
          : res.message || `Deleted '${inst.name}'.`;
        setInstStatus(statusMsg);
        setFooterStatus(statusMsg);
        appendLog(`[INFO] ${statusMsg}`);
      } catch (err: any) {
        const errMsg = typeof err === 'string' ? err : err?.message || `Failed to delete ${inst.name}`;
        setInstStatus(errMsg);
        setFooterStatus(errMsg);
        appendLog(`[ERROR] ${errMsg}`);
      } finally {
        setDeletingInstName(null);
      }
    },
    [
      appendLog,
      askConfirm,
      busy,
      cfg.instances,
      currentInst.name,
      deletingInstName,
      gameRunning,
      installingInstName,
      refreshInstallStatuses,
      updateCfg,
    ]
  );

  // Launch Game Action (Tauri v2 native Java spawn or browser preview simulation)
  const handleLaunchGame = async (server?: string, serverName?: string) => {
    if (busy || gameRunning) return;
    setBusy(true);
    setFooterStatus(
      currentInst.importedFromLocal
        ? `Preparing linked local instance ${currentInst.name}...`
        : `Preparing game files for ${currentInst.name}...`
    );
    const reqJava = getRequiredJavaMajorWeb(currentInst.mc_version);
    appendLog(
      `Starting ${currentInst.name} (${currentInst.version}) [Java ${reqJava}]` +
        (currentInst.importedFromLocal ? ` [local folder: ${currentInst.dir}]` : '') +
        ` as ${cfg.username}` +
        (server ? `, joining ${server}` : '')
    );

    const nextRecent = [currentInst.name, ...cfg.recent.filter((r) => r !== currentInst.name)].slice(0, 5);
    const nextRecentServers = server
      ? [
          {
            name: serverName || server,
            address: server,
            lastJoined: Date.now(),
          },
          ...(cfg.recent_servers || []).filter((s) => s.address !== server),
        ].slice(0, 8)
      : cfg.recent_servers;
    updateCfg({ recent: nextRecent, recent_servers: nextRecentServers });

    const quickPlay = supportsQuickPlayWeb(currentInst.mc_version);

    if (isTauriRuntime()) {
      const matchedLocalJava = (cfg.discovered_javas || []).find(
        (j) => j.major === reqJava && j.path && !j.downloadUrl
      );
      const effectiveJava = (cfg.java_path || '').trim() || matchedLocalJava?.path || '';
      setProgress(0.45);
      try {
        const res = await launchMinecraftBridge({
          instanceName: currentInst.name,
          version: currentInst.version,
          mcVersion: currentInst.mc_version,
          loader: currentInst.loader,
          ramGb: currentInst.ram,
          gameDir: currentInst.dir,
          username: cfg.username || 'Player',
          uuid: cfg.uuid || '00000000-0000-3000-8000-000000000000',
          javaPath: effectiveJava || undefined,
          jvmArgs: cfg.jvm_args || DEFAULT_JVM_ARGS,
          width: cfg.width,
          height: cfg.height,
          fullscreen: cfg.fullscreen,
          server,
          quickPlay,
          minimizeOnLaunch: cfg.minimize_on_launch !== false,
        });
        setProgress(0);
        setBusy(false);
        setGameRunning(true);
        updateCfg((prev) => ({
          ...prev,
          instances: prev.instances.map((inst) =>
            inst.name === currentInst.name ? { ...inst, lastPlayedAt: Date.now() } : inst
          ),
        }));
        setFooterStatus(`Running ${currentInst.name} (PID ${res.pid ?? 'active'})`);
        appendLog(`[INFO] ${res.commandPreview}`);
      } catch (err: any) {
        const errMsg = typeof err === 'string' ? err : err?.message || 'Failed to launch Minecraft process';
        setProgress(0);
        setBusy(false);
        setGameRunning(false);
        setFooterStatus(errMsg);
        appendLog(`[ERROR] ${errMsg}`);
      }
      return;
    }

    let serverJoinArgStr = '';
    if (server) {
      const addr = server.trim();
      const idx = addr.lastIndexOf(':');
      const host = idx > -1 && !addr.endsWith(']') ? addr.slice(0, idx) : addr;
      const port = idx > -1 && !addr.endsWith(']') ? addr.slice(idx + 1) || '25565' : '25565';
      serverJoinArgStr = quickPlay
        ? ` --quickPlayMultiplayer ${host}:${port}`
        : ` --server ${host} --port ${port}`;
    }

    let p = 0;
    const timer = setInterval(() => {
      p += 0.25;
      setProgress(Math.min(1, p));
      if (p >= 1) {
        clearInterval(timer);
        setProgress(0);
        setBusy(false);
        setGameRunning(true);
        updateCfg((prev) => ({
          ...prev,
          instances: prev.instances.map((inst) =>
            inst.name === currentInst.name ? { ...inst, lastPlayedAt: Date.now() } : inst
          ),
        }));
        setFooterStatus(`Launching ${currentInst.name} (${currentInst.version})...`);
        appendLog(
          `[INFO] Command prepared: javaw -Xmx${currentInst.ram}G -Djava.library.path=natives net.minecraft.client.main.Main --version ${currentInst.version} --gameDir "${currentInst.dir}" --username ${cfg.username}${serverJoinArgStr}`
        );
        if (currentInst.importedFromLocal) {
          appendLog(
            `[INFO] Using ${currentInst.mods.length} existing local mod(s) and ${currentInst.worlds.length} world(s) without re-downloading.`
          );
        }
        setTimeout(() => {
          setGameRunning(false);
          setFooterStatus('Idle');
          updateCfg((prev) => ({ ...prev, playtime: prev.playtime + 180 }));
        }, 2400);
      }
    }, 180);
  };

  // Switch instance loader immediately (Vanilla / Fabric / Quilt / Forge / NeoForge)
  const switchInstanceLoader = (targetLoader: InstanceLoader) => {
    const nextVersion = buildVersionIdForLoader(currentInst.mc_version, targetLoader);
    const syncedBrowse =
      targetLoader === 'Fabric' ||
      targetLoader === 'Forge' ||
      targetLoader === 'NeoForge' ||
      targetLoader === 'Quilt'
        ? targetLoader
        : 'All';

    if (targetLoader !== currentInst.loader) {
      updateCfg((prev) => ({
        ...prev,
        instances: prev.instances.map((i) =>
          i.name === prev.selected ? { ...i, loader: targetLoader, version: nextVersion } : i
        ),
      }));
      appendLog(`Switched '${currentInst.name}' to ${targetLoader} (${currentInst.mc_version}).`);
    }
    setLoaderSwitchTarget(targetLoader);
    setBrowseLoader(syncedBrowse);
    setMrOffset(0);
    setMrLoadedKey(null);
    return true;
  };

  // Switch vanilla instance to modded loader if installing a mod
  const ensureModdedLoader = async () => {
    if (['Fabric', 'Quilt', 'Forge', 'NeoForge'].includes(currentInst.loader)) return true;
    const ok = await askConfirm(
      `'${currentInst.name}' is Vanilla, and mods need Fabric (or Forge/NeoForge/Quilt).\n\nSwitch this instance to Fabric now?\nYour worlds stay safe.`
    );
    if (!ok) return false;
    updateCfg((prev) => ({
      ...prev,
      instances: prev.instances.map((i) =>
        i.name === prev.selected
          ? { ...i, loader: 'Fabric', version: buildVersionIdForLoader(i.mc_version, 'Fabric') }
          : i
      ),
    }));
    appendLog(`Switched '${currentInst.name}' to Fabric (${currentInst.mc_version}).`);
    return true;
  };

  const installModToInstance = async (title: string, projectId: string) => {
    const ok = await ensureModdedLoader();
    if (!ok) return;
    const filename = `${projectId}-${currentInst.mc_version}.jar`;
    updateCfg((prev) => ({
      ...prev,
      instances: prev.instances.map((i) => {
        if (i.name !== prev.selected) return i;
        if (i.mods.some((m) => m.filename === filename)) return i;
        return {
          ...i,
          mods: [...i.mods, { filename, name: title, enabled: true, sizeKb: 420 }],
        };
      }),
    }));
    setMrStatus(`Installed mod ${title} (${filename})`);
    appendLog(`Installed mod ${title} -> ${filename}`);
  };

  const installContentToInstance = async (hit: ContentHit) => {
    const kind = hit.contentType || contentType;
    if (kind === 'mod') {
      await installModToInstance(hit.title, hit.project_id);
      return;
    }
    if (kind === 'modpack') {
      const cleanBase = hit.title.replace(/[^A-Za-z0-9 _.-]/g, '').trim() || 'Modpack';
      let name = cleanBase;
      let idx = 2;
      while (cfg.instances.some((i) => i.name.toLowerCase() === name.toLowerCase())) {
        name = `${cleanBase} ${idx++}`;
      }
      const rawHitLoader = String(hit.loader || '').trim();
      const packLoader: InstanceLoader =
        rawHitLoader === 'NeoForge' || rawHitLoader === 'Forge' || rawHitLoader === 'Fabric' || rawHitLoader === 'Quilt'
          ? rawHitLoader
          : browseLoader !== 'All'
            ? browseLoader
            : currentInst.loader === 'Vanilla'
              ? 'Fabric'
              : currentInst.loader;
      const packMcVersion =
        hit.mcVersion && /^1\.\d+(?:\.\d+)?$/.test(hit.mcVersion)
          ? hit.mcVersion
          : currentInst.mc_version;
      updateCfg((prev) => ({
        ...prev,
        instances: [
          ...prev.instances,
          {
            name,
            version: buildVersionIdForLoader(packMcVersion, packLoader),
            mc_version: packMcVersion,
            loader: packLoader,
            ram: 6,
            dir: `~/.neoncraft/instances/${name}`,
            iconDataUrl: hit.icon_url || '',
            bgDataUrl: DEFAULT_INSTANCE_BG,
            description: hit.description || `${hit.source === 'curseforge' ? 'CurseForge' : 'Modrinth'} modpack`,
            mods: [],
            resourcepacks: [],
            shaderpacks: [],
            worlds: [],
          },
        ],
        selected: name,
      }));
      setMrStatus(`Created modpack instance '${name}' (${packMcVersion}, ${packLoader}).`);
      appendLog(`Installed modpack '${hit.title}' -> instance '${name}' (${packMcVersion}, ${packLoader})`);
      return;
    }

    const field = kind === 'shader' ? 'shaderpacks' : 'resourcepacks';
    const filename = `${hit.project_id}-${currentInst.mc_version}.zip`;
    const packEntry: ContentPackEntry = {
      filename,
      name: hit.title,
      enabled: true,
      sizeKb: kind === 'shader' ? 280 : 1850,
      iconDataUrl: hit.icon_url || '',
      description: hit.description || '',
    };
    updateCfg((prev) => ({
      ...prev,
      instances: prev.instances.map((i) => {
        if (i.name !== prev.selected) return i;
        const list = i[field] || [];
        if (list.some((x) => x.filename === filename)) return i;
        return { ...i, [field]: [...list, packEntry] };
      }),
    }));
    setMrStatus(`Installed ${kind === 'shader' ? 'shader pack' : 'resource pack'}: ${hit.title}`);
    appendLog(`Installed ${kind} ${hit.title} -> ${filename}`);
  };

  const installResolvedSkin = async (rawName: string, skinSrc: string, itemId?: string) => {
    const name = rawName.trim() || 'custom_skin';
    const busyKey = itemId || name;
    setSkinInstallingId(busyKey);
    setSkinPreviewCustom({ dataUrl: skinSrc, label: `${name} (applying...)` });
    setSkinStatus(`Saving '${name}' to '${currentInst.name}'...`);

    try {
      const saved = await saveSkinToInstanceBridge({
        gameDir: currentInst.dir,
        skinName: name,
        playerUsername: cfg.username || 'Player',
        skinSrc,
      });
      const finalDataUrl = saved.dataUrl || skinSrc;
      updateCfg((prev) => ({
        ...prev,
        skins: [...prev.skins.filter((s) => s.name !== name), { name, dataUrl: finalDataUrl }],
        active_skin: finalDataUrl,
      }));
      setSkinPreviewCustom(null);
      setSkinStatus(
        saved.ok
          ? `Installed '${name}' -> CustomSkinLoader (${currentInst.name}) and set active.`
          : `Added '${name}' and set it active.`
      );
      appendLog(`Applied skin '${name}' to '${currentInst.name}' (${saved.savedPath || 'CustomSkinLoader'}).`);
    } catch {
      updateCfg((prev) => ({
        ...prev,
        skins: [...prev.skins.filter((s) => s.name !== name), { name, dataUrl: skinSrc }],
        active_skin: skinSrc,
      }));
      setSkinPreviewCustom(null);
      setSkinStatus(`Added '${name}' and set it active.`);
    } finally {
      setSkinInstallingId(null);
    }
  };

  const runBrowseSkinSearch = async (rawQuery: string) => {
    const cleaned = rawQuery.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      setSkinBrowseResult(null);
      setSkinSearchHits([]);
      setSkinSearchBusy(false);
      setSkinBrowseStatus('Click a skin to preview it on the right.');
      return;
    }

    setSkinBrowseResult(cleaned);
    setSkinSearchBusy(true);
    setSkinBrowseStatus(`Searching skins for "${cleaned}"...`);

    try {
      const res = await searchSkinsCatalogBridge(cleaned);
      setSkinSearchHits(res.results || []);
      setSkinBrowseStatus(
        res.message ||
          (res.results.length
            ? `Found ${res.results.length} skin(s) matching "${cleaned}". Click any card to preview or install.`
            : `No skins found for "${cleaned}". Try another keyword or Minecraft IGN.`)
      );
    } catch {
      setSkinSearchHits([]);
      setSkinBrowseStatus(`Skin search failed for "${cleaned}". Try again or pick a preset.`);
    } finally {
      setSkinSearchBusy(false);
    }
  };

  const handleImportSkinFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const im = new Image();
      im.onload = () => {
        if (!((im.width === 64 && im.height === 64) || (im.width === 64 && im.height === 32))) {
          setSkinStatus(`Skin must be 64x64 or 64x32 (this one is ${im.width}x${im.height})`);
          return;
        }
        const name = file.name.replace(/\.png$/i, '') || 'skin';
        void installResolvedSkin(name, dataUrl, `file-${name}`);
      };
      im.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleFetchMinotarSkin = async (rawName: string) => {
    const name = rawName.trim().replace(/\s+/g, ' ');
    if (!name) {
      setSkinStatus('Enter a Minecraft username or skin keyword first.');
      return;
    }
    setSkinStatus(`Searching skins for "${name}"...`);
    try {
      const res = await searchSkinsCatalogBridge(name);
      const exactHit = res.results.find(
        (item) => item.source === 'Exact IGN' && (item.dataUrl || item.textureUrl)
      );
      if (exactHit) {
        await installResolvedSkin(
          exactHit.name || name,
          exactHit.dataUrl || exactHit.textureUrl,
          exactHit.id
        );
        return;
      }

      if (res.results.length > 0) {
        const top = res.results[0];
        const previewSrc = top.dataUrl || top.textureUrl;
        setSkinsSubtab('Browse');
        setSkinBrowseUser(name);
        setSkinBrowseResult(name);
        setSkinSearchHits(res.results);
        setSkinBrowseStatus(
          res.message || `Found ${res.results.length} skin(s) matching "${name}".`
        );
        setSkinPreviewCustom({ dataUrl: previewSrc, label: `${top.name} (preview)` });
        setSkinStatus(`Found ${res.results.length} match(es) for "${name}". Previewing '${top.name}'.`);
        return;
      }

      const fb = getFallbackSteveSkinDataUrl();
      setSkinPreviewCustom({ dataUrl: fb, label: `${name} (not found · fallback)` });
      setSkinStatus(res.message || `No skins found for "${name}". Showing fallback preview.`);
    } catch {
      const fb = getFallbackSteveSkinDataUrl();
      setSkinPreviewCustom({ dataUrl: fb, label: `${name} (not found · fallback)` });
      setSkinStatus(`Could not load skin for "${name}". Showing fallback preview.`);
    }
  };

  useEffect(() => {
    setNewInstIconFailed(false);
  }, [newInstIcon]);

  useEffect(() => {
    setInstBgFailed(false);
  }, [currentInst.name, currentInst.bgDataUrl, cfg.bgDataUrl]);

  const requiredJavaMajor = getRequiredJavaMajorWeb(currentInst.mc_version);
  const matchingJava = (cfg.discovered_javas || []).find(
    (java) => java.major === requiredJavaMajor && java.path && !java.downloadUrl
  );

  return (
    <div className="relative h-screen w-screen select-none flex flex-col overflow-hidden" style={{ background: theme.bg, color: '#ffffff' }}>
      {launcherUpdate && (
        <section
          className="absolute right-4 top-4 z-50 w-[min(420px,calc(100vw-2rem))] rounded-lg border p-4"
          style={{ background: theme.panel, borderColor: `${theme.accent}66` }}
          aria-live="polite"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-mono-ui text-sm font-bold" style={{ color: theme.accent }}>
                Kyro Craft {launcherUpdate.version} is available
              </p>
              <p className="mt-1 text-xs" style={{ color: theme.dim }}>
                Current version: {launcherUpdate.currentVersion}
              </p>
            </div>
            {!updateProgress && (
              <button
                type="button"
                onClick={() => setLauncherUpdate(null)}
                className="text-xs hover:opacity-70"
                style={{ color: theme.dim }}
                aria-label="Dismiss update notice"
              >
                Later
              </button>
            )}
          </div>
          {launcherUpdate.notes && (
            <p className="mt-3 max-h-20 overflow-y-auto whitespace-pre-wrap text-xs" style={{ color: '#ffffff' }}>
              {launcherUpdate.notes}
            </p>
          )}
          {updateProgress ? (
            <div className="mt-3" aria-label="Downloading update">
              <div className="flex justify-between text-[11px]" style={{ color: theme.dim }}>
                <span>Downloading update...</span>
                <span>
                  {updateProgress.total
                    ? `${Math.min(100, Math.round((updateProgress.downloaded / updateProgress.total) * 100))}%`
                    : 'Preparing'}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: theme.panel2 }}>
                <div
                  className="h-full transition-all"
                  style={{
                    width: updateProgress.total
                      ? `${Math.min(100, (updateProgress.downloaded / updateProgress.total) * 100)}%`
                      : '35%',
                    background: theme.accent,
                  }}
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void installLauncherUpdate()}
              className="mt-3 h-9 rounded-lg px-3 text-xs font-bold"
              style={{ background: theme.accent, color: theme.bg }}
            >
              Install and restart
            </button>
          )}
          {updateError && <p className="mt-2 text-xs text-red-300">Update failed: {updateError}</p>}
        </section>
      )}
      <Navbar
        page={page}
        username={cfg.username}
        activeTrackTitle={activeTrackInfo?.title || ''}
        musicPlaying={musicPlaying && !musicPaused}
        volume={cfg.music.volume}
        theme={theme}
        onNavigate={setPage}
        onToggleMusic={() => void toggleMusic()}
        onStepMusic={(direction) => void stepMusic(direction)}
        onVolumeChange={handleMusicVolume}
        onSignOut={async () => {
          if (gameRunning) {
            const ok = await askConfirm('The game is running. Log out anyway?');
            if (!ok) return;
          }
          updateCfg({ remember: {} });
          setSignedIn(false);
        }}
      />
      {/* ==================== MAIN CONTENT ==================== */}
      <div className="relative flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
        {page !== 'Play' && effectiveBg.url && (
          <div className="absolute inset-0 pointer-events-none select-none z-0">
            {effectiveBg.isVideo ? (
              <video
                key={`ws-${effectiveBg.url}`}
                src={effectiveBg.url}
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover opacity-35"
              />
            ) : (
              <img
                key={`ws-${effectiveBg.url}`}
                src={effectiveBg.url}
                alt=""
                onError={() => {
                  if (effectiveBg.isCustomInstance) setInstBgFailed(true);
                }}
                className="w-full h-full object-cover opacity-35"
              />
            )}
            <div className="absolute inset-0" style={{ background: `rgba(${hexRgb(theme.bg).join(',')}, 0.82)` }} />
          </div>
        )}
        <main className={`relative z-10 flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto ${page === 'Play' ? '' : 'p-4'}`}>
          {/* ---------- PLAY TAB ---------- */}
          {page === 'Play' && (
            <div className="mx-auto flex min-h-full w-full max-w-[1080px] flex-1 flex-col px-4 py-4 sm:px-[22px]">
              <PlayHero
                instance={currentInst}
                username={cfg.username}
                activeSkin={cfg.active_skin}
                theme={theme}
              />
              <InstanceOverview
                instance={currentInst}
                instances={cfg.instances}
                username={cfg.username}
                playtime={cfg.playtime}
                javaStatus={cfg.java_path
                  ? 'Custom Java ' + requiredJavaMajor + ' configured'
                  : matchingJava
                    ? 'Java ' + matchingJava.version + ' Ready'
                    : 'Java ' + requiredJavaMajor + ' not detected'}
                theme={theme}
                onInstanceChange={(name) => updateCfg({ selected: name })}
                onUsernameChange={(username) => updateCfg({ username })}
                onRamChange={(ram) => updateCfg((prev) => ({
                  ...prev,
                  instances: prev.instances.map((inst) => inst.name === currentInst.name ? { ...inst, ram } : inst),
                }))}
              />

              <section className="mt-3 flex min-h-0 flex-1 flex-col rounded-xl border p-3" style={{ background: theme.panel, borderColor: theme.panel3 }}>
                <div className="mb-2 flex shrink-0 items-center justify-between">
                  <h2 className="text-sm font-extrabold text-white">Minecraft news</h2>
                  <a
                    href="https://www.minecraft.net/en-us/articles"
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold hover:underline"
                    style={{ color: theme.accent }}
                  >
                    See all
                  </a>
                </div>
                {currentInst.description && (
                  <p className="mb-2 truncate text-xs" style={{ color: theme.dim }} title={currentInst.description}>
                    {currentInst.description}
                  </p>
                )}
                <div className="min-h-0 flex-1 divide-y" style={{ borderColor: theme.panel3 }}>
                  {newsItems.slice(0, 2).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveNewsPreview(item)}
                      className="flex w-full items-center gap-3 rounded-md py-2 text-left text-xs hover:bg-white/[0.03]"
                      title={item.title}
                    >
                      <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: item.badge === 'RELEASE' ? theme.accent : item.badge === 'SNAPSHOT' ? theme.accent2 : theme.dim }} />
                      <span className="min-w-0 flex-1 truncate text-white/90">{item.title}</span>
                      <span className="shrink-0 font-code text-[10px]" style={{ color: theme.dim }}>
                        {new Date(`${item.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex shrink-0 items-center justify-between gap-3 border-t pt-2" style={{ borderColor: theme.panel3 }}>
                  <span className="text-xs font-bold" style={{ color: theme.dim }}>Recent instances</span>
                  <div className="flex min-w-0 flex-wrap justify-end gap-1.5">
                    {cfg.recent
                      .filter((name) => cfg.instances.some((inst) => inst.name === name))
                      .slice(0, 4)
                      .map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => updateCfg({ selected: name })}
                          className="max-w-32 truncate rounded-md border px-2 py-1 text-[11px] font-bold"
                          style={{
                            background: name === currentInst.name ? `${theme.accent}20` : theme.panel2,
                            borderColor: name === currentInst.name ? `${theme.accent}70` : theme.panel3,
                            color: name === currentInst.name ? theme.accent : theme.dim,
                          }}
                          title={name}
                        >
                          {name}
                        </button>
                      ))}
                    {cfg.recent.filter((name) => cfg.instances.some((inst) => inst.name === name)).length === 0 && (
                      <span className="text-[11px]" style={{ color: theme.dim }}>No recent instances</span>
                    )}
                  </div>
                </div>
              </section>
              <BottomActionBar
                installed={installStatusMap[currentInst.name]?.installed ?? true}
                busy={busy || Boolean(installingInstName) || deletingInstName === currentInst.name}
                gameRunning={gameRunning}
                progress={progress}
                status={footerStatus}
                version={currentInst.mc_version}
                loader={currentInst.loader}
                logOpen={showLogDrawer}
                theme={theme}
                onLaunch={() => void handleLaunchGame()}
                onInstall={() => void handleInstallInstance(currentInst)}
                onToggleLogs={() => setShowLogDrawer((open) => !open)}
              />
              {showLogDrawer && (
                <LogDrawer
                  logs={logs}
                  gameRunning={gameRunning}
                  theme={theme}
                  onClose={() => setShowLogDrawer(false)}
                  onClear={() => setLogs('')}
                  onCopy={() => void navigator.clipboard.writeText(logs)}
                  onStopGame={async () => {
                    await killMinecraftBridge();
                    appendLog('Sent termination signal to Minecraft process.');
                  }}
                />
              )}
            </div>
          )}

          {/* ---------- INSTANCES TAB ---------- */}
          {page === 'Instances' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-5 gap-3.5" style={{ gridAutoRows: 'minmax(0, 1fr)' }}>
              <div
                className="xl:col-span-3 min-w-0 rounded-2xl p-4 flex flex-col min-h-0 relative overflow-hidden border border-white/10"
                style={{ background: theme.panel }}
              >
                <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
                  <h2 className="font-mono-ui text-2xl font-bold" style={{ color: theme.accent }}>
                    Instances
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowSyncModal(true)}
                    disabled={cfg.instances.length < 2}
                    className="h-8 px-3 rounded-lg text-[11px] font-bold text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/15 disabled:opacity-45"
                    style={{ background: theme.panel2 }}
                    title="Copy options.txt, shader configs, and servers.dat between instances"
                  >
                    <Refresh2 size={13} color={theme.accent} variant="Linear" />
                    <span>Sync Configs</span>
                  </button>
                </div>
                <div className="relative z-10 flex-1 min-h-0 min-w-0 overflow-y-auto space-y-2 pr-1">
                  {cfg.instances.map((inst) => {
                    const selected = inst.name === cfg.selected;
                    const st = installStatusMap[inst.name];
                    const isInstalled = st ? st.installed : true;
                    const isInstalling = installingInstName === inst.name;
                    const isDeleting = deletingInstName === inst.name;
                    const cardBusy = isInstalling || isDeleting;
                    return (
                      <div
                        key={inst.name}
                        className="min-w-0 rounded-xl p-3 flex items-center justify-between gap-3 font-mono-ui border transition-colors"
                        style={{
                          background: `rgba(${hexRgb(theme.panel2).join(',')}, 0.92)`,
                          borderColor: selected ? `${theme.accent}66` : 'rgba(255,255,255,0.1)',
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-9 h-9 rounded-lg flex items-center justify-center overflow-hidden border shrink-0"
                            style={{
                              background: theme.panel,
                              borderColor: inst.iconDataUrl ? theme.accent : 'rgba(255,255,255,0.08)',
                            }}
                          >
                            {inst.iconDataUrl ? (
                              <img src={inst.iconDataUrl} alt={inst.name} className="w-full h-full object-cover" />
                            ) : (
                              <Layer size={18} color={selected ? theme.accent : theme.dim} variant="Linear" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold flex items-center gap-1.5 truncate" style={{ color: selected ? theme.accent : '#ffffff' }}>
                              {selected && <RecordCircle size={14} color={theme.accent} variant="Bold" className="shrink-0" />}
                              <span className="truncate">{inst.name}</span>
                              <span
                                className="px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider border shrink-0"
                                style={
                                  isInstalling
                                    ? { background: `${theme.accent}1a`, borderColor: `${theme.accent}55`, color: theme.accent }
                                    : isInstalled
                                      ? { background: 'rgba(16, 185, 129, 0.12)', borderColor: 'rgba(16, 185, 129, 0.4)', color: '#6ee7b7' }
                                      : { background: 'rgba(245, 158, 11, 0.12)', borderColor: 'rgba(245, 158, 11, 0.4)', color: '#fcd34d' }
                                }
                              >
                                {isInstalling ? 'Installing' : isInstalled ? 'Installed' : 'Not Installed'}
                              </span>
                              {inst.importedFromLocal && (
                                <span
                                  className="px-1.5 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 border shrink-0"
                                  style={{
                                    background: theme.bg,
                                    borderColor: `${theme.accent}55`,
                                    color: theme.accent,
                                  }}
                                  title={`Imported from local folder: ${inst.importedPath || inst.dir}`}
                                >
                                  <FolderOpen size={11} color="currentColor" variant="Linear" />
                                  <span>{inst.localSource && inst.localSource !== 'Local Folder' ? `${inst.localSource} • Local` : 'Local Folder'}</span>
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] mt-0.5" style={{ color: theme.dim }}>
                              {inst.mc_version}  •  {inst.loader}  •  {inst.ram} GB
                              {inst.importedFromLocal && inst.mods.length > 0 ? `  •  ${inst.mods.length} mods` : ''}
                            </div>
                            {inst.description?.trim() && (
                              <div className="text-[11px] mt-0.5 truncate" style={{ color: theme.dim }} title={inst.description}>
                                {inst.description}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-1.5 shrink-0 flex-wrap justify-end">
                          {isInstalling ? (
                            <button
                              disabled
                              className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-not-allowed inline-flex items-center gap-1.5 border opacity-80"
                              style={{ background: theme.panel, borderColor: `${theme.accent}55`, color: theme.accent }}
                            >
                              <Refresh2 size={13} color="currentColor" variant="Linear" className="animate-spin" />
                              <span>Installing...</span>
                            </button>
                          ) : !isInstalled ? (
                            <button
                              onClick={() => void handleInstallInstance(inst)}
                              disabled={Boolean(busy || installingInstName || deletingInstName || gameRunning)}
                              className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5 border border-white/20 hover:brightness-110 active:translate-y-[1px] disabled:opacity-45 transition-all"
                              style={{ background: theme.accent, color: '#04130f' }}
                            >
                              <DocumentDownload size={13} color="currentColor" variant="Bold" />
                              <span>Install</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                updateCfg({ selected: inst.name });
                                setPage('Play');
                              }}
                              disabled={cardBusy}
                              className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5 border border-white/20 hover:brightness-110 active:translate-y-[1px] disabled:opacity-45 transition-all"
                              style={{ background: theme.accent, color: '#04130f' }}
                            >
                              <Play size={12} color="currentColor" variant="Bold" />
                              <span>Play</span>
                            </button>
                          )}
                          <button
                            onClick={() => updateCfg({ selected: inst.name })}
                            disabled={cardBusy}
                            className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10 hover:bg-white/10 active:translate-y-[1px] disabled:opacity-45 transition-all"
                            style={{ background: theme.panel }}
                          >
                            <TickCircle size={13} color={selected ? theme.accent : 'currentColor'} variant="Linear" />
                            <span>{selected ? 'Selected' : 'Select'}</span>
                          </button>
                          <button
                            onClick={async () => {
                              const res = await openFolderBridge(inst.dir);
                              if (!res.ok && res.error) setInstStatus(res.error);
                            }}
                            disabled={cardBusy}
                            className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10 hover:bg-white/10 active:translate-y-[1px] disabled:opacity-45 transition-all"
                            style={{ background: theme.panel }}
                            title={`Open folder: ${inst.dir}`}
                          >
                            <FolderOpen size={13} color="currentColor" variant="Linear" />
                            <span>Folder</span>
                          </button>
                          <button
                            onClick={() => setCloningInstName(inst.name)}
                            disabled={cardBusy}
                            className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10 hover:bg-white/10 active:translate-y-[1px] disabled:opacity-45 transition-all"
                            style={{ background: theme.panel }}
                            title="Clone instance"
                          >
                            <Copy size={13} color="currentColor" variant="Linear" />
                            <span>Clone</span>
                          </button>
                          <button
                            onClick={() => setEditingInstName(inst.name)}
                            disabled={cardBusy}
                            className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10 hover:bg-white/10 active:translate-y-[1px] disabled:opacity-45 transition-all"
                            style={{ background: theme.panel }}
                            title="Edit instance logo & description"
                          >
                            <Edit2 size={13} color="currentColor" variant="Linear" />
                            <span>Edit</span>
                          </button>
                          {isInstalled && (
                            <button
                              onClick={() => void handleDeleteInstance(inst)}
                              disabled={Boolean(busy || installingInstName || deletingInstName || (gameRunning && selected))}
                              className="h-7 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5 border hover:bg-red-500/20 hover:border-red-400/60 active:translate-y-[1px] disabled:opacity-45 transition-all"
                              style={{
                                background: 'rgba(127, 29, 29, 0.22)',
                                borderColor: 'rgba(239, 68, 68, 0.38)',
                                color: '#fca5a5',
                              }}
                              title={inst.importedFromLocal ? 'Unlink local instance' : 'Delete instance and version files'}
                            >
                              {isDeleting ? (
                                <Refresh2 size={12} color="currentColor" variant="Linear" className="animate-spin" />
                              ) : (
                                <Trash size={13} color="currentColor" variant="Linear" />
                              )}
                              <span>{inst.importedFromLocal ? 'Unlink' : 'Delete'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="xl:col-span-2 min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl p-4 pb-4 flex flex-col font-mono-ui" style={{ background: theme.panel }}>
                <h3 className="text-lg font-bold text-white">New instance</h3>
                <div className="w-full min-w-0 shrink-0 flex flex-col">

                <label className="mt-2.5 block w-full text-[11px] font-bold" style={{ color: theme.dim }}>NAME</label>
                <input
                  type="text"
                  value={newInstName}
                  onChange={(e) => setNewInstName(e.target.value)}
                  placeholder="My Survival World"
                  className="mt-1 h-9 w-full min-w-0 rounded-xl px-3 text-sm text-white border-2 outline-none shrink-0"
                  style={{ background: theme.bg, borderColor: theme.accent }}
                />

                <label className="mt-2.5 block w-full text-[11px] font-bold" style={{ color: theme.dim }}>DESCRIPTION (OPTIONAL)</label>
                <input
                  type="text"
                  maxLength={160}
                  value={newInstDesc}
                  onChange={(e) => setNewInstDesc(e.target.value)}
                  placeholder="Modpack, shaders, or server note..."
                  className="mt-1 h-9 w-full min-w-0 rounded-xl px-3 text-xs text-white border-2 outline-none shrink-0"
                  style={{ background: theme.bg, borderColor: theme.accent }}
                />

                <label className="mt-2.5 block w-full text-[11px] font-bold" style={{ color: theme.dim }}>CUSTOM LOGO (FILE OR URL)</label>
                <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2 shrink-0">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center overflow-hidden border shrink-0"
                    style={{
                      background: theme.panel2,
                      borderColor: newInstIcon.trim() && !newInstIconFailed ? theme.accent : 'rgba(255,255,255,0.08)',
                    }}
                  >
                    {newInstIcon.trim() && !newInstIconFailed ? (
                      <img
                        src={newInstIcon.trim()}
                        alt="New instance logo"
                        onError={() => setNewInstIconFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Layer size={17} color={theme.accent} variant="Linear" />
                    )}
                  </div>
                  <input
                    type="text"
                    value={newInstIcon}
                    onChange={(e) => setNewInstIcon(e.target.value)}
                    placeholder="Image URL or upload..."
                    className="flex-1 min-w-0 h-9 rounded-xl px-2.5 text-xs text-white border-2 outline-none"
                    style={{ background: theme.bg, borderColor: theme.accent }}
                  />
                  <label
                    className="h-9 px-2.5 rounded-xl text-[11px] text-white cursor-pointer inline-flex items-center gap-1 shrink-0"
                    style={{ background: theme.panel2 }}
                    title="Choose local image file"
                  >
                    <Gallery size={13} color="currentColor" variant="Linear" />
                    <span>File</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const dataUrl = await readImageFileAsDataUrl(file, 512).catch(() => '');
                        if (dataUrl) setNewInstIcon(dataUrl);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {newInstIcon.trim() && (
                    <button
                      type="button"
                      onClick={() => setNewInstIcon('')}
                      className="h-9 px-2 rounded-xl text-[11px] text-white cursor-pointer inline-flex items-center justify-center shrink-0"
                      style={{ background: theme.panel2 }}
                      title="Clear logo"
                    >
                      <CloseCircle size={13} color="currentColor" variant="Linear" />
                    </button>
                  )}
                </div>

                <label className="mt-2.5 block w-full text-[11px] font-bold" style={{ color: theme.dim }}>MINECRAFT VERSION</label>
                <select
                  value={newInstVer}
                  onChange={(e) => setNewInstVer(e.target.value)}
                  className="mt-1 h-9 w-full min-w-0 rounded-xl px-3 text-sm text-white border-2 outline-none shrink-0"
                  style={{ background: theme.bg, borderColor: theme.accent }}
                >
                  {filteredVersions.slice(0, 30).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                  {!filteredVersions.slice(0, 30).includes(newInstVer) && (
                    <option value={newInstVer}>{newInstVer}</option>
                  )}
                </select>

                <div className="mt-2 flex items-center justify-between shrink-0">
                  <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: theme.dim }}>
                    <input
                      type="checkbox"
                      checked={showSnapshots}
                      onChange={(e) => setShowSnapshots(e.target.checked)}
                      style={{ accentColor: theme.accent }}
                    />
                    Show snapshots
                  </label>
                  <button
                    onClick={() => setShowVersionsModal(true)}
                    className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer"
                    style={{ background: theme.panel2 }}
                  >
                    All versions…
                  </button>
                </div>

                <label className="mt-2.5 block w-full text-[11px] font-bold" style={{ color: theme.dim }}>LOADER</label>
                <select
                  value={newInstLoader}
                  onChange={(e) => setNewInstLoader(e.target.value as InstanceLoader)}
                  className="mt-1 h-9 w-full min-w-0 rounded-xl px-3 text-sm text-white border-2 outline-none shrink-0"
                  style={{ background: theme.bg, borderColor: theme.accent }}
                >
                  <option value="Vanilla">Vanilla</option>
                  <option value="Fabric">Fabric</option>
                  <option value="Quilt">Quilt</option>
                  <option value="Forge">Forge</option>
                  <option value="NeoForge">NeoForge</option>
                </select>

                <label className="mt-2.5 block w-full text-[11px] font-bold" style={{ color: theme.dim }}>
                  RAM: {newInstRam} GB
                </label>
                <input
                  type="range"
                  min={1}
                  max={16}
                  step={1}
                  value={newInstRam}
                  onChange={(e) => setNewInstRam(Number(e.target.value))}
                  className="mt-1 w-full min-w-0 cursor-pointer shrink-0"
                  style={{ accentColor: theme.accent }}
                />

                <button
                  onClick={() => {
                    const clean = newInstName.replace(/[^A-Za-z0-9 _.-]/g, '').trim();
                    if (!clean) {
                      setInstStatus('Give the instance a name.');
                      return;
                    }
                    if (cfg.instances.some((i) => i.name.toLowerCase() === clean.toLowerCase())) {
                      setInstStatus('An instance with this name already exists.');
                      return;
                    }
                    const launchId = buildVersionIdForLoader(newInstVer, newInstLoader);
                    updateCfg((prev) => ({
                      ...prev,
                      instances: [
                        ...prev.instances,
                        {
                          name: clean,
                          version: launchId,
                          mc_version: newInstVer,
                          loader: newInstLoader,
                          ram: newInstRam,
                          dir: `~/.neoncraft/instances/${clean}`,
                          iconDataUrl: newInstIcon.trim(),
                          bgDataUrl: DEFAULT_INSTANCE_BG,
                          description: newInstDesc.trim(),
                          mods: [],
                          resourcepacks: [],
                          shaderpacks: [],
                          worlds: [],
                        },
                      ],
                      selected: clean,
                    }));
                    setNewInstName('');
                    setNewInstDesc('');
                    setNewInstIcon('');
                    setInstStatus(`Created '${clean}' (${newInstVer}, ${newInstLoader})!`);
                    appendLog(`Created instance '${clean}' (${newInstVer}, ${newInstLoader})`);
                  }}
                  className="mt-3 h-9 w-full min-w-0 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
                  style={{ background: theme.accent, color: '#04130f' }}
                >
                  <Add size={16} color="currentColor" variant="Linear" />
                  <span>Create instance</span>
                </button>

                <label
                  className="mt-2 h-9 w-full min-w-0 rounded-xl text-xs text-white flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  style={{ background: theme.panel2 }}
                >
                  <ImportIcon size={15} color="currentColor" variant="Linear" />
                  <span>Import modpack (.mrpack)</span>
                  <input
                    type="file"
                    accept=".mrpack"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      let cleanBase = f.name.replace(/\.mrpack$/i, '').replace(/[^A-Za-z0-9 _.-]/g, '').trim() || 'Modrinth Pack';
                      let mc = newInstVer;
                      let ldr: InstanceLoader = 'Fabric';
                      let ldrVer = '';
                      let desc = `Modrinth pack (${f.name})`;
                      let modsList: { filename: string; name: string; enabled: boolean; sizeKb: number }[] = [];
                      try {
                        const entries = await readZipEntries(f, ['modrinth.index.json']);
                        if (entries['modrinth.index.json']) {
                          const idx = JSON.parse(new TextDecoder('utf-8').decode(entries['modrinth.index.json']));
                          if (idx.name) cleanBase = String(idx.name).replace(/[^A-Za-z0-9 _.-]/g, '').trim() || cleanBase;
                          const deps = idx.dependencies || {};
                          if (deps.minecraft) mc = String(deps.minecraft);
                          if (deps['fabric-loader']) {
                            ldr = 'Fabric';
                            ldrVer = String(deps['fabric-loader']);
                          } else if (deps['neoforge']) {
                            ldr = 'NeoForge';
                            ldrVer = String(deps['neoforge']);
                          } else if (deps.forge) {
                            ldr = 'Forge';
                            ldrVer = String(deps.forge);
                          } else if (deps['quilt-loader']) {
                            ldr = 'Quilt';
                            ldrVer = String(deps['quilt-loader']);
                          }
                          if (Array.isArray(idx.files)) {
                            modsList = idx.files
                              .filter((mf: any) => String(mf.path || '').startsWith('mods/') && String(mf.path || '').endsWith('.jar'))
                              .slice(0, 120)
                              .map((mf: any) => {
                                const fn = String(mf.path).split('/').pop() || 'mod.jar';
                                return {
                                  filename: fn,
                                  name: fn.replace(/\.jar$/i, ''),
                                  enabled: true,
                                  sizeKb: Math.max(1, Math.round((Number(mf.fileSize) || 120000) / 1024)),
                                };
                              });
                          }
                          if (idx.summary) desc = String(idx.summary).slice(0, 160);
                        }
                      } catch {
                        // fallback to filename defaults
                      }
                      let finalName = cleanBase;
                      let n = 2;
                      while (cfg.instances.some((i) => i.name.toLowerCase() === finalName.toLowerCase())) {
                        finalName = `${cleanBase} ${n++}`;
                      }
                      updateCfg((prev) => ({
                        ...prev,
                        instances: [
                          ...prev.instances,
                          {
                            name: finalName,
                            version: buildVersionIdForLoader(mc, ldr, ldrVer),
                            mc_version: mc,
                            loader: ldr,
                            ram: 6,
                            dir: `~/.neoncraft/instances/${finalName}`,
                            bgDataUrl: DEFAULT_INSTANCE_BG,
                            description: desc,
                            mods: modsList,
                            resourcepacks: [],
                            shaderpacks: [],
                            worlds: [],
                          },
                        ],
                        selected: finalName,
                      }));
                      setInstStatus(`Imported .mrpack '${finalName}' (${mc}, ${ldr}, ${modsList.length} mods)!`);
                      appendLog(`Imported .mrpack '${f.name}' -> '${finalName}' (${mc}, ${ldr})`);
                    }}
                  />
                </label>

                <label
                  className="mt-2 h-9 w-full min-w-0 rounded-xl text-xs text-white flex items-center justify-center gap-1.5 cursor-pointer shrink-0 border border-white/10 hover:opacity-90"
                  style={{ background: theme.panel2 }}
                >
                  <ImportIcon size={15} color={theme.accent} variant="Linear" />
                  <span>Import CurseForge (.zip)</span>
                  <input
                    type="file"
                    accept=".zip"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      try {
                        const entries = await readZipEntries(f, ['manifest.json']);
                        if (!entries['manifest.json']) {
                          setInstStatus('Selected .zip does not contain a CurseForge manifest.json.');
                          return;
                        }
                        const manifest = JSON.parse(new TextDecoder('utf-8').decode(entries['manifest.json']));
                        const cleanBase = String(manifest.name || f.name.replace(/\.zip$/i, '')).replace(/[^A-Za-z0-9 _.-]/g, '').trim() || 'CurseForge Pack';
                        let finalName = cleanBase;
                        let n = 2;
                        while (cfg.instances.some((i) => i.name.toLowerCase() === finalName.toLowerCase())) {
                          finalName = `${cleanBase} ${n++}`;
                        }
                        const mc = String(manifest.minecraft?.version || newInstVer);
                        const primaryLoader = (manifest.minecraft?.modLoaders || []).find((m: any) => m.primary) || (manifest.minecraft?.modLoaders || [])[0];
                        const lid = String(primaryLoader?.id || '').toLowerCase();
                        let ldr: InstanceLoader = 'Vanilla';
                        if (lid.startsWith('fabric')) ldr = 'Fabric';
                        else if (lid.startsWith('neoforge')) ldr = 'NeoForge';
                        else if (lid.startsWith('forge')) ldr = 'Forge';
                        else if (lid.startsWith('quilt')) ldr = 'Quilt';
                        const fileCount = Array.isArray(manifest.files) ? manifest.files.length : 0;
                        updateCfg((prev) => ({
                          ...prev,
                          instances: [
                            ...prev.instances,
                            {
                              name: finalName,
                              version: buildVersionIdForLoader(mc, ldr),
                              mc_version: mc,
                              loader: ldr,
                              ram: 6,
                              dir: `~/.neoncraft/instances/${finalName}`,
                              bgDataUrl: DEFAULT_INSTANCE_BG,
                              description: `CurseForge modpack (${manifest.version || '1.0'}, ${fileCount} mod files)`,
                              mods: [],
                              resourcepacks: [],
                              shaderpacks: [],
                              worlds: [],
                            },
                          ],
                          selected: finalName,
                        }));
                        setInstStatus(`Imported CurseForge '${finalName}' (${mc}, ${ldr}, ${fileCount} files)!`);
                        appendLog(`Imported CurseForge .zip '${f.name}' -> '${finalName}' (${mc}, ${ldr}, ${fileCount} files)`);
                      } catch (err: any) {
                        setInstStatus(`Could not parse CurseForge .zip: ${err?.message || 'invalid zip'}`);
                      }
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => localFolderInputRef.current?.click()}
                  className="mt-2 h-9 w-full min-w-0 rounded-xl text-xs text-white flex items-center justify-center gap-1.5 cursor-pointer shrink-0 border border-white/10 hover:opacity-90"
                  style={{ background: theme.panel2 }}
                >
                  <FolderAdd size={15} color={theme.accent} variant="Linear" />
                  <span>Import local folder</span>
                </button>
                <input
                  ref={localFolderInputRef}
                  type="file"
                  {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const files = e.target.files;
                    if (!files || files.length === 0) {
                      setInstStatus('Selected folder is empty or no files could be read.');
                      e.target.value = '';
                      return;
                    }
                    setInstStatus('Inspecting local instance folder...');
                    try {
                      const info = await inspectLocalFileList(files);
                      const isDupName = cfg.instances.some(
                        (i) => i.name.toLowerCase() === info.suggestedName.toLowerCase()
                      );
                      if (!info.needsPrompt && !isDupName) {
                        const launchId = buildVersionIdForLoader(
                          info.mcVersion,
                          info.loader,
                          info.loaderVersion || ''
                        );
                        updateCfg((prev) => ({
                          ...prev,
                          instances: [
                            ...prev.instances,
                            {
                              name: info.suggestedName,
                              version: launchId,
                              mc_version: info.mcVersion,
                              loader: info.loader,
                              ram: info.suggestedRam,
                              dir: info.gameDir,
                              iconDataUrl: info.suggestedIconUrl,
                              bgDataUrl: DEFAULT_INSTANCE_BG,
                              description: info.suggestedDesc,
                              importedFromLocal: true,
                              localSource: info.detectedSource,
                              importedPath: info.folderPath || info.gameDir,
                              mods: info.mods,
                              resourcepacks: [],
                              shaderpacks: [],
                              worlds: info.worlds,
                            },
                          ],
                          selected: info.suggestedName,
                        }));
                        setInstStatus(
                          `Auto-imported '${info.suggestedName}' (${info.mcVersion}, ${info.loader}) from ${info.detectedSource}!`
                        );
                        appendLog(
                          `Auto-imported local folder '${info.gameDir}' as '${info.suggestedName}' (${info.mcVersion}, ${info.loader}, ${info.mods.length} mods, ${info.worlds.length} worlds).`
                        );
                      } else {
                        const withConflictWarning = isDupName
                          ? {
                              ...info,
                              needsPrompt: true,
                              warnings: [
                                ...info.warnings,
                                `An instance named '${info.suggestedName}' already exists — choose a unique name below.`,
                              ],
                            }
                          : info;
                        setLocalInspection(withConflictWarning);
                        setInstStatus(
                          `Inspected '${info.folderName}' (${info.counts.mods} mods, ${info.counts.worlds} worlds) — verify missing details.`
                        );
                      }
                    } catch (err: any) {
                      setInstStatus(`Could not inspect folder: ${err?.message || 'unknown error'}`);
                    }
                    e.target.value = '';
                  }}
                />

                <div className="mt-3 text-[11px]" style={{ color: theme.dim }}>{instStatus}</div>
                </div>
              </div>
            </div>
          )}

          {/* ---------- SERVERS TAB ---------- */}
          {page === 'Servers' && (
            <div className="flex-1 min-h-0 rounded-2xl p-4 flex flex-col font-mono-ui" style={{ background: theme.panel }}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-2xl font-bold" style={{ color: theme.accent }}>Servers</h2>
                <button
                  onClick={pingAllServers}
                  className="h-8 px-3.5 rounded-xl text-xs text-white cursor-pointer inline-flex items-center gap-1.5"
                  style={{ background: theme.panel2 }}
                >
                  <Refresh2 size={14} color="currentColor" variant="Linear" />
                  <span>Refresh all</span>
                </button>
              </div>

              <div className="rounded-xl p-3 flex flex-wrap gap-2 mb-2.5" style={{ background: theme.panel2 }}>
                <input
                  type="text"
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                  placeholder="Server name"
                  className="flex-1 min-w-[160px] h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                  style={{ background: theme.bg, borderColor: theme.accent }}
                />
                <input
                  type="text"
                  value={srvAddr}
                  onChange={(e) => setSrvAddr(e.target.value)}
                  placeholder="address  (e.g. play.example.com:25565)"
                  className="flex-1 min-w-[200px] h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                  style={{ background: theme.bg, borderColor: theme.accent }}
                />
                <button
                  onClick={() => {
                    if (!srvName.trim() || !srvAddr.trim()) return;
                    updateCfg((prev) => ({
                      ...prev,
                      servers: [...prev.servers, { name: srvName.trim(), address: srvAddr.trim() }],
                    }));
                    setSrvName('');
                    setSrvAddr('');
                  }}
                  className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  style={{ background: theme.accent, color: '#04130f' }}
                >
                  <Add size={16} color="currentColor" variant="Linear" />
                  <span>Add</span>
                </button>
              </div>

              {(cfg.recent_servers?.length || 0) > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap mb-2.5">
                  <span className="text-[11px] font-bold" style={{ color: theme.dim }}>RECENT:</span>
                  {cfg.recent_servers!.map((rs) => (
                    <button
                      key={rs.address}
                      onClick={() => handleLaunchGame(rs.address, rs.name)}
                      className="h-6 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1 border border-white/10 hover:opacity-90"
                      style={{ background: theme.panel2 }}
                      title={`Quick join ${rs.address}`}
                    >
                      <Play size={10} color={theme.accent} variant="Bold" />
                      <span>{rs.name || rs.address}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-y-auto space-y-2">
                {cfg.servers.map((srv, idx) => {
                  const st = srvStatusMap[srv.address];
                  return (
                    <div
                      key={`${srv.address}-${idx}`}
                      className="rounded-xl p-3 flex items-center justify-between gap-3"
                      style={{ background: theme.panel2 }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0"
                          style={{ background: theme.bg, color: theme.accent }}
                        >
                          <Driver size={22} color="currentColor" variant="Linear" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white flex items-center gap-2 truncate">
                            <span className="truncate">{srv.name}</span>
                            {typeof st?.latencyMs === 'number' && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0"
                                style={{
                                  background: st.latencyMs < 100 ? 'rgba(0,255,200,0.14)' : 'rgba(255,210,77,0.14)',
                                  color: st.latencyMs < 100 ? '#00ffc8' : '#ffd24d',
                                }}
                              >
                                {st.latencyMs} ms
                              </span>
                            )}
                          </div>
                          <div
                            className="text-[11px] truncate"
                            style={{
                              color: st?.online === true ? theme.accent : st?.online === false ? '#ff6b6b' : theme.dim,
                            }}
                          >
                            {st ? st.text : `${srv.address}   •   checking...`}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={() => handleLaunchGame(srv.address, srv.name)}
                          className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                          style={{ background: theme.accent, color: '#04130f' }}
                        >
                          <Play size={12} color="currentColor" variant="Bold" />
                          <span>Join</span>
                        </button>
                        <button
                          onClick={() =>
                            updateCfg((prev) => ({
                              ...prev,
                              servers: prev.servers.filter((_, i) => i !== idx),
                            }))
                          }
                          className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1"
                          style={{ background: theme.panel }}
                        >
                          <Trash size={12} color="currentColor" variant="Linear" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px]" style={{ color: theme.dim }}>
                Join launches the selected instance with auto-connect flags (--quickPlayMultiplayer / legacy --server).
              </p>
            </div>
          )}

          {/* ---------- MODS & CONTENT TAB ---------- */}
          {page === 'Mods' && (
            <div className="flex-1 min-h-0 rounded-2xl p-4 flex flex-col font-mono-ui" style={{ background: theme.panel }}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div>
                  <h2 className="text-2xl font-bold" style={{ color: theme.accent }}>Mods &amp; Content</h2>
                  <div className="text-[11px]" style={{ color: theme.dim }}>
                    Instance: {currentInst.name}  ({currentInst.mc_version}, {currentInst.loader})
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={loaderSwitchTarget}
                    onChange={(e) => setLoaderSwitchTarget(e.target.value as InstanceLoader)}
                    className="h-8 rounded-lg px-2.5 text-[11px] text-white border border-white/15 outline-none"
                    style={{ background: theme.bg }}
                  >
                    <option value="Vanilla">Vanilla</option>
                    <option value="Fabric">Fabric</option>
                    <option value="Quilt">Quilt</option>
                    <option value="Forge">Forge</option>
                    <option value="NeoForge">NeoForge</option>
                  </select>
                  <button
                    onClick={() => switchInstanceLoader(loaderSwitchTarget)}
                    className="h-8 px-3 rounded-lg text-[11px] text-white cursor-pointer border border-white/10"
                    style={{ background: theme.panel2 }}
                  >
                    Switch Loader
                  </button>
                </div>
              </div>

              <div className="inline-flex gap-1 p-1 rounded-xl self-start mb-3" style={{ background: theme.bg }}>
                {(['Installed', 'Browse Content'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setModsSubtab(tab)}
                    className="h-8 px-4 rounded-lg text-xs font-bold cursor-pointer"
                    style={{
                      background: modsSubtab === tab ? theme.panel3 : theme.panel2,
                      color: modsSubtab === tab ? theme.accent : '#ffffff',
                    }}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {modsSubtab === 'Installed' ? (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="inline-flex gap-1 p-1 rounded-xl" style={{ background: theme.bg }}>
                      {([
                        { id: 'mods', label: `Mods (${currentInst.mods.length})` },
                        { id: 'resourcepacks', label: `Resource Packs (${(currentInst.resourcepacks || []).length})` },
                        { id: 'shaderpacks', label: `Shaders (${(currentInst.shaderpacks || []).length})` },
                      ] as const).map((k) => (
                        <button
                          key={k.id}
                          onClick={() => setInstalledKind(k.id)}
                          className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer"
                          style={{
                            background: installedKind === k.id ? theme.panel3 : 'transparent',
                            color: installedKind === k.id ? theme.accent : theme.dim,
                          }}
                        >
                          {k.label}
                        </button>
                      ))}
                    </div>

                    {installedKind !== 'mods' && (
                      <label
                        className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10"
                        style={{ background: theme.panel2 }}
                      >
                        <ImportIcon size={13} color={theme.accent} variant="Linear" />
                        <span>Add {installedKind === 'shaderpacks' ? 'shader' : 'pack'} (.zip)</span>
                        <input
                          type="file"
                          accept=".zip"
                          multiple
                          className="hidden"
                          onChange={async (e) => {
                            const files = Array.from(e.target.files || []);
                            e.target.value = '';
                            if (!files.length) return;
                            const added: ContentPackEntry[] = [];
                            for (const file of files) {
                              const meta = installedKind === 'resourcepacks' ? await readPackArchiveMeta(file) : { iconDataUrl: '', description: '' };
                              added.push({
                                filename: file.name,
                                name: file.name.replace(/\.zip$/i, ''),
                                enabled: true,
                                sizeKb: Math.max(1, Math.round(file.size / 1024)),
                                iconDataUrl: meta.iconDataUrl,
                                description: meta.description,
                              });
                            }
                            updateCfg((prev) => ({
                              ...prev,
                              instances: prev.instances.map((i) => {
                                if (i.name !== prev.selected) return i;
                                const cur = i[installedKind] || [];
                                const merged = [...cur];
                                for (const item of added) {
                                  if (!merged.some((x) => x.filename === item.filename)) merged.push(item);
                                }
                                return { ...i, [installedKind]: merged };
                              }),
                            }));
                          }}
                        />
                      </label>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-2">
                    {installedKind === 'mods' ? (
                      currentInst.mods.length === 0 ? (
                        <div className="text-center py-8 text-xs" style={{ color: theme.dim }}>
                          No mods installed in this instance. Switch to Browse Content to add mods.
                        </div>
                      ) : (
                        currentInst.mods.map((m) => (
                          <div
                            key={m.filename}
                            className="rounded-xl p-3 flex items-center gap-3"
                            style={{ background: theme.panel2 }}
                          >
                            <input
                              type="checkbox"
                              checked={m.enabled}
                              onChange={() =>
                                updateCfg((prev) => ({
                                  ...prev,
                                  instances: prev.instances.map((i) =>
                                    i.name === prev.selected
                                      ? {
                                          ...i,
                                          mods: i.mods.map((x) =>
                                            x.filename === m.filename ? { ...x, enabled: !x.enabled } : x
                                          ),
                                        }
                                      : i
                                  ),
                                }))
                              }
                              style={{ accentColor: theme.accent }}
                            />
                            <div className="flex-1 text-xs truncate" style={{ color: m.enabled ? '#fff' : theme.dim }}>
                              {m.name} {!m.enabled && <span className="text-[10px]">(.disabled)</span>}
                            </div>
                            <span className="text-[11px]" style={{ color: theme.dim }}>{m.sizeKb} KB</span>
                            <button
                              onClick={() =>
                                updateCfg((prev) => ({
                                  ...prev,
                                  instances: prev.instances.map((i) =>
                                    i.name === prev.selected
                                      ? { ...i, mods: i.mods.filter((x) => x.filename !== m.filename) }
                                      : i
                                  ),
                                }))
                              }
                              className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1"
                              style={{ background: theme.panel }}
                            >
                              <Trash size={12} color="currentColor" variant="Linear" />
                              <span>Delete</span>
                            </button>
                          </div>
                        ))
                      )
                    ) : (() => {
                      const packs = currentInst[installedKind] || [];
                      if (packs.length === 0) {
                        return (
                          <div className="text-center py-8 text-xs" style={{ color: theme.dim }}>
                            No {installedKind === 'shaderpacks' ? 'shaders' : 'resource packs'} installed yet. Add a .zip or browse Modrinth/CurseForge.
                          </div>
                        );
                      }
                      return packs.map((p) => (
                        <div
                          key={p.filename}
                          className="rounded-xl p-3 flex items-center gap-3"
                          style={{ background: theme.panel2 }}
                        >
                          <input
                            type="checkbox"
                            checked={p.enabled}
                            onChange={() =>
                              updateCfg((prev) => ({
                                ...prev,
                                instances: prev.instances.map((i) =>
                                  i.name === prev.selected
                                    ? {
                                        ...i,
                                        [installedKind]: (i[installedKind] || []).map((x) =>
                                          x.filename === p.filename ? { ...x, enabled: !x.enabled } : x
                                        ),
                                      }
                                    : i
                                ),
                              }))
                            }
                            style={{ accentColor: theme.accent }}
                          />
                          {p.iconDataUrl ? (
                            <img src={p.iconDataUrl} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/10" />
                          ) : (
                            <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: theme.bg, color: theme.accent }}>
                              <Box1 size={18} color="currentColor" variant="Linear" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-bold truncate" style={{ color: p.enabled ? '#fff' : theme.dim }}>
                              {p.name} {!p.enabled && <span className="text-[10px]">(.disabled)</span>}
                            </div>
                            {p.description && (
                              <div className="text-[10.5px] truncate" style={{ color: theme.dim }}>{p.description}</div>
                            )}
                          </div>
                          <span className="text-[11px] shrink-0" style={{ color: theme.dim }}>{p.sizeKb} KB</span>
                          <button
                            onClick={() =>
                              updateCfg((prev) => ({
                                ...prev,
                                instances: prev.instances.map((i) =>
                                  i.name === prev.selected
                                    ? { ...i, [installedKind]: (i[installedKind] || []).filter((x) => x.filename !== p.filename) }
                                    : i
                                ),
                              }))
                            }
                            className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1 shrink-0"
                            style={{ background: theme.panel }}
                          >
                            <Trash size={12} color="currentColor" variant="Linear" />
                            <span>Delete</span>
                          </button>
                        </div>
                      ));
                    })()}
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <div className="inline-flex gap-1 p-1 rounded-xl" style={{ background: theme.bg }}>
                      {([
                        { id: 'modrinth', label: 'Modrinth' },
                        { id: 'curseforge', label: 'CurseForge' },
                      ] as const).map((p) => (
                        <button
                          key={p.id}
                          onClick={() => {
                            setContentProvider(p.id);
                            setMrOffset(0);
                            setMrLoadedKey(null);
                          }}
                          className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer"
                          style={{
                            background: contentProvider === p.id ? theme.panel3 : 'transparent',
                            color: contentProvider === p.id ? theme.accent : theme.dim,
                          }}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <select
                      value={contentType}
                      onChange={(e) => {
                        const nextType = e.target.value as 'mod' | 'modpack' | 'resourcepack' | 'shader';
                        setContentType(nextType);
                        if (nextType === 'modpack') {
                          setBrowseMcMode('All');
                          setBrowseMcExplicit(false);
                          setBrowseLoader('All');
                          setBrowseLoaderExplicit(false);
                        } else {
                          setBrowseMcMode('instance');
                          setBrowseMcExplicit(true);
                          const instLoader =
                            currentInst.loader === 'Fabric' ||
                            currentInst.loader === 'Forge' ||
                            currentInst.loader === 'NeoForge' ||
                            currentInst.loader === 'Quilt'
                              ? currentInst.loader
                              : 'All';
                          setBrowseLoader(instLoader);
                          setBrowseLoaderExplicit(instLoader !== 'All');
                        }
                        setMrOffset(0);
                        setMrLoadedKey(null);
                      }}
                      className="h-9 rounded-xl px-2.5 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                    >
                      <option value="mod">Mods</option>
                      <option value="modpack">Modpacks</option>
                      <option value="resourcepack">Resource Packs</option>
                      <option value="shader">Shaders</option>
                    </select>
                    <select
                      value={browseMcMode}
                      onChange={(e) => {
                        const nextMode = e.target.value as 'All' | 'instance';
                        setBrowseMcMode(nextMode);
                        setBrowseMcExplicit(nextMode === 'instance');
                        setMrOffset(0);
                        setMrLoadedKey(null);
                      }}
                      className="h-9 rounded-xl px-2.5 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                      title="Filter search results by Minecraft version"
                    >
                      <option value="All">All Versions</option>
                      <option value="instance">MC {currentInst.mc_version}</option>
                    </select>
                    <select
                      value={browseLoader}
                      onChange={(e) => {
                        const nextLoader = e.target.value as 'All' | 'Fabric' | 'Forge' | 'NeoForge' | 'Quilt';
                        setBrowseLoader(nextLoader);
                        setBrowseLoaderExplicit(nextLoader !== 'All');
                        setMrOffset(0);
                        setMrLoadedKey(null);
                      }}
                      className="h-9 rounded-xl px-2.5 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                      title="Filter search results by mod loader"
                    >
                      <option value="All">All Loaders</option>
                      <option value="Fabric">Fabric</option>
                      <option value="Forge">Forge</option>
                      <option value="NeoForge">NeoForge</option>
                      <option value="Quilt">Quilt</option>
                    </select>
                    <input
                      type="text"
                      value={mrQuery}
                      onChange={(e) => setMrQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && searchContent(false)}
                      placeholder={
                        contentType === 'modpack'
                          ? 'Search modpacks (All the Mods 10, RLCraft...)'
                          : 'Search (sodium, iris, cobblemon...)'
                      }
                      className="flex-1 min-w-[170px] h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                    />
                    <button
                      onClick={() => searchContent(false)}
                      className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                      style={{ background: theme.accent, color: '#04130f' }}
                    >
                      <SearchNormal1 size={14} color="currentColor" variant="Linear" />
                      <span>Search</span>
                    </button>
                    <select
                      value={mrSort}
                      onChange={(e) => {
                        setMrSort(e.target.value);
                        setMrOffset(0);
                        setMrLoadedKey(null);
                      }}
                      className="h-9 rounded-xl px-2.5 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                    >
                      <option value="Popular">Popular</option>
                      <option value="Most downloaded">Most downloaded</option>
                      <option value="Newest">Newest</option>
                      <option value="Recently updated">Recently updated</option>
                    </select>
                    {currentInst.loader === 'Fabric' && (
                      <button
                        onClick={() => installModToInstance('Fabric API', 'fabric-api')}
                        className="h-9 px-3 rounded-xl text-xs text-white cursor-pointer inline-flex items-center gap-1.5"
                        style={{ background: theme.panel2 }}
                      >
                        <Flash size={14} color="currentColor" variant="Linear" />
                        <span>Fabric API</span>
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] mb-2" style={{ color: theme.dim }}>{mrStatus}</div>
                  <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                    {mrHits.map((h) => (
                      <div
                        key={`${h.source || contentProvider}-${h.project_id}`}
                        className="rounded-xl p-3 flex items-center justify-between gap-3"
                        style={{ background: theme.panel2 }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {h.icon_url ? (
                            <img src={h.icon_url} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0" />
                          ) : (
                            <div className="w-11 h-11 rounded-lg shrink-0 flex items-center justify-center" style={{ background: theme.bg, color: theme.accent }}>
                              <Box1 size={20} color="currentColor" variant="Linear" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate" style={{ color: theme.accent }}>
                              {h.title} <span className="text-xs font-normal" style={{ color: theme.dim }}>by {h.author}</span>
                            </div>
                            <div className="text-[11px] truncate" style={{ color: theme.dim }}>
                              {h.description}
                            </div>
                            <div className="text-[10px]" style={{ color: theme.dim }}>
                              {Number(h.downloads || 0).toLocaleString()} downloads • {h.source === 'curseforge' ? 'CurseForge' : 'Modrinth'}
                              {h.mcVersion ? ` • ${h.mcVersion}` : ''}
                              {h.loader ? ` • ${h.loader}` : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => installContentToInstance(h)}
                          className="h-7 px-3 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                          style={{ background: theme.accent, color: '#04130f' }}
                        >
                          <DocumentDownload size={13} color="currentColor" variant="Linear" />
                          <span>{contentType === 'modpack' ? 'Create' : 'Download'}</span>
                        </button>
                      </div>
                    ))}
                    {mrOffset < mrTotal && (
                      <button
                        onClick={() => searchContent(true)}
                        className="w-full h-9 rounded-xl text-xs text-white cursor-pointer"
                        style={{ background: theme.panel2 }}
                      >
                        Load more ({(mrTotal - mrOffset).toLocaleString()} left)
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------- SHADERS TAB ---------- */}
          {page === 'Shaders' && (
            <div className="flex-1 min-h-0 rounded-2xl p-4 flex flex-col font-mono-ui" style={{ background: theme.panel }}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-2xl font-bold" style={{ color: theme.accent }}>Shaders</h2>
                  <div className="text-[11px]" style={{ color: theme.dim }}>
                    Curated shaderpacks &amp; Modrinth library · Global, Chinese &amp; Japanese picks
                  </div>
                </div>
                <select
                  value={shaderTargetInst.name}
                  onChange={(e) => {
                    setShaderTargetName(e.target.value);
                    setShaderMrLoadedKey(null);
                  }}
                  className="h-8 rounded-lg px-2.5 text-[11px] text-white border border-white/15 outline-none"
                  style={{ background: theme.bg }}
                  title="Target instance for shader installation"
                >
                  {cfg.instances.map((inst) => (
                    <option key={inst.name} value={inst.name}>
                      {inst.name} ({inst.mc_version} · {inst.loader})
                    </option>
                  ))}
                </select>
              </div>

              {/* Subtabs */}
              <div className="inline-flex gap-1 p-1 rounded-xl self-start mb-2.5" style={{ background: theme.bg }}>
                {(['Curated Picks', 'Browse Modrinth', 'Installed'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setShaderSubtab(tab)}
                    className="h-8 px-4 rounded-lg text-xs font-bold cursor-pointer"
                    style={{
                      background: shaderSubtab === tab ? theme.panel3 : theme.panel2,
                      color: shaderSubtab === tab ? theme.accent : '#ffffff',
                    }}
                  >
                    {tab === 'Installed' ? `Installed (${(shaderTargetInst.shaderpacks || []).length})` : tab}
                  </button>
                ))}
              </div>

              {shaderSubtab === 'Curated Picks' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <input
                      type="text"
                      value={shaderCuratedQuery}
                      onChange={(e) => setShaderCuratedQuery(e.target.value)}
                      placeholder="Search shaders (BSL, Complementary, SEUS, Iteration, Pastel...)"
                      className="flex-1 min-w-[200px] h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                    />
                    <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl" style={{ background: theme.bg }}>
                      {([
                        { id: 'all', label: 'All' },
                        { id: 'low', label: 'Low-End PC' },
                        { id: 'midhigh', label: 'Mid / High-End' },
                        { id: 'asian', label: 'Chinese & Japanese' },
                      ] as const).map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setShaderFilter(t.id)}
                          className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer"
                          style={{
                            background: shaderFilter === t.id ? theme.panel3 : 'transparent',
                            color: shaderFilter === t.id ? theme.accent : theme.dim,
                          }}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="text-[11px]" style={{ color: theme.dim }}>
                      {shaderStatus ||
                        (filteredCuratedShaders.length > 0
                          ? `Showing ${filteredCuratedShaders.length} curated shader${filteredCuratedShaders.length === 1 ? '' : 's'}.`
                          : shaderFallbackState.loading
                            ? `No curated match — searching Modrinth shaders for '${shaderCuratedQuery.trim()}'...`
                            : shaderFallbackState.hits.length > 0
                              ? `No curated match — showing ${shaderFallbackState.hits.length} Modrinth shaders for '${shaderCuratedQuery.trim()}'.`
                              : 'No shaders match your filter.')}
                    </div>
                    {(shaderFilter !== 'all' || shaderCuratedQuery.trim() !== '') && (
                      <button
                        onClick={resetCuratedShaderFilters}
                        className="h-7 px-2.5 rounded-lg text-[11px] font-bold text-white border border-white/15 cursor-pointer"
                        style={{ background: theme.panel2 }}
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-4">
                    {filteredCuratedShaders.length > 0 ? (
                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 pb-2">
                        {filteredCuratedShaders.map((item) => {
                          const live = curatedEnrichment[item.projectId];
                          const iconUrl = live?.icon_url || item.icon_url || '';
                          const installed = (shaderTargetInst.shaderpacks || []).some(
                            (pk) =>
                              pk.name.toLowerCase().includes(item.title.toLowerCase().slice(0, 8)) ||
                              pk.filename.toLowerCase().includes(item.slug.toLowerCase().slice(0, 8))
                          );
                          const initials = item.title.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
                          return (
                            <div
                              key={item.id}
                              className="rounded-xl p-3.5 flex items-start sm:items-center justify-between gap-3 border border-white/5"
                              style={{ background: theme.panel2 }}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {iconUrl ? (
                                  <img src={iconUrl} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0 bg-black/30" />
                                ) : (
                                  <div
                                    className="w-12 h-12 rounded-lg shrink-0 flex items-center justify-center text-sm font-bold"
                                    style={{ background: theme.bg, color: theme.accent }}
                                  >
                                    {initials}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-bold text-white truncate">{item.title}</span>
                                    {installed && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                                        Installed
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] mt-0.5 tabular-nums truncate" style={{ color: theme.dim }}>
                                    {item.author} · {item.region} · {item.style} · {HARDWARE_TIERS[item.tier].shortLabel} ·{' '}
                                    {item.loaders.map((l) => (l === 'optifine' ? 'OptiFine' : l[0].toUpperCase() + l.slice(1))).join(' / ')}
                                    {live?.downloads ? ` · ${live.downloads.toLocaleString()} downloads` : ''}
                                  </div>
                                  <div className="text-[11px] text-white/80 mt-1 leading-snug line-clamp-2">{item.description}</div>
                                </div>
                              </div>
                              <button
                                onClick={() => installShaderToTarget({ ...item, icon_url: iconUrl })}
                                className="h-8 px-3 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                                style={
                                  item.installMode === 'external' || installed
                                    ? { background: theme.panel, color: '#ffffff' }
                                    : { background: theme.accent, color: '#04130f' }
                                }
                              >
                                {item.installMode === 'external' ? (
                                  <>
                                    <ExportSquare size={13} color="currentColor" variant="Linear" />
                                    <span>Official Site</span>
                                  </>
                                ) : (
                                  <>
                                    <DocumentDownload size={13} color="currentColor" variant="Linear" />
                                    <span>{installed ? 'Installed' : 'Install'}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : shaderFallbackState.loading ? (
                      <div className="text-center py-10 text-xs" style={{ color: theme.dim }}>
                        Searching Modrinth shaders for &quot;{shaderCuratedQuery.trim()}&quot;...
                      </div>
                    ) : shaderFallbackState.hits.length > 0 ? (
                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 pb-2">
                        {shaderFallbackState.hits.map((h) => {
                          const sTier = inferShaderTierFromCategories(h.categories, h.title, h.description);
                          const installed = (shaderTargetInst.shaderpacks || []).some(
                            (pk) => pk.name.toLowerCase() === h.title.toLowerCase()
                          );
                          return (
                            <div
                              key={h.project_id}
                              className="rounded-xl p-3 flex items-center justify-between gap-3 border border-white/5"
                              style={{ background: theme.panel2 }}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {h.icon_url ? (
                                  <img src={h.icon_url} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0" />
                                ) : (
                                  <div
                                    className="w-12 h-12 rounded-lg shrink-0 flex items-center justify-center"
                                    style={{ background: theme.bg, color: theme.accent }}
                                  >
                                    <Magicpen size={20} color="currentColor" variant="Linear" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-bold text-white truncate">{h.title}</span>
                                    {installed && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                                        Installed
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] tabular-nums" style={{ color: theme.dim }}>
                                    {h.author} · {HARDWARE_TIERS[sTier].shortLabel} · {Number(h.downloads || 0).toLocaleString()} downloads
                                  </div>
                                  <div className="text-[11px] text-white/80 mt-0.5 truncate">{h.description}</div>
                                </div>
                              </div>
                              <button
                                onClick={() =>
                                  installShaderToTarget({
                                    title: h.title,
                                    projectId: h.project_id,
                                    slug: h.slug,
                                    icon_url: h.icon_url,
                                    description: h.description,
                                    installMode: 'modrinth',
                                  })
                                }
                                className="h-8 px-3 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                                style={
                                  installed
                                    ? { background: theme.panel, color: '#ffffff' }
                                    : { background: theme.accent, color: '#04130f' }
                                }
                              >
                                <DocumentDownload size={13} color="currentColor" variant="Linear" />
                                <span>{installed ? 'Installed' : 'Install'}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-3 py-10 text-xs" style={{ color: theme.dim }}>
                        <div>No shaders match &quot;{shaderCuratedQuery.trim() || shaderFilter}&quot;.</div>
                        <button
                          onClick={resetCuratedShaderFilters}
                          className="h-8 px-4 rounded-lg text-xs font-bold cursor-pointer"
                          style={{ background: theme.accent, color: '#04130f' }}
                        >
                          Reset Filters
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {shaderSubtab === 'Browse Modrinth' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <input
                      type="text"
                      value={shaderMrQuery}
                      onChange={(e) => setShaderMrQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && searchModrinthShaders(false)}
                      placeholder="Search Modrinth shaders (Complementary, Photon, Rethinking Voxels, Anime...)"
                      className="flex-1 min-w-[200px] h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                    />
                    <button
                      onClick={() => searchModrinthShaders(false)}
                      className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                      style={{ background: theme.accent, color: '#04130f' }}
                    >
                      <SearchNormal1 size={14} color="currentColor" variant="Linear" />
                      <span>Search</span>
                    </button>
                    <select
                      value={shaderMrMcMode}
                      onChange={(e) => setShaderMrMcMode(e.target.value as 'instance' | 'All')}
                      className="h-9 rounded-xl px-2.5 text-xs text-white border border-white/15 outline-none"
                      style={{ background: theme.bg }}
                    >
                      <option value="instance">Instance ({shaderTargetInst.mc_version})</option>
                      <option value="All">All Versions</option>
                    </select>
                    <select
                      value={shaderMrLoader}
                      onChange={(e) => setShaderMrLoader(e.target.value as '' | 'iris' | 'oculus' | 'optifine')}
                      className="h-9 rounded-xl px-2.5 text-xs text-white border border-white/15 outline-none"
                      style={{ background: theme.bg }}
                    >
                      <option value="">All Loaders</option>
                      <option value="iris">Iris</option>
                      <option value="oculus">Oculus</option>
                      <option value="optifine">OptiFine</option>
                    </select>
                    <select
                      value={shaderMrSort}
                      onChange={(e) => setShaderMrSort(e.target.value)}
                      className="h-9 rounded-xl px-2.5 text-xs text-white border border-white/15 outline-none"
                      style={{ background: theme.bg }}
                    >
                      <option value="Popular">Popular</option>
                      <option value="Most downloaded">Most downloaded</option>
                      <option value="Newest">Newest</option>
                      <option value="Recently updated">Recently updated</option>
                    </select>
                  </div>
                  <div className="text-[11px] mb-2" style={{ color: theme.dim }}>{shaderMrStatus}</div>
                  <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-4">
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 pb-2">
                      {shaderMrHits.map((h) => {
                        const sTier = inferShaderTierFromCategories(h.categories, h.title, h.description);
                        const installed = (shaderTargetInst.shaderpacks || []).some(
                          (pk) => pk.name.toLowerCase() === h.title.toLowerCase()
                        );
                        return (
                          <div
                            key={h.project_id}
                            className="rounded-xl p-3 flex items-center justify-between gap-3 border border-white/5"
                            style={{ background: theme.panel2 }}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {h.icon_url ? (
                                <img src={h.icon_url} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0" />
                              ) : (
                                <div
                                  className="w-12 h-12 rounded-lg shrink-0 flex items-center justify-center"
                                  style={{ background: theme.bg, color: theme.accent }}
                                >
                                  <Magicpen size={20} color="currentColor" variant="Linear" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-bold text-white truncate">{h.title}</span>
                                  {installed && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                                      Installed
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] tabular-nums" style={{ color: theme.dim }}>
                                  {h.author} · {HARDWARE_TIERS[sTier].shortLabel} · {Number(h.downloads || 0).toLocaleString()} downloads
                                </div>
                                <div className="text-[11px] text-white/80 mt-0.5 truncate">{h.description}</div>
                              </div>
                            </div>
                            <button
                              onClick={() =>
                                installShaderToTarget({
                                  title: h.title,
                                  projectId: h.project_id,
                                  slug: h.slug,
                                  icon_url: h.icon_url,
                                  description: h.description,
                                  installMode: 'modrinth',
                                })
                              }
                              className="h-8 px-3 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                              style={
                                installed
                                  ? { background: theme.panel, color: '#ffffff' }
                                  : { background: theme.accent, color: '#04130f' }
                              }
                            >
                              <DocumentDownload size={13} color="currentColor" variant="Linear" />
                              <span>{installed ? 'Installed' : 'Install'}</span>
                            </button>
                          </div>
                        );
                      })}
                      {shaderMrOffset < shaderMrTotal && (
                        <button
                          onClick={() => searchModrinthShaders(true)}
                          className="xl:col-span-2 w-full h-9 rounded-xl text-xs text-white cursor-pointer"
                          style={{ background: theme.panel2 }}
                        >
                          Load more ({(shaderMrTotal - shaderMrOffset).toLocaleString()} left)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {shaderSubtab === 'Installed' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="text-[11px]" style={{ color: theme.dim }}>
                      {(shaderTargetInst.shaderpacks || []).length} shader pack(s) in '{shaderTargetInst.name}'/shaderpacks
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const targetDir = `${shaderTargetInst.dir}/shaderpacks`;
                          const res = await openFolderBridge(targetDir);
                          if (!res.ok && res.error) setShaderStatus(res.error);
                        }}
                        className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10"
                        style={{ background: theme.panel2 }}
                      >
                        <FolderOpen size={13} color={theme.accent} variant="Linear" />
                        <span>Open Folder</span>
                      </button>
                      <label
                        className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10"
                        style={{ background: theme.panel2 }}
                      >
                        <ImportIcon size={13} color={theme.accent} variant="Linear" />
                        <span>Add shader (.zip)</span>
                        <input
                          type="file"
                          accept=".zip"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            const files = Array.from(e.target.files || []);
                            e.target.value = '';
                            if (!files.length) return;
                            const added: ContentPackEntry[] = files.map((file) => ({
                              filename: file.name,
                              name: file.name.replace(/\.zip$/i, ''),
                              enabled: true,
                              sizeKb: Math.max(1, Math.round(file.size / 1024)),
                            }));
                            updateCfg((prev) => ({
                              ...prev,
                              instances: prev.instances.map((i) => {
                                if (i.name !== shaderTargetInst.name) return i;
                                const cur = i.shaderpacks || [];
                                const merged = [...cur];
                                for (const item of added) {
                                  if (!merged.some((x) => x.filename === item.filename)) merged.push(item);
                                }
                                return { ...i, shaderpacks: merged };
                              }),
                            }));
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1 pb-4">
                    {(shaderTargetInst.shaderpacks || []).length === 0 ? (
                      <div className="text-center py-8 text-xs" style={{ color: theme.dim }}>
                        No shader packs installed in '{shaderTargetInst.name}' yet. Pick one from Curated Picks or Browse Modrinth.
                      </div>
                    ) : (
                      (shaderTargetInst.shaderpacks || []).map((pk) => (
                        <div
                          key={pk.filename}
                          className="rounded-xl p-3 flex items-center gap-3"
                          style={{ background: theme.panel2 }}
                        >
                          <input
                            type="checkbox"
                            checked={pk.enabled}
                            onChange={() =>
                              updateCfg((prev) => ({
                                ...prev,
                                instances: prev.instances.map((i) =>
                                  i.name === shaderTargetInst.name
                                    ? {
                                        ...i,
                                        shaderpacks: (i.shaderpacks || []).map((x) =>
                                          x.filename === pk.filename ? { ...x, enabled: !x.enabled } : x
                                        ),
                                      }
                                    : i
                                ),
                              }))
                            }
                            style={{ accentColor: theme.accent, width: 16, height: 16 }}
                          />
                          <div
                            className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center"
                            style={{ background: theme.bg, color: theme.accent }}
                          >
                            <Magicpen size={18} color="currentColor" variant="Linear" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-bold truncate" style={{ color: pk.enabled ? '#ffffff' : theme.dim }}>
                              {pk.name}
                            </div>
                            <div className="text-[10.5px] truncate tabular-nums" style={{ color: theme.dim }}>
                              {pk.filename} · {pk.sizeKb.toLocaleString()} KB · {pk.enabled ? 'Enabled' : 'Disabled'}
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              updateCfg((prev) => ({
                                ...prev,
                                instances: prev.instances.map((i) =>
                                  i.name === shaderTargetInst.name
                                    ? { ...i, shaderpacks: (i.shaderpacks || []).filter((x) => x.filename !== pk.filename) }
                                    : i
                                ),
                              }))
                            }
                            className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1 shrink-0"
                            style={{ background: theme.panel }}
                          >
                            <Trash size={12} color="currentColor" variant="Linear" />
                            <span>Delete</span>
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------- SKINS TAB ---------- */}
          {page === 'Skins' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-5 gap-3.5 font-mono-ui">
              <div className="lg:col-span-3 rounded-2xl p-4 flex flex-col min-h-0" style={{ background: theme.panel }}>
                <h2 className="text-2xl font-bold mb-2" style={{ color: theme.accent }}>Skins</h2>
                <div className="inline-flex gap-1 p-1 rounded-xl self-start mb-3" style={{ background: theme.bg }}>
                  {(['My skins', 'Browse'] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setSkinsSubtab(tab)}
                      className="h-8 px-4 rounded-lg text-xs font-bold cursor-pointer"
                      style={{
                        background: skinsSubtab === tab ? theme.panel3 : theme.panel2,
                        color: skinsSubtab === tab ? theme.accent : '#ffffff',
                      }}
                    >
                      {tab}
                    </button>
                  ))}
                </div>

                {skinsSubtab === 'My skins' ? (
                  <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1 pb-3">
                    {cfg.skins.length === 0 ? (
                      <div className="text-center py-10 text-xs" style={{ color: theme.dim }}>
                        No skins yet. Import a .png or search skins in the Browse tab.
                      </div>
                    ) : (
                      cfg.skins.map((sk) => {
                        const isActive = sk.dataUrl === cfg.active_skin;
                        return (
                          <div
                            key={sk.name}
                            onClick={() => {
                              setSkinPreviewCustom({ dataUrl: sk.dataUrl, label: `${sk.name} (preview)` });
                            }}
                            className="rounded-xl p-3 flex items-center justify-between gap-3 border cursor-pointer hover:border-white/20"
                            style={{
                              background: theme.panel2,
                              borderColor: isActive ? `${theme.accent}66` : 'rgba(255,255,255,0.04)',
                            }}
                          >
                            <div className="flex items-center gap-3">
                              <SkinFaceThumb src={sk.dataUrl} />
                              <div>
                                <div className="text-sm font-bold flex items-center gap-1.5" style={{ color: isActive ? theme.accent : '#fff' }}>
                                  {isActive && <TickCircle size={14} color={theme.accent} variant="Bold" />}
                                  <span>{sk.name}</span>
                                </div>
                                <div className="text-[11px]" style={{ color: theme.dim }}>
                                  {isActive ? 'active' : 'saved'}
                                </div>
                              </div>
                            </div>
                            <div className="flex gap-1.5">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void installResolvedSkin(sk.name, sk.dataUrl, `saved-${sk.name}`);
                                }}
                                className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                                style={{ background: theme.accent, color: '#04130f' }}
                              >
                                <TickCircle size={12} color="currentColor" variant="Linear" />
                                <span>Use</span>
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateCfg((prev) => ({
                                    ...prev,
                                    skins: prev.skins.filter((x) => x.name !== sk.name),
                                    active_skin: prev.active_skin === sk.dataUrl ? '' : prev.active_skin,
                                  }));
                                  if (skinPreviewCustom?.dataUrl === sk.dataUrl) {
                                    setSkinPreviewCustom(null);
                                  }
                                }}
                                className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1"
                                style={{ background: theme.panel }}
                              >
                                <Trash size={12} color="currentColor" variant="Linear" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 flex flex-col">
                    <div className="flex gap-2 mb-2">
                      <input
                        type="text"
                        value={skinBrowseUser}
                        onChange={(e) => {
                          const next = e.target.value;
                          setSkinBrowseUser(next);
                          if (!next.trim() && skinBrowseResult) {
                            void runBrowseSkinSearch('');
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            void runBrowseSkinSearch(skinBrowseUser);
                          }
                        }}
                        placeholder="Search Minecraft IGN (Dream) or skin keyword (bunny girl)"
                        className="flex-1 min-w-0 h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                        style={{ background: theme.bg, borderColor: theme.accent }}
                      />
                      <button
                        type="button"
                        onClick={() => void runBrowseSkinSearch(skinBrowseUser)}
                        disabled={skinSearchBusy}
                        className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                        style={{ background: theme.accent, color: '#04130f' }}
                      >
                        <SearchNormal1 size={14} color="currentColor" variant="Linear" />
                        <span>{skinSearchBusy ? 'Searching...' : 'Search'}</span>
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-2" style={{ color: theme.dim }}>
                      <span className="truncate">{skinBrowseStatus}</span>
                      {skinBrowseResult && (
                        <button
                          type="button"
                          onClick={() => {
                            setSkinBrowseUser('');
                            void runBrowseSkinSearch('');
                          }}
                          className="h-6 px-2.5 rounded-lg text-[10.5px] font-bold text-white cursor-pointer shrink-0 border border-white/10"
                          style={{ background: theme.panel2 }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1 pb-3">
                      {skinBrowseResult ? (
                        skinSearchBusy ? (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            {Array.from({ length: 6 }).map((_, idx) => (
                              <div
                                key={idx}
                                className="rounded-xl p-2.5 h-[214px] flex flex-col items-center justify-center gap-2 border border-white/[0.04] animate-pulse"
                                style={{ background: theme.panel2 }}
                              >
                                <div className="w-16 h-32 rounded-lg bg-white/5" />
                                <div className="w-20 h-3 rounded bg-white/10" />
                              </div>
                            ))}
                          </div>
                        ) : skinSearchHits.length > 0 ? (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            {skinSearchHits.map((item) => {
                              const itemSrc = item.dataUrl || item.textureUrl;
                              return (
                                <SkinSearchResultCard
                                  key={item.id}
                                  item={item}
                                  theme={theme}
                                  selected={skinPreviewCustom?.dataUrl === itemSrc}
                                  installing={skinInstallingId === item.id}
                                  onPreview={(hit) => {
                                    const src = hit.dataUrl || hit.textureUrl;
                                    setSkinPreviewCustom({ dataUrl: src, label: `${hit.name} (preview)` });
                                    setSkinStatus(`Previewing '${hit.name}'. Click Install & use to apply.`);
                                  }}
                                  onInstall={(hit) => {
                                    const src = hit.dataUrl || hit.textureUrl;
                                    void installResolvedSkin(hit.name, src, hit.id);
                                  }}
                                />
                              );
                            })}
                          </div>
                        ) : (
                          <div
                            className="rounded-xl p-5 text-center border border-white/[0.06]"
                            style={{ background: theme.panel2 }}
                          >
                            <div className="text-xs font-bold text-white">
                              No skins found for &quot;{skinBrowseResult}&quot;
                            </div>
                            <div className="text-[11px] mt-1" style={{ color: theme.dim }}>
                              Try a shorter keyword (e.g. bunny, knight, anime) or an exact Minecraft IGN.
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSkinBrowseUser('');
                                void runBrowseSkinSearch('');
                              }}
                              className="mt-3 h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer"
                              style={{ background: theme.accent, color: '#04130f' }}
                            >
                              Show Curated Presets
                            </button>
                          </div>
                        )
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {GALLERY_PLAYERS.map((nm) => (
                            <SkinGalleryTile
                              key={nm}
                              name={nm}
                              theme={theme}
                              selected={skinPreviewCustom?.label.startsWith(`${nm} (`)}
                              onPreview={(du, lbl) => {
                                setSkinPreviewCustom({ dataUrl: du, label: lbl });
                                setSkinStatus(`Previewing '${nm}'. Click Install & use to apply.`);
                              }}
                              onInstall={(du, name) => {
                                void installResolvedSkin(name, du, `preset-${name}`);
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="mt-2 text-[10.5px]" style={{ color: theme.dim }}>
                  Skins are saved into your active instance&apos;s CustomSkinLoader/LocalSkin/skins folder.
                </div>
              </div>

              <div className="lg:col-span-2 rounded-2xl p-4 flex flex-col min-h-0" style={{ background: theme.panel }}>
                <h3 className="text-lg font-bold text-white">Preview</h3>
                <div className="h-[235px] flex items-center justify-center">
                  {skinPreviewCustom?.dataUrl || cfg.active_skin ? (
                    <SkinBodyCanvas src={skinPreviewCustom?.dataUrl || cfg.active_skin} scale={7} />
                  ) : (
                    <div className="text-center text-xs leading-relaxed" style={{ color: theme.dim }}>
                      Default skin
                      <br />
                      (your username&apos;s
                      <br />
                      online skin)
                    </div>
                  )}
                </div>
                <div className="text-center text-xs min-h-[18px] truncate px-2" style={{ color: theme.accent }}>
                  {skinPreviewCustom?.label || cfg.skins.find((s) => s.dataUrl === cfg.active_skin)?.name || ''}
                </div>

                <label
                  className="mt-2 h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  style={{ background: theme.accent, color: '#04130f' }}
                >
                  <ImportIcon size={15} color="currentColor" variant="Linear" />
                  <span>Import skin (.png)</span>
                  <input
                    type="file"
                    accept="image/png"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportSkinFile(f);
                    }}
                  />
                </label>

                <div className="mt-2 flex gap-2 shrink-0">
                  <input
                    type="text"
                    value={skinUserInput}
                    onChange={(e) => setSkinUserInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleFetchMinotarSkin(skinUserInput);
                    }}
                    placeholder="Player username or keyword"
                    className="flex-1 min-w-0 h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                    style={{ background: theme.bg, borderColor: theme.accent }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleFetchMinotarSkin(skinUserInput)}
                    className="h-9 px-3 rounded-xl text-xs text-white cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                    style={{ background: theme.panel2 }}
                  >
                    <UserSearch size={14} color="currentColor" variant="Linear" />
                    <span>Get skin</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await installModToInstance('CustomSkinLoader', 'customskinloader');
                    setSkinStatus(
                      currentInst.loader === 'Fabric'
                        ? 'CustomSkinLoader + Fabric API queued for this Fabric instance.'
                        : `CustomSkinLoader queued for this ${currentInst.loader} instance.`
                    );
                  }}
                  className="mt-2 h-9 rounded-xl text-xs text-white cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
                  style={{ background: theme.panel2 }}
                >
                  <Magicpen size={14} color="currentColor" variant="Linear" />
                  <span>Install skin support (mod)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateCfg({ active_skin: '' });
                    setSkinPreviewCustom(null);
                    setSkinStatus('Using the default skin.');
                  }}
                  className="mt-2 h-9 rounded-xl text-xs text-white cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
                  style={{ background: theme.panel2 }}
                >
                  <Refresh2 size={14} color="currentColor" variant="Linear" />
                  <span>Use default skin</span>
                </button>
                <div className="mt-2 text-[11px] leading-snug break-words" style={{ color: theme.dim }}>{skinStatus}</div>
              </div>
            </div>
          )}

          {/* ---------- MUSIC TAB ---------- */}
          {page === 'Music' && (
            <MusicTab
              theme={theme}
              cfg={cfg}
              updateCfg={updateCfg}
              musicSubtab={musicSubtab}
              setMusicSubtab={setMusicSubtab}
              musicSearch={musicSearch}
              setMusicSearch={setMusicSearch}
              selectedLibIdx={selectedLibIdx}
              setSelectedLibIdx={setSelectedLibIdx}
              playingTrackIdx={playingTrackIdx}
              musicMode={musicMode}
              musicPlaying={musicPlaying}
              musicPaused={musicPaused}
              trackPos={trackPos}
              trackDur={trackDur}
              ytQuery={ytQuery}
              setYtQuery={setYtQuery}
              ytResults={ytResults}
              ytStatus={ytStatus}
              queue={queue}
              queueIdx={queueIdx}
              playingYtTrack={playingYtTrack}
              activeTrackInfo={activeTrackInfo}
              musicErr={musicErr}
              playLibraryIndex={playLibraryIndex}
              ytSearchTracks={ytSearchTracks}
              playYoutubeNow={playYoutubeNow}
              addToQueue={addToQueue}
              playQueueIndex={playQueueIndex}
              moveQueueUpNext={moveQueueUpNext}
              removeFromQueue={removeFromQueue}
              shuffleQueue={shuffleQueue}
              clearQueue={clearQueue}
              toggleMusic={toggleMusic}
              stepMusic={stepMusic}
              handleMusicSeek={handleMusicSeek}
              handleMusicVolume={handleMusicVolume}
              renderVolumeIcon={renderVolumeIcon}
            />
          )}

          {/* ---------- WORLDS & SCREENSHOTS TAB ---------- */}
          {page === 'Worlds' && (
            <div className="flex-1 min-h-0 rounded-2xl p-4 flex flex-col font-mono-ui" style={{ background: theme.panel }}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-2xl font-bold" style={{ color: theme.accent }}>Worlds &amp; Screenshots</h2>
                  <div className="text-[11px]" style={{ color: theme.dim }}>
                    Instance: {currentInst.name}  ({currentInst.mc_version}, {currentInst.loader})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const target = worldsSubtab === 'Worlds' ? `${currentInst.dir}/saves` : `${currentInst.dir}/screenshots`;
                    const res = await openFolderBridge(target);
                    if (!res.ok && res.error) {
                      if (worldsSubtab === 'Worlds') setWorldsMsg(res.error);
                      else setShotsMsg(res.error);
                    }
                  }}
                  className="h-8 px-3 rounded-lg text-xs text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10"
                  style={{ background: theme.panel2 }}
                >
                  <FolderOpen size={13} color={theme.accent} variant="Linear" />
                  <span>Open Folder</span>
                </button>
              </div>

              <div className="inline-flex gap-1 p-1 rounded-xl self-start mb-3" style={{ background: theme.bg }}>
                {(['Worlds', 'Screenshots'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setWorldsSubtab(tab)}
                    className="h-8 px-4 rounded-lg text-xs font-bold cursor-pointer"
                    style={{
                      background: worldsSubtab === tab ? theme.panel3 : theme.panel2,
                      color: worldsSubtab === tab ? theme.accent : '#ffffff',
                    }}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {worldsSubtab === 'Worlds' ? (
                <div className="flex-1 min-h-0 flex flex-col">
                  {worldsMsg && <div className="text-xs mb-2" style={{ color: theme.accent }}>{worldsMsg}</div>}
                  <div className="flex-1 overflow-y-auto space-y-2">
                    {currentInst.worlds.length === 0 ? (
                      <div className="text-center py-8 text-xs" style={{ color: theme.dim }}>
                        No worlds saved yet in this instance.
                      </div>
                    ) : (
                      currentInst.worlds.map((w) => (
                        <div
                          key={w.name}
                          className="rounded-xl p-3 flex items-center justify-between gap-3"
                          style={{ background: theme.panel2 }}
                        >
                          <div>
                            <div className="text-sm font-bold text-white flex items-center gap-2">
                              <Global size={16} color={theme.accent} variant="Linear" />
                              <span>{w.name}</span>
                            </div>
                            <div className="text-[11px]" style={{ color: theme.dim }}>
                              last played {w.lastPlayed}   •   {w.sizeMb.toFixed(1)} MB
                            </div>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => setWorldsMsg(`Backup created: ${w.name}_backup.zip`)}
                              className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                              style={{ background: theme.accent, color: '#04130f' }}
                            >
                              <ArchiveAdd size={12} color="currentColor" variant="Linear" />
                              <span>Backup</span>
                            </button>
                            <button
                              onClick={async () => {
                                const ok = await askConfirm(`Delete world '${w.name}'?`);
                                if (!ok) return;
                                updateCfg((prev) => ({
                                  ...prev,
                                  instances: prev.instances.map((i) =>
                                    i.name === prev.selected
                                      ? { ...i, worlds: i.worlds.filter((x) => x.name !== w.name) }
                                      : i
                                  ),
                                }));
                              }}
                              className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1"
                              style={{ background: theme.panel }}
                            >
                              <Trash size={12} color="currentColor" variant="Linear" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      <select
                        value={shotsScope}
                        onChange={(e) => setShotsScope(e.target.value as 'all' | 'instance')}
                        className="h-8 rounded-lg px-2.5 text-xs text-white border border-white/15 outline-none"
                        style={{ background: theme.bg }}
                      >
                        <option value="all">All Instances (Global Gallery)</option>
                        <option value="instance">Current Instance ({currentInst.name})</option>
                      </select>
                      <label
                        className="h-8 px-3 rounded-lg text-xs text-white cursor-pointer inline-flex items-center gap-1.5 border border-white/10"
                        style={{ background: theme.panel2 }}
                      >
                        <Gallery size={13} color={theme.accent} variant="Linear" />
                        <span>Add Screenshot</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={async (e) => {
                            const files = Array.from(e.target.files || []);
                            e.target.value = '';
                            if (!files.length) return;
                            const added: ScreenshotEntry[] = [];
                            for (const f of files) {
                              const dataUrl = await readImageFileAsDataUrl(f, 1600).catch(() => '');
                              if (dataUrl) {
                                added.push({
                                  id: `${f.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                  name: f.name,
                                  instanceName: currentInst.name,
                                  dataUrl,
                                  mtime: f.lastModified || Date.now(),
                                });
                              }
                            }
                            if (added.length) {
                              updateCfg((prev) => ({
                                ...prev,
                                screenshots: [...added, ...(prev.screenshots || [])].slice(0, 60),
                              }));
                              setShotsMsg(`Added ${added.length} screenshot(s) to gallery.`);
                            }
                          }}
                        />
                      </label>
                    </div>
                    {shotsMsg && <span className="text-[11px]" style={{ color: theme.accent }}>{shotsMsg}</span>}
                  </div>

                  {(() => {
                    const list = (cfg.screenshots || [])
                      .filter((s) => shotsScope === 'all' || s.instanceName === currentInst.name)
                      .slice()
                      .sort((a, b) => b.mtime - a.mtime);
                    if (!list.length) {
                      return (
                        <div className="flex-1 flex items-center justify-center text-xs text-center px-4" style={{ color: theme.dim }}>
                          Global gallery is empty. In the desktop app, F2 screenshots across all instances load here automatically — or click &quot;Add Screenshot&quot; to test clipboard copy &amp; gallery preview.
                        </div>
                      );
                    }
                    return (
                      <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pr-1">
                        {list.map((shot) => (
                          <div
                            key={shot.id}
                            className="rounded-xl overflow-hidden border border-white/10 flex flex-col"
                            style={{ background: theme.panel2 }}
                          >
                            <img src={shot.dataUrl} alt={shot.name} className="w-full h-36 object-cover" />
                            <div className="p-2.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-white truncate">{shot.name}</div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span
                                    className="px-1.5 py-0.5 rounded text-[9px] font-bold"
                                    style={{ background: theme.bg, color: theme.accent }}
                                  >
                                    {shot.instanceName}
                                  </span>
                                  <span className="text-[10px]" style={{ color: theme.dim }}>
                                    {new Date(shot.mtime).toLocaleDateString()}
                                  </span>
                                </div>
                              </div>
                              <div className="flex gap-1 shrink-0">
                                <button
                                  onClick={async () => {
                                    try {
                                      const res = await fetch(shot.dataUrl);
                                      const blob = await res.blob();
                                      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
                                        await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
                                        setShotsMsg(`Copied '${shot.name}' image to clipboard!`);
                                      } else {
                                        await navigator.clipboard.writeText(shot.name);
                                        setShotsMsg(`Copied '${shot.name}' filename to clipboard.`);
                                      }
                                    } catch {
                                      setShotsMsg('Clipboard write requires HTTPS or desktop Tauri context.');
                                    }
                                  }}
                                  className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1"
                                  style={{ background: theme.accent, color: '#04130f' }}
                                >
                                  <Copy size={12} color="currentColor" variant="Linear" />
                                  <span>Copy</span>
                                </button>
                                <button
                                  onClick={() =>
                                    updateCfg((prev) => ({
                                      ...prev,
                                      screenshots: (prev.screenshots || []).filter((x) => x.id !== shot.id),
                                    }))
                                  }
                                  className="h-7 w-7 rounded-lg text-white cursor-pointer inline-flex items-center justify-center"
                                  style={{ background: theme.panel }}
                                  title="Remove"
                                >
                                  <Trash size={12} color="currentColor" variant="Linear" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ---------- NEWS TAB ---------- */}
          {page === 'News' && <NewsTab theme={theme} />}

          {/* ---------- CONSOLE TAB ---------- */}
          {page === 'Console' && (
            <div className="flex-1 min-h-0 rounded-2xl p-4 flex flex-col font-mono-ui" style={{ background: theme.panel }}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-2xl font-bold" style={{ color: theme.accent }}>Console</h2>
                <div className="flex gap-2">
                  {gameRunning && isTauriRuntime() && (
                    <button
                      onClick={async () => {
                        await killMinecraftBridge();
                        appendLog('Sent termination signal to Minecraft process.');
                      }}
                      className="h-8 px-3.5 rounded-lg text-xs font-bold text-rose-300 cursor-pointer inline-flex items-center gap-1.5 border border-rose-500/40"
                      style={{ background: 'rgba(244, 63, 94, 0.14)' }}
                    >
                      <CloseCircle size={13} color="currentColor" variant="Linear" />
                      <span>Stop Game</span>
                    </button>
                  )}
                  <button
                    onClick={() => setLogs('')}
                    className="h-8 px-3.5 rounded-lg text-xs text-white cursor-pointer inline-flex items-center gap-1.5"
                    style={{ background: theme.panel2 }}
                  >
                    <Trash size={13} color="currentColor" variant="Linear" />
                    <span>Clear</span>
                  </button>
                  <button
                    onClick={() => navigator.clipboard.writeText(logs)}
                    className="h-8 px-3.5 rounded-lg text-xs text-white cursor-pointer inline-flex items-center gap-1.5"
                    style={{ background: theme.panel2 }}
                  >
                    <Copy size={13} color="currentColor" variant="Linear" />
                    <span>Copy</span>
                  </button>
                </div>
              </div>
              <pre
                className="flex-1 min-h-0 overflow-auto rounded-xl p-3.5 text-[11px] whitespace-pre select-text"
                style={{ background: theme.bg, color: '#b8ffe9' }}
              >
                {logs}
              </pre>
            </div>
          )}

          {/* ---------- SETTINGS TAB ---------- */}
          {page === 'Settings' && (
            <div className="flex-1 min-h-0 rounded-2xl p-4 flex flex-col font-mono-ui" style={{ background: theme.panel }}>
              <h2 className="text-2xl font-bold mb-3" style={{ color: theme.accent }}>Settings</h2>
              <div className="flex-1 overflow-y-auto pr-2 space-y-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-bold" style={{ color: theme.dim }}>
                      MEMORY (RAM) FOR SELECTED INSTANCE
                    </div>
                    {cfg.system_info && (
                      <div className="flex items-center gap-2 text-[11px]" style={{ color: theme.dim }}>
                        <span>
                          PC RAM: {cfg.system_info.totalRamGb} GB · Recommended:{' '}
                          <strong style={{ color: theme.accent }}>{cfg.system_info.recommendedRamGb} GB</strong>
                        </span>
                        {currentInst.ram !== cfg.system_info.recommendedRamGb && (
                          <button
                            type="button"
                            onClick={() => {
                              const rec = cfg.system_info!.recommendedRamGb;
                              updateCfg((prev) => ({
                                ...prev,
                                instances: prev.instances.map((i) =>
                                  i.name === prev.selected ? { ...i, ram: rec } : i
                                ),
                              }));
                            }}
                            className="h-6 px-2 rounded-md text-[10px] font-bold cursor-pointer"
                            style={{ background: theme.panel2, color: theme.accent }}
                          >
                            Apply {cfg.system_info.recommendedRamGb} GB
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="text-base font-bold text-white mt-0.5">{currentInst.ram} GB</div>
                  <input
                    type="range"
                    min={1}
                    max={16}
                    step={1}
                    value={currentInst.ram}
                    onChange={(e) => {
                      const ram = Number(e.target.value);
                      updateCfg((prev) => ({
                        ...prev,
                        instances: prev.instances.map((i) =>
                          i.name === prev.selected ? { ...i, ram } : i
                        ),
                      }));
                    }}
                    className="w-full mt-1 cursor-pointer"
                    style={{ accentColor: theme.accent }}
                  />
                </div>

                <div>
                  <div className="text-[11px] font-bold" style={{ color: theme.dim }}>
                    DOWNLOAD THREADS
                  </div>
                  <select
                    value={cfg.dl_threads}
                    onChange={(e) => updateCfg({ dl_threads: Number(e.target.value) })}
                    className="mt-1 h-9 w-32 rounded-xl px-3 text-xs text-white border-2 outline-none"
                    style={{ background: theme.bg, borderColor: theme.accent }}
                  >
                    {[8, 16, 24, 32, 48].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="text-[11px] font-bold" style={{ color: theme.dim }}>
                    GAME WINDOW
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      value={cfg.width}
                      onChange={(e) => updateCfg({ width: Math.max(320, parseInt(e.target.value, 10) || 854) })}
                      className="w-24 h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                    />
                    <span>×</span>
                    <input
                      type="number"
                      value={cfg.height}
                      onChange={(e) => updateCfg({ height: Math.max(240, parseInt(e.target.value, 10) || 480) })}
                      className="w-24 h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                      style={{ background: theme.bg, borderColor: theme.accent }}
                    />
                    <label className="ml-3 flex items-center gap-2 text-xs cursor-pointer" style={{ color: theme.dim }}>
                      <input
                        type="checkbox"
                        checked={cfg.fullscreen}
                        onChange={(e) => updateCfg({ fullscreen: e.target.checked })}
                        style={{ accentColor: theme.accent }}
                      />
                      Fullscreen
                    </label>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold" style={{ color: theme.dim }}>
                    EXTRA JVM ARGUMENTS
                  </div>
                  <input
                    type="text"
                    value={cfg.jvm_args}
                    onChange={(e) => updateCfg({ jvm_args: e.target.value })}
                    placeholder={DEFAULT_JVM_ARGS}
                    className="mt-1 w-full h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
                    style={{ background: theme.bg, borderColor: theme.accent }}
                  />
                </div>

                {/* Java Runtime Scanner & Sandboxed Adoptium Builds */}
                <div className="rounded-xl p-3.5 border border-white/10" style={{ background: theme.panel2 }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold" style={{ color: theme.dim }}>
                        JAVA RUNTIME AUTO-SCANNER &amp; SANDBOXED ADOPTIUM JRE
                      </div>
                      <div className="text-xs text-white mt-0.5">
                        Selected MC {currentInst.mc_version} requires{' '}
                        <span className="font-bold" style={{ color: theme.accent }}>
                          Java {getRequiredJavaMajorWeb(currentInst.mc_version)}
                        </span>
                      </div>
                    </div>
                    <button
                      disabled={javaBusy}
                      onClick={async () => {
                        const reqMajor = getRequiredJavaMajorWeb(currentInst.mc_version);
                        setJavaBusy(true);
                        setJavaStatus(`Scanning system RAM, local Java runtimes & Adoptium API for Java ${reqMajor}...`);
                        try {
                          const [sys, adoptiumData] = await Promise.all([
                            getSystemInfoBridge(),
                            fetch(`/api/java/adoptium?major=${reqMajor}`).then((r) => r.json()).catch(() => null),
                          ]);
                          const adoptiumMapped: JavaRuntimeEntry[] =
                            adoptiumData?.ok && Array.isArray(adoptiumData.assets)
                              ? adoptiumData.assets.slice(0, 6).map((a: any) => ({
                                  major: a.major,
                                  version: a.version,
                                  vendor: 'Eclipse Adoptium',
                                  arch: `${a.os}/${a.arch}`,
                                  path: `~/.neoncraft/runtimes/jre-${a.major}`,
                                  downloadUrl: a.downloadUrl,
                                  sizeMb: a.sizeMb,
                                }))
                              : [];
                          const combined = [...sys.javas, ...adoptiumMapped];
                          updateCfg((prev) => ({
                            ...prev,
                            discovered_javas: combined,
                            system_info: {
                              totalRamMb: sys.totalRamMb,
                              availableRamMb: sys.availableRamMb,
                              totalRamGb: sys.totalRamGb,
                              availableRamGb: sys.availableRamGb,
                              recommendedRamGb: sys.recommendedRamGb,
                              lowRamMode: sys.lowRamMode,
                              os: sys.os,
                              arch: sys.arch,
                            },
                          }));
                          setJavaStatus(
                            isTauriRuntime()
                              ? `Detected ${sys.totalRamGb} GB RAM (recommended: ${sys.recommendedRamGb} GB), ${sys.javas.length} local Java(s), and ${adoptiumMapped.length} Adoptium JRE package(s).`
                              : `Detected ${adoptiumMapped.length} Adoptium Java ${reqMajor} JRE package(s). Native Rust backend scans local PC Java runtimes in desktop Tauri mode.`
                          );
                        } catch (err: any) {
                          setJavaStatus(`Java & PC scan failed: ${err?.message || 'network error'}`);
                        } finally {
                          setJavaBusy(false);
                        }
                      }}
                      className="h-8 px-3 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                      style={{ background: theme.accent, color: '#04130f' }}
                    >
                      <Refresh2 size={13} color="currentColor" variant="Linear" />
                      <span>{javaBusy ? 'Scanning...' : `Scan Java ${getRequiredJavaMajorWeb(currentInst.mc_version)} & PC`}</span>
                    </button>
                  </div>
                  {javaStatus && <div className="text-[11px] mt-2" style={{ color: theme.accent }}>{javaStatus}</div>}
                  {(cfg.discovered_javas?.length || 0) > 0 && (
                    <div className="mt-2.5 space-y-1.5 max-h-36 overflow-y-auto">
                      {cfg.discovered_javas!.map((j, idx) => (
                        <div
                          key={`${j.version}-${j.arch}-${idx}`}
                          className="rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          style={{ background: theme.bg }}
                        >
                          <div className="min-w-0 truncate text-white">
                            Java {j.major} ({j.version}) • {j.vendor} • {j.arch} {j.sizeMb ? `• ${j.sizeMb} MB` : ''}
                          </div>
                          {j.downloadUrl ? (
                            <a
                              href={j.downloadUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-0.5 rounded text-[10px] font-bold shrink-0 no-underline"
                              style={{ background: theme.panel2, color: theme.accent }}
                            >
                              Download JRE
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                updateCfg({ java_path: j.path });
                                setJavaStatus(`Selected local Java ${j.major}: ${j.path}`);
                              }}
                              className="px-2 py-0.5 rounded text-[10px] font-bold shrink-0 cursor-pointer"
                              style={{ background: theme.panel2, color: theme.accent }}
                            >
                              {cfg.java_path === j.path ? 'Active' : 'Use'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Window Behavior, Discord RPC & System Tray */}
                <div className="rounded-xl p-3.5 border border-white/10" style={{ background: theme.panel2 }}>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 text-xs cursor-pointer text-white">
                      <input
                        type="checkbox"
                        checked={cfg.minimize_on_launch !== false}
                        onChange={(e) => updateCfg({ minimize_on_launch: e.target.checked })}
                        style={{ accentColor: theme.accent }}
                      />
                      Minimize launcher while Minecraft runs (frees RAM)
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer text-white">
                      <input
                        type="checkbox"
                        checked={cfg.discord_rpc !== false}
                        onChange={(e) => updateCfg({ discord_rpc: e.target.checked })}
                        style={{ accentColor: theme.accent }}
                      />
                      Discord Rich Presence (auto-clears after 5m AFK)
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer text-white">
                      <input
                        type="checkbox"
                        checked={Boolean(cfg.minimize_to_tray)}
                        onChange={(e) => updateCfg({ minimize_to_tray: e.target.checked })}
                        style={{ accentColor: theme.accent }}
                      />
                      Minimize launcher to System Tray on close
                    </label>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold mb-1.5" style={{ color: theme.dim }}>BRANDING</div>
                  <div className="flex flex-wrap gap-2">
                    <label
                      className="h-8 px-3 rounded-lg text-xs text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                      style={{ background: theme.panel2 }}
                    >
                      <Gallery size={14} color="currentColor" variant="Linear" />
                      <span>Choose background</span>
                      <input
                        type="file"
                        accept="image/*,video/*,.mp4,.webm,.mov,.mkv,.m4v,.gif,.webp,.png,.jpg,.jpeg"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.currentTarget.value = '';
                          if (!f) return;
                          const isVid = isVideoFile(f);
                          const url = URL.createObjectURL(f);
                          if (bgObjUrlRef.current) URL.revokeObjectURL(bgObjUrlRef.current);
                          bgObjUrlRef.current = url;
                          setBgFileName(f.name);
                          setCfg((p) => ({ ...p, bgDataUrl: url, bgIsVideo: isVid }));
                          try {
                            await saveBrandingBlob('bg', { blob: f, name: f.name, isVideo: isVid });
                            setBrandMsg(`Background applied: ${f.name}`);
                          } catch {
                            setBrandMsg(`Background applied for this session: ${f.name}`);
                          }
                        }}
                      />
                    </label>
                    <button
                      onClick={async () => {
                        if (bgObjUrlRef.current) {
                          URL.revokeObjectURL(bgObjUrlRef.current);
                          bgObjUrlRef.current = null;
                        }
                        await clearBrandingBlob('bg');
                        setBgFileName('');
                        updateCfg({ bgDataUrl: '', bgIsVideo: false });
                        setBrandMsg('Background cleared.');
                      }}
                      className="h-8 px-3 rounded-lg text-xs text-white cursor-pointer hover:opacity-90 inline-flex items-center gap-1.5"
                      style={{ background: theme.panel2 }}
                    >
                      <Trash size={13} color="currentColor" variant="Linear" />
                      <span>Clear</span>
                    </button>
                  </div>

                  {cfg.bgDataUrl && (
                    <div
                      className="mt-2.5 flex items-center gap-3 p-2 rounded-xl border max-w-md"
                      style={{ background: theme.panel2, borderColor: theme.panel3 }}
                    >
                      <div className="w-24 h-14 rounded-lg overflow-hidden shrink-0 border" style={{ background: theme.bg, borderColor: theme.panel3 }}>
                        {cfg.bgIsVideo ? (
                          <video
                            key={cfg.bgDataUrl}
                            src={cfg.bgDataUrl}
                            autoPlay
                            loop
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            key={cfg.bgDataUrl}
                            src={cfg.bgDataUrl}
                            alt="Background preview"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold" style={{ color: theme.dim }}>ACTIVE BACKGROUND</div>
                        <div className="text-xs text-white truncate mt-0.5">
                          {cfg.bgIsVideo ? 'Video' : 'Image'}: {bgFileName || 'Custom background'}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="mt-1.5 text-[10.5px]" style={{ color: theme.dim }}>{brandMsg}</div>
                </div>

                <div>
                  <div className="text-[11px] font-bold mb-2" style={{ color: theme.dim }}>THEME</div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 max-w-[710px]">
                    {Object.entries(THEMES).map(([name, t]) => {
                      const sel = name === pendingTheme;
                      return (
                        <button
                          key={name}
                          onClick={() => {
                            setPendingTheme(name);
                            setThemeMsg(
                              name === cfg.theme ? `Current theme: ${cfg.theme}` : `${name} selected. Press Apply theme.`
                            );
                          }}
                          className="h-[84px] rounded-xl p-3 flex flex-col justify-between text-left cursor-pointer"
                          style={{
                            background: t.bg,
                            border: `${sel ? 3 : 1}px solid ${sel ? t.accent : t.panel3}`,
                          }}
                        >
                          <div className="flex gap-1">
                            <span className="w-5 h-5 rounded-full" style={{ background: t.accent }} />
                            <span className="w-5 h-5 rounded-full" style={{ background: t.accent2 }} />
                            <span className="w-5 h-5 rounded-full" style={{ background: t.panel2 }} />
                            <span className="w-5 h-5 rounded-full" style={{ background: t.panel3 }} />
                          </div>
                          <span className="text-xs font-bold" style={{ color: t.accent }}>{name}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    <button
                      onClick={() => {
                        updateCfg({ theme: pendingTheme });
                        setThemeMsg(`Current theme: ${pendingTheme}`);
                      }}
                      className="h-8 px-4 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                      style={{ background: theme.accent, color: '#04130f' }}
                    >
                      <TickCircle size={14} color="currentColor" variant="Linear" />
                      <span>Apply theme</span>
                    </button>
                    <span className="text-xs" style={{ color: theme.dim }}>{themeMsg}</span>
                  </div>
                </div>

                <div className="pt-2 pb-3 flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => {
                      updateCfg({ ...cfg });
                      setSettingsMsg('Saved!');
                    }}
                    className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                    style={{ background: theme.accent, color: '#04130f' }}
                  >
                    <TickCircle size={14} color="currentColor" variant="Linear" />
                    <span>Save settings</span>
                  </button>
                  <button
                    onClick={async () => {
                      const promptMsg = gameRunning
                        ? "Minecraft is currently running. Restart Kyro Craft Launcher anyway?\n(The game will keep running, but logs and playtime won't be tracked.)"
                        : 'Save settings and restart Kyro Craft Launcher now?';
                      const ok = await askConfirm(promptMsg);
                      if (!ok) return;
                      updateCfg({ ...cfg });
                      window.location.reload();
                    }}
                    className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer border inline-flex items-center gap-1.5"
                    style={{ background: theme.panel2, color: theme.accent, borderColor: theme.accent }}
                  >
                    <Refresh2 size={14} color="currentColor" variant="Linear" />
                    <span>Restart Launcher</span>
                  </button>
                  {settingsMsg && <span className="text-xs" style={{ color: theme.accent }}>{settingsMsg}</span>}
                </div>
              </div>
            </div>
          )}

          {/* ---------- ABOUT TAB ---------- */}
          {page === 'About' && (
            <div className="flex-1 min-h-0 rounded-2xl p-5 flex flex-col font-mono-ui overflow-y-auto" style={{ background: theme.panel }}>
              <div className="flex items-center gap-4 mb-4">
                <img
                  src="./assets/aistudio/image_5f4352c3.png"
                  alt="Kyro Craft Logo"
                  className="w-16 h-16 rounded-2xl object-cover border border-white/15 shadow-md shrink-0"
                />
                <div>
                  <h2 className="text-2xl font-bold" style={{ color: theme.accent }}>Kyro Craft Launcher</h2>
                  <div className="text-xs mt-1" style={{ color: theme.dim }}>
                    v8.0 • made by Kyro
                  </div>
                </div>
              </div>

              <div className="rounded-xl p-4 mb-4" style={{ background: theme.panel2 }}>
                <div className="text-[11px] font-bold mb-2" style={{ color: theme.dim }}>ABOUT</div>
                <p className="text-xs leading-relaxed text-white">
                  A fast, customizable Minecraft launcher designed for smooth Vanilla and modded gameplay.
                  Manage isolated instances, browse and install Fabric mods, join favorite servers in one click,
                  preview and apply custom skins, back up your worlds, and listen to your own music or stream
                  YouTube tracks while you play.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href="https://www.minecraft.net"
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-4 rounded-xl text-xs text-white inline-flex items-center gap-1.5 no-underline"
                  style={{ background: theme.panel2 }}
                >
                  <span>minecraft.net</span>
                  <ExportSquare size={13} color="currentColor" variant="Linear" />
                </a>
                <a
                  href="https://modrinth.com"
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-4 rounded-xl text-xs text-white inline-flex items-center gap-1.5 no-underline"
                  style={{ background: theme.panel2 }}
                >
                  <span>Modrinth</span>
                  <ExportSquare size={13} color="currentColor" variant="Linear" />
                </a>
                <a
                  href="https://fabricmc.net"
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-4 rounded-xl text-xs text-white inline-flex items-center gap-1.5 no-underline"
                  style={{ background: theme.panel2 }}
                >
                  <span>FabricMC</span>
                  <ExportSquare size={13} color="currentColor" variant="Linear" />
                </a>
              </div>
            </div>
          )}
        </main>

      </div>

      {/* Audio Engine & Persistent Hidden YouTube Embed Host */}
      <audio
        ref={audioRef}
        onPlaying={() => {
          consecutiveErrRef.current = 0;
        }}
        onTimeUpdate={() => {
          if (musicEngine !== 'audio' || !audioRef.current) return;
          setTrackPos(audioRef.current.currentTime || 0);
          setTrackDur(isFinite(audioRef.current.duration) ? audioRef.current.duration : 0);
        }}
        onEnded={() => {
          if (musicEngine === 'audio') {
            stepMusicRef.current(1, true);
          }
        }}
        onError={() => {
          if (musicEngine === 'audio' && musicMode === 'youtube' && autoRadioEnabledRef.current && consecutiveErrRef.current < 4) {
            consecutiveErrRef.current += 1;
            stepMusicRef.current(1, true);
          }
        }}
      />
      <div
        id="yt-embed-host"
        className="fixed w-px h-px opacity-0 pointer-events-none overflow-hidden"
        style={{ left: '-9999px', bottom: 0 }}
      />

      {/* Overlays & Modals */}
      {!signedIn && (
        <LoginOverlay
          cfg={cfg}
          theme={theme}
          onSignedIn={(patch, msg) => {
            updateCfg(patch);
            setSignedIn(true);
            if (msg) appendLog(msg);
          }}
          onDeleteAccount={(key) => {
            updateCfg((prev) => {
              const copy = { ...prev.accounts };
              delete copy[key];
              return { ...prev, accounts: copy };
            });
          }}
          onOpenConfirm={askConfirm}
        />
      )}

      {showVersionsModal && (
        <AllVersionsModal
          versions={filteredVersions}
          theme={theme}
          onSelect={(ver) => {
            setNewInstVer(ver);
            setShowVersionsModal(false);
          }}
          onClose={() => setShowVersionsModal(false)}
        />
      )}

      {editingInstName && (() => {
        const target = cfg.instances.find((x) => x.name === editingInstName);
        if (!target) return null;
        return (
          <EditInstanceModal
            instance={target}
            theme={theme}
            onSave={(patch) => {
              updateCfg((prev) => ({
                ...prev,
                instances: prev.instances.map((x) =>
                  x.name === target.name ? { ...x, ...patch } : x
                ),
              }));
              setInstStatus(`Saved changes for '${target.name}'.`);
              setEditingInstName(null);
            }}
            onClose={() => setEditingInstName(null)}
          />
        );
      })()}

      {cloningInstName && (() => {
        const src = cfg.instances.find((x) => x.name === cloningInstName);
        if (!src) return null;
        return (
          <CloneInstanceModal
            sourceName={src.name}
            existingNames={cfg.instances.map((i) => i.name)}
            theme={theme}
            onConfirm={(newName) => {
              const cloned: LauncherInstance = {
                ...src,
                name: newName,
                dir: `~/.neoncraft/instances/${newName}`,
                importedFromLocal: false,
                importedPath: undefined,
                mods: src.mods.map((m) => ({ ...m })),
                resourcepacks: (src.resourcepacks || []).map((r) => ({ ...r })),
                shaderpacks: (src.shaderpacks || []).map((s) => ({ ...s })),
                worlds: src.worlds.map((w) => ({ ...w })),
              };
              updateCfg((prev) => ({
                ...prev,
                instances: [...prev.instances, cloned],
                selected: newName,
              }));
              setInstStatus(`Cloned '${src.name}' -> '${newName}'.`);
              appendLog(`Cloned instance '${src.name}' -> '${newName}'`);
              setCloningInstName(null);
            }}
            onClose={() => setCloningInstName(null)}
          />
        );
      })()}

      {showSyncModal && (
        <SyncConfigsModal
          instances={cfg.instances}
          defaultSource={currentInst.name}
          theme={theme}
          onSync={({ sourceName, targetNames, files }) => {
            setInstStatus(`Synced ${files.join(', ')} from '${sourceName}' to ${targetNames.length} instance(s).`);
            appendLog(`Synced [${files.join(', ')}] from '${sourceName}' -> ${targetNames.join(', ')}`);
            setShowSyncModal(false);
          }}
          onClose={() => setShowSyncModal(false)}
        />
      )}

      {localInspection && (
        <ImportLocalFolderModal
          inspection={localInspection}
          versions={filteredVersions}
          existingNames={cfg.instances.map((i) => i.name)}
          theme={theme}
          onPickAnotherFolder={() => localFolderInputRef.current?.click()}
          onConfirm={({ name, description, iconDataUrl, mcVersion, loader, ram }) => {
            const launchId = buildVersionIdForLoader(mcVersion, loader, localInspection.loaderVersion || '');
            updateCfg((prev) => ({
              ...prev,
              instances: [
                ...prev.instances,
                {
                  name,
                  version: launchId,
                  mc_version: mcVersion,
                  loader,
                  ram,
                  dir: localInspection.gameDir,
                  iconDataUrl,
                  bgDataUrl: DEFAULT_INSTANCE_BG,
                  description,
                  importedFromLocal: true,
                  localSource: localInspection.detectedSource,
                  importedPath: localInspection.folderPath || localInspection.gameDir,
                  mods: localInspection.mods,
                  resourcepacks: [],
                  shaderpacks: [],
                  worlds: localInspection.worlds,
                },
              ],
              selected: name,
            }));
            setInstStatus(
              `Imported & linked '${name}' (${mcVersion}, ${loader}, ${localInspection.mods.length} mods).`
            );
            appendLog(
              `Imported local folder '${localInspection.gameDir}' as '${name}' (${mcVersion}, ${loader}, ${localInspection.mods.length} mods, ${localInspection.worlds.length} worlds).`
            );
            setLocalInspection(null);
          }}
          onClose={() => setLocalInspection(null)}
        />
      )}

      {activeNewsPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(4,7,14,0.82)' }}
          onClick={() => setActiveNewsPreview(null)}
        >
          <div
            className="w-full max-w-[460px] rounded-lg border border-white/10 p-5 font-mono-ui"
            style={{ background: theme.panel }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="inline-flex items-center gap-2">
                <span
                  className="h-[18px] px-2 rounded-[5px] text-[9px] font-bold tracking-wider inline-flex items-center"
                  style={
                    activeNewsPreview.badge === 'SNAPSHOT'
                      ? { background: 'rgba(138,92,255,0.18)', color: '#c4b5fd' }
                      : activeNewsPreview.badge === 'TIP'
                        ? { background: 'rgba(251,191,36,0.15)', color: '#fcd34d' }
                        : { background: `${theme.accent}26`, color: theme.accent }
                  }
                >
                  {activeNewsPreview.badge}
                </span>
                <span className="text-[11px] tabular-nums" style={{ color: theme.dim }}>
                  {activeNewsPreview.date}
                </span>
                <span
                  className="h-4 px-1.5 rounded text-[9px] font-bold tracking-wider inline-flex items-center border"
                  style={
                    newsSource === 'LIVE'
                      ? { background: `${theme.accent}1f`, borderColor: `${theme.accent}52`, color: theme.accent }
                      : newsSource === 'CACHED'
                        ? { background: 'rgba(138,92,255,0.14)', borderColor: 'rgba(138,92,255,0.3)', color: '#c4b5fd' }
                        : { background: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.1)', color: theme.dim }
                  }
                >
                  {newsSource}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveNewsPreview(null)}
                className="h-7 px-2 rounded-lg text-white/70 hover:text-white cursor-pointer"
                style={{ background: theme.panel2 }}
                title="Close"
              >
                <CloseCircle size={15} color="currentColor" variant="Linear" />
              </button>
            </div>
            <h3 className="text-base font-bold text-white leading-snug">{activeNewsPreview.title}</h3>
            <p className="mt-2.5 text-xs text-slate-300 leading-relaxed whitespace-pre-line">
              {activeNewsPreview.summary}
            </p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setActiveNewsPreview(null)}
                className="h-8 px-3.5 rounded-lg text-xs text-white cursor-pointer"
                style={{ background: theme.panel2 }}
              >
                Close
              </button>
              {activeNewsPreview.url && /^https?:\/\//i.test(activeNewsPreview.url) && (
                <a
                  href={activeNewsPreview.url}
                  target="_blank"
                  rel="noreferrer"
                  className="h-8 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
                  style={{ background: theme.accent, color: '#04130f' }}
                >
                  <ExportSquare size={13} color="currentColor" variant="Linear" />
                  <span>Open Patch Notes</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {confirmPrompt && (
        <ConfirmModal
          message={confirmPrompt.msg}
          title={confirmPrompt.title}
          confirmLabel={confirmPrompt.confirmLabel}
          danger={confirmPrompt.danger}
          theme={theme}
          onResolve={(val) => {
            confirmPrompt.resolve(val);
            setConfirmPrompt(null);
          }}
        />
      )}
    </div>
  );
}
