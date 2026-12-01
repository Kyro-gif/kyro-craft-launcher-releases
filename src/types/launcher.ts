export interface ThemeSpec {
  accent: string;
  accent2: string;
  bg: string;
  panel: string;
  panel2: string;
  panel3: string;
  dim: string;
  g1: string;
  g2: string;
}

export type InstanceLoader = 'Vanilla' | 'Fabric' | 'Forge' | 'NeoForge' | 'Quilt' | 'Other';

export interface LocalFolderInspection {
  folderName: string;
  folderPath: string;
  gameDir: string;
  suggestedName: string;
  detectedSource: string;
  mcVersion: string;
  mcVersionDetected?: boolean;
  loader: InstanceLoader;
  loaderDetected?: boolean;
  loaderVersion?: string;
  detectedVersionId?: string;
  suggestedRam: number;
  suggestedDesc: string;
  suggestedIconUrl: string;
  counts: {
    mods: number;
    configs: number;
    worlds: number;
    resourcepacks: number;
    shaderpacks: number;
  };
  mods: { filename: string; name: string; enabled: boolean; sizeKb: number }[];
  worlds: { name: string; lastPlayed: string; sizeMb: number }[];
  hasMinecraftStructure?: boolean;
  missingFields?: string[];
  needsPrompt?: boolean;
  warnings: string[];
  isEmpty: boolean;
}

export interface ContentPackEntry {
  filename: string;
  name: string;
  enabled: boolean;
  sizeKb: number;
  iconDataUrl?: string;
  description?: string;
}

export interface JavaRuntimeEntry {
  major: number;
  version: string;
  vendor: string;
  arch: string;
  path: string;
  downloadUrl?: string;
  sizeMb?: number | null;
}

export interface RecentServerEntry {
  name: string;
  address: string;
  lastJoined: number;
}

export interface ScreenshotEntry {
  id: string;
  name: string;
  instanceName: string;
  dataUrl: string;
  mtime: number;
}

export interface LauncherInstance {
  name: string;
  version: string;
  mc_version: string;
  loader: InstanceLoader;
  ram: number;
  dir: string;
  lastPlayedAt?: number;
  iconDataUrl?: string;
  bgDataUrl?: string;
  description?: string;
  importedFromLocal?: boolean;
  localSource?: string;
  importedPath?: string;
  mods: { filename: string; name: string; enabled: boolean; sizeKb: number }[];
  resourcepacks?: ContentPackEntry[];
  shaderpacks?: ContentPackEntry[];
  worlds: { name: string; lastPlayed: string; sizeMb: number }[];
}

export interface ServerEntry {
  name: string;
  address: string;
}

export interface SkinEntry {
  name: string;
  dataUrl: string;
}

export interface LocalAccount {
  name: string;
  salt: string;
  hash: string;
  uuid: string;
}

export interface MusicTrackMeta {
  id: string;
  title: string;
  artist: string;
  length: number | null;
  url: string;
  thumbnail?: string;
  source: 'local' | 'youtube';
}

export interface LauncherConfig {
  username: string;
  uuid: string;
  java_path: string;
  width: number;
  height: number;
  fullscreen: boolean;
  jvm_args: string;
  playtime: number;
  recent: string[];
  selected: string;
  instances: LauncherInstance[];
  servers: ServerEntry[];
  bgDataUrl: string;
  bgIsVideo: boolean;
  skins: SkinEntry[];
  active_skin: string;
  accounts: Record<string, LocalAccount>;
  remember: { name?: string };
  theme: string;
  dl_threads: number;
  discord_rpc?: boolean;
  minimize_to_tray?: boolean;
  minimize_on_launch?: boolean;
  recent_servers?: RecentServerEntry[];
  discovered_javas?: JavaRuntimeEntry[];
  system_info?: {
    totalRamMb: number;
    availableRamMb: number;
    totalRamGb: number;
    availableRamGb: number;
    recommendedRamGb: number;
    lowRamMode: boolean;
    os?: string;
    arch?: string;
  };
  screenshots?: ScreenshotEntry[];
  music: {
    tracks: MusicTrackMeta[];
    volume: number;
    shuffle: boolean;
    repeat: 'off' | 'all' | 'one';
    autoplay: boolean;
    auto_radio?: boolean;
    mute_mc: boolean;
    last: string;
    queue: OnlineTrack[];
  };
}

export type PageId =
  | 'Play'
  | 'Instances'
  | 'Servers'
  | 'Mods'
  | 'Shaders'
  | 'Skins'
  | 'Music'
  | 'Worlds'
  | 'News'
  | 'Console'
  | 'Settings'
  | 'About';

export interface OnlineTrack {
  source: 'youtube';
  type?: 'video' | 'playlist';
  id: string;
  listId?: string;
  videoCount?: number;
  title: string;
  artist: string;
  length: number | null;
  thumbnail: string;
  url: string;
  genre?: string;
}

export const THEMES: Record<string, ThemeSpec> = {
  'Neon Mint': {
    accent: '#00ffc8', accent2: '#8a5cff', bg: '#080b14', panel: '#111828',
    panel2: '#182036', panel3: '#2a3a66', dim: '#8a94ad', g1: '#0c1a2e', g2: '#1d1140',
  },
  'Cyber Pink': {
    accent: '#ff4fa3', accent2: '#00e5ff', bg: '#0d0712', panel: '#1a1026',
    panel2: '#241635', panel3: '#3d2459', dim: '#a58fbd', g1: '#1a0b2e', g2: '#3a0f3f',
  },
  'Ocean': {
    accent: '#3da5ff', accent2: '#00ffc8', bg: '#060d16', panel: '#0e1b2b',
    panel2: '#14263b', panel3: '#21406a', dim: '#86a0bd', g1: '#071a2e', g2: '#0b3050',
  },
  'Sunset': {
    accent: '#ff9d3d', accent2: '#ff4d6d', bg: '#120a08', panel: '#1f1411',
    panel2: '#2b1c17', panel3: '#4a2f25', dim: '#b79a8c', g1: '#2a1208', g2: '#4a1424',
  },
  'Forest': {
    accent: '#7dff6b', accent2: '#ffd24d', bg: '#07100a', panel: '#0f1d14',
    panel2: '#16291c', panel3: '#27472f', dim: '#8fb09a', g1: '#0a2312', g2: '#173d1e',
  },
  'Blood Moon': {
    accent: '#ff4d4d', accent2: '#ff9d3d', bg: '#0e0708', panel: '#1c1011',
    panel2: '#281719', panel3: '#472629', dim: '#b58f92', g1: '#240a0c', g2: '#40101a',
  },
  'Midnight Violet': {
    accent: '#8a5cff', accent2: '#ff4fa3', bg: '#0a0814', panel: '#141026',
    panel2: '#1c1735', panel3: '#352c66', dim: '#9a93bf', g1: '#150e2e', g2: '#2a1466',
  },
  'Graphite': {
    accent: '#ffb347', accent2: '#62e3a6', bg: '#181a28', panel: '#212437',
    panel2: '#2a2e46', panel3: '#2f3350', dim: '#a5a8c2', g1: '#131422', g2: '#181a28',
  },
};

export const FALLBACK_VERSIONS = [
  '1.21.4', '1.21.1', '1.20.6', '1.20.4', '1.19.4', '1.18.2', '1.17.1', '1.16.5', '1.12.2', '1.8.9',
];

export const GALLERY_PLAYERS = [
  'sasuke', 'Notch', 'jeb_', 'Dinnerbone', 'Dream', 'Technoblade',
  'TommyInnit', 'Philza', 'CaptainSparklez', 'Sapnap', 'GeorgeNotFound', 'Tubbo_',
];

export const ONLINE_CHIPS = [
  'Lo-fi', 'Minecraft OST', 'Chill', 'Phonk', 'Electronic', 'Pop', 'Rock', 'Hip hop', 'Cinematic', 'Anime',
];

export interface McNewsItem {
  id: string;
  badge: 'RELEASE' | 'SNAPSHOT' | 'TIP';
  title: string;
  date: string;
  summary: string;
  url?: string;
}

export const DEFAULT_OFFLINE_NEWS: McNewsItem[] = [
  {
    id: 'offline-rel',
    badge: 'RELEASE',
    title: 'Minecraft: Java Edition — Ready to Launch Offline',
    date: 'Local',
    summary: 'Installed Vanilla, Fabric, Forge, and NeoForge instances launch cleanly from your local files even when offline.',
    url: '',
  },
  {
    id: 'offline-snap',
    badge: 'SNAPSHOT',
    title: 'Auto Java Runtime & Loader Setup Built-In',
    date: 'Guide',
    summary: 'Select any Minecraft version in Instances and Kyro automatically matches Java 8, 17, or 21 plus loader libraries.',
    url: '',
  },
  {
    id: 'offline-tip',
    badge: 'TIP',
    title: 'Tuned G1GC Flags & Shaders Included',
    date: 'Tip',
    summary: 'Performance-optimized JVM arguments are pre-configured in Settings, and curated shaderpacks are ready in Shaders.',
    url: '',
  },
];

export const DEFAULT_INSTANCE_BG = './assets/aistudio/image_a2057614.png';

export const DEFAULT_JVM_ARGS =
  '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=50 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1';

export const DEFAULT_CONFIG: LauncherConfig = {
  username: 'Player',
  uuid: '00000000-0000-3000-8000-000000000000',
  java_path: '',
  width: 854,
  height: 480,
  fullscreen: false,
  jvm_args: DEFAULT_JVM_ARGS,
  playtime: 0,
  recent: ['Default'],
  selected: 'Default',
  instances: [
    {
      name: 'Default',
      version: '1.20.4',
      mc_version: '1.20.4',
      loader: 'Vanilla',
      ram: 4,
      dir: '~/.neoncraft',
      bgDataUrl: DEFAULT_INSTANCE_BG,
      description: 'Clean vanilla survival profile',
      mods: [],
      resourcepacks: [],
      shaderpacks: [],
      worlds: [
        { name: 'Survival Realm', lastPlayed: '2026-11-16 19:40', sizeMb: 48.2 },
      ],
    },
  ],
  servers: [
    { name: 'Hypixel Network', address: 'mc.hypixel.net' },
  ],
  bgDataUrl: '',
  bgIsVideo: false,
  skins: [],
  active_skin: '',
  accounts: {},
  remember: {},
  theme: 'Graphite',
  dl_threads: 24,
  discord_rpc: true,
  minimize_to_tray: false,
  minimize_on_launch: true,
  recent_servers: [],
  discovered_javas: [],
  screenshots: [],
  music: {
    tracks: [],
    volume: 0.6,
    shuffle: false,
    repeat: 'off',
    autoplay: false,
    auto_radio: true,
    mute_mc: true,
    last: '',
    queue: [],
  },
};
