import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import { DEFAULT_OFFLINE_NEWS, JavaRuntimeEntry, McNewsItem, OnlineTrack } from '../types/launcher';
import { getRelatedFallbackTracks, searchFallbackYoutubeCatalog } from '../data/youtubeMusicCatalog';

export interface SystemInfoPayload {
  totalRamMb: number;
  availableRamMb: number;
  totalRamGb: number;
  availableRamGb: number;
  recommendedRamGb: number;
  lowRamMode: boolean;
  os: string;
  arch: string;
  javas: JavaRuntimeEntry[];
}

export interface SkinSearchItem {
  id: string;
  name: string;
  source: string;
  textureUrl: string;
  dataUrl?: string | null;
}

export interface SkinSearchResultSet {
  ok: boolean;
  query: string;
  exactIgn: boolean;
  results: SkinSearchItem[];
  message?: string | null;
}

export interface SaveSkinResponse {
  ok: boolean;
  savedPath?: string;
  dataUrl: string;
  message: string;
}

export interface SkinLookupResponse {
  ok: boolean;
  notFound: boolean;
  username: string;
  dataUrl?: string | null;
  message?: string | null;
}

export interface LaunchPayload {
  instanceName: string;
  version: string;
  mcVersion: string;
  loader: string;
  ramGb: number;
  gameDir: string;
  username: string;
  uuid: string;
  javaPath?: string;
  jvmArgs?: string;
  width?: number;
  height?: number;
  fullscreen?: boolean;
  server?: string;
  quickPlay?: boolean;
  minimizeOnLaunch?: boolean;
}

export interface LaunchResponse {
  ok: boolean;
  pid?: number | null;
  javaPath: string;
  commandPreview: string;
  message: string;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (typeof isTauri === 'function' && isTauri()) return true;
  } catch {
    // fallback to global runtime detection
  }
  return Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

export async function fetchMinecraftNewsBridge(): Promise<{
  source: 'LIVE' | 'OFFLINE';
  items: McNewsItem[];
}> {
  if (isTauriRuntime()) {
    try {
      const res = await invoke<{ ok: boolean; source: string; items: McNewsItem[] }>(
        'fetch_minecraft_news'
      );
      if (res?.items?.length) {
        return {
          source: res.source === 'LIVE' ? 'LIVE' : 'OFFLINE',
          items: res.items,
        };
      }
    } catch {
      // fall through to offline fallback
    }
  }

  try {
    const res = await fetch('/api/mc/news');
    const data = await res.json();
    if (data?.ok && Array.isArray(data.items) && data.items.length > 0) {
      return { source: 'LIVE', items: data.items };
    }
  } catch {
    // offline
  }

  return { source: 'OFFLINE', items: DEFAULT_OFFLINE_NEWS };
}

export function isValidMinecraftIgn(query: string): boolean {
  return /^[A-Za-z0-9_]{3,16}$/.test(query.trim());
}

export function encodeSkinGalleryQuery(query: string): string {
  return encodeURIComponent(query.trim().replace(/\s+/g, ' ')).replace(/%20/g, '+');
}

export function getSkindexSearchUrl(query: string): string {
  const q = encodeSkinGalleryQuery(query);
  return q ? `https://www.minecraftskins.com/search/skin/${q}/1/` : 'https://www.minecraftskins.com';
}

export function getNameMcSearchUrl(query: string): string {
  const q = encodeSkinGalleryQuery(query);
  return q ? `https://namemc.com/search?q=${q}` : 'https://namemc.com/minecraft-skins';
}

export async function searchSkinsCatalogBridge(query: string): Promise<SkinSearchResultSet> {
  const clean = query.trim().replace(/\s+/g, ' ');
  const exactIgn = isValidMinecraftIgn(clean);
  if (!clean) {
    return {
      ok: false,
      query: '',
      exactIgn: false,
      results: [],
      message: 'Enter a Minecraft username or skin keyword to search.',
    };
  }

  if (isTauriRuntime()) {
    try {
      return await invoke<SkinSearchResultSet>('search_skins', { query: clean });
    } catch {
      return {
        ok: false,
        query: clean,
        exactIgn,
        results: [],
        message: `Could not search skins for '${clean}' right now.`,
      };
    }
  }

  try {
    const res = await fetch(`/api/skins/search?q=${encodeURIComponent(clean)}`);
    const data = await res.json();
    if (data && Array.isArray(data.results)) {
      return {
        ok: Boolean(data.ok),
        query: data.query || clean,
        exactIgn: Boolean(data.exactIgn),
        results: data.results,
        message: data.message,
      };
    }
  } catch {
    // offline / fallback
  }

  return {
    ok: false,
    query: clean,
    exactIgn,
    results: [],
    message: `No skins found for '${clean}'.`,
  };
}

export async function saveSkinToInstanceBridge(params: {
  gameDir: string;
  skinName: string;
  playerUsername: string;
  skinSrc: string;
}): Promise<SaveSkinResponse> {
  if (isTauriRuntime()) {
    try {
      return await invoke<SaveSkinResponse>('save_skin_to_instance', {
        gameDir: params.gameDir,
        skinName: params.skinName,
        playerUsername: params.playerUsername,
        skinSrc: params.skinSrc,
      });
    } catch (err: any) {
      return {
        ok: false,
        dataUrl: params.skinSrc.startsWith('data:image/png;base64,') ? params.skinSrc : '',
        message: err?.message || String(err),
      };
    }
  }

  let dataUrl = params.skinSrc;
  if (!dataUrl.startsWith('data:image/png;base64,')) {
    try {
      const res = await fetch(`/api/skins/fetch-png?url=${encodeURIComponent(params.skinSrc)}`);
      const data = await res.json();
      if (data?.ok && data.dataUrl) {
        dataUrl = data.dataUrl;
      }
    } catch {
      // fall through
    }
  }

  return {
    ok: Boolean(dataUrl),
    savedPath: `${params.gameDir}/CustomSkinLoader/LocalSkin/skins/${params.skinName.replace(/\s+/g, '_')}.png`,
    dataUrl,
    message: `Applied '${params.skinName}' and queued for CustomSkinLoader.`,
  };
}

export async function searchSkinBridge(username: string): Promise<SkinLookupResponse> {
  const clean = username.trim();
  if (!clean) {
    return {
      ok: false,
      notFound: true,
      username: clean,
      message: 'Enter a Minecraft username first.',
    };
  }
  if (!isValidMinecraftIgn(clean)) {
    return {
      ok: false,
      notFound: true,
      username: clean,
      message: `Exact IGN lookup requires 3–16 letters, numbers, or underscores.`,
    };
  }

  const catalog = await searchSkinsCatalogBridge(clean);
  const exactHit = catalog.results.find(
    (item) => item.source === 'Exact IGN' && (item.dataUrl || item.textureUrl)
  );
  if (exactHit && exactHit.dataUrl) {
    return {
      ok: true,
      notFound: false,
      username: exactHit.name || clean,
      dataUrl: exactHit.dataUrl,
    };
  }

  if (!isTauriRuntime()) {
    try {
      const res = await fetch(`/api/skins/lookup?username=${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (data?.ok && data.dataUrl) {
        return {
          ok: true,
          notFound: false,
          username: data.username || clean,
          dataUrl: data.dataUrl,
        };
      }
    } catch {
      // ignore
    }
  }

  return {
    ok: false,
    notFound: true,
    username: clean,
    message: catalog.message || `Skin not found for '${clean}'. Showing fallback preview.`,
  };
}

export async function getSystemInfoBridge(): Promise<SystemInfoPayload> {
  if (isTauriRuntime()) {
    return await invoke<SystemInfoPayload>('get_system_info');
  }

  const navMem = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0);
  const totalRamGb = navMem > 0 ? navMem : 8;
  const totalRamMb = Math.round(totalRamGb * 1024);
  const recommendedRamGb =
    totalRamGb <= 4.5 ? 2 : totalRamGb <= 6.5 ? 3 : totalRamGb <= 10.5 ? 4 : 6;

  return {
    totalRamMb,
    availableRamMb: Math.round(totalRamMb * 0.65),
    totalRamGb,
    availableRamGb: Math.round(totalRamGb * 0.65 * 10) / 10,
    recommendedRamGb,
    lowRamMode: totalRamGb <= 6.5,
    os: 'web',
    arch: 'x86_64',
    javas: [],
  };
}

export async function launchMinecraftBridge(req: LaunchPayload): Promise<LaunchResponse> {
  return await invoke<LaunchResponse>('launch_minecraft', { req });
}

export interface InstallStatusPayload {
  installed: boolean;
  resolvedVersion: string | null;
  instanceExists: boolean;
  versionDir: string;
}

export interface InstallVersionResponse {
  ok: boolean;
  resolvedVersion: string;
  jarCount: number;
  message: string;
}

export interface DeleteFilesResponse {
  ok: boolean;
  removedPaths: string[];
  message: string;
}

export async function checkInstanceInstalledBridge(params: {
  gameDir: string;
  version: string;
  mcVersion: string;
  loader: string;
}): Promise<InstallStatusPayload> {
  if (!isTauriRuntime()) {
    return {
      installed: true,
      resolvedVersion: params.version || params.mcVersion,
      instanceExists: true,
      versionDir: params.gameDir,
    };
  }
  return await invoke<InstallStatusPayload>('check_instance_installed', {
    gameDir: params.gameDir,
    version: params.version,
    mcVersion: params.mcVersion,
    loader: params.loader,
  });
}

export async function installMinecraftVersionBridge(
  req: LaunchPayload
): Promise<InstallVersionResponse> {
  if (!isTauriRuntime()) {
    return {
      ok: true,
      resolvedVersion: req.version || req.mcVersion,
      jarCount: 0,
      message: `Prepared ${req.instanceName} (${req.mcVersion}, ${req.loader}) in preview mode.`,
    };
  }
  return await invoke<InstallVersionResponse>('install_minecraft_version', { req });
}

export async function deleteInstanceFilesBridge(params: {
  gameDir: string;
  version: string;
  mcVersion: string;
  loader: string;
  deleteInstanceDir: boolean;
  deleteVersionDir: boolean;
}): Promise<DeleteFilesResponse> {
  if (!isTauriRuntime()) {
    return {
      ok: true,
      removedPaths: [],
      message: 'Removed in preview mode.',
    };
  }
  return await invoke<DeleteFilesResponse>('delete_instance_files', {
    gameDir: params.gameDir,
    version: params.version,
    mcVersion: params.mcVersion,
    loader: params.loader,
    deleteInstanceDir: params.deleteInstanceDir,
    deleteVersionDir: params.deleteVersionDir,
  });
}

export async function killMinecraftBridge(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return await invoke<boolean>('kill_minecraft');
}

export async function openFolderBridge(path: string): Promise<{ ok: boolean; error?: string }> {
  if (!isTauriRuntime()) {
    return {
      ok: false,
      error: `Desktop folder opening (${path}) runs inside the Tauri desktop app.`,
    };
  }
  try {
    await invoke('open_folder', { path });
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export async function openExternalUrlBridge(url: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await openUrl(url);
      return;
    } catch {
      // fallback
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export interface ContentSearchHit {
  source?: 'modrinth' | 'curseforge';
  contentType?: string;
  project_id: string;
  slug: string;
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

export interface ContentSearchResponse {
  hits: ContentSearchHit[];
  total_hits: number;
  fallbackUsed?: boolean;
  error?: string | null;
}

export interface CurseForgeSearchParams {
  contentType: 'mod' | 'modpack' | 'resourcepack' | 'shader';
  query: string;
  mcVersion: string;
  loader: string;
  explicitVersion: boolean;
  explicitLoader: boolean;
  sort: string;
  offset: number;
}

export interface ModrinthSearchParams {
  contentType: 'mod' | 'modpack' | 'resourcepack' | 'shader';
  query: string;
  mcVersion: string;
  loader?: string;
  shaderLoader?: string;
  sort: string;
  offset: number;
}

export async function searchCurseForgeBridge(
  params: CurseForgeSearchParams
): Promise<ContentSearchResponse> {
  const cleanQuery = params.query.trim().replace(/\s+/g, ' ');
  const isModpack = params.contentType === 'modpack';
  const sendMcVersion = isModpack
    ? params.explicitVersion && params.mcVersion !== 'All'
      ? params.mcVersion
      : 'All'
    : params.mcVersion;
  const sendLoader = isModpack
    ? params.explicitLoader && params.loader && params.loader !== 'All'
      ? params.loader
      : ''
    : params.loader === 'All'
      ? ''
      : params.loader;

  if (isTauriRuntime()) {
    try {
      const res = await invoke<ContentSearchResponse>('search_curseforge', {
        req: {
          contentType: params.contentType,
          query: cleanQuery,
          mcVersion: sendMcVersion,
          loader: sendLoader,
          explicitVersion: params.explicitVersion,
          explicitLoader: params.explicitLoader,
          sort: params.sort,
          offset: params.offset,
        },
      });
      return {
        hits: Array.isArray(res?.hits) ? res.hits : [],
        total_hits: Number(res?.total_hits) || 0,
        fallbackUsed: Boolean(res?.fallbackUsed),
        error: res?.error ?? null,
      };
    } catch (err: unknown) {
      const message =
        typeof err === 'string'
          ? err
          : err instanceof Error
            ? err.message
            : String(err);
      return {
        hits: [],
        total_hits: 0,
        error: message,
      };
    }
  }

  const qs = new URLSearchParams({
    provider: 'curseforge',
    contentType: params.contentType,
    query: cleanQuery,
    mcVersion: sendMcVersion,
    loader: sendLoader,
    explicitVersion: String(params.explicitVersion),
    explicitLoader: String(params.explicitLoader),
    sort: params.sort,
    offset: String(params.offset),
  });
  const res = await fetch(`/api/content/search?${qs}`);
  const data = await res.json();
  return {
    hits: Array.isArray(data?.hits) ? data.hits : [],
    total_hits: Number(data?.total_hits) || 0,
    fallbackUsed: Boolean(data?.fallbackUsed),
    error: data?.error ?? null,
  };
}

export async function searchModrinthBridge(
  params: ModrinthSearchParams
): Promise<ContentSearchResponse> {
  const cleanQuery = params.query.trim().replace(/\s+/g, ' ');
  const loader = params.loader && params.loader !== 'All' ? params.loader : '';

  if (isTauriRuntime()) {
    let index = 'downloads';
    if (params.sort === 'Popular') index = cleanQuery ? 'relevance' : 'downloads';
    else if (params.sort === 'Most downloaded') index = 'downloads';
    else if (params.sort === 'Newest') index = 'newest';
    else if (params.sort === 'Recently updated') index = 'updated';

    const facets: string[][] = [[`project_type:${params.contentType}`]];
    const useMcFilter = Boolean(params.mcVersion) && params.mcVersion.toLowerCase() !== 'all';
    if (useMcFilter) facets.push([`versions:${params.mcVersion}`]);
    const loaderSlug = loader.trim().toLowerCase();
    if (
      (params.contentType === 'mod' || params.contentType === 'modpack') &&
      ['fabric', 'forge', 'neoforge', 'quilt'].includes(loaderSlug)
    ) {
      facets.push([`categories:${loaderSlug}`]);
    } else if (params.contentType === 'shader' && params.shaderLoader) {
      const mrShaderCat =
        params.shaderLoader.toLowerCase() === 'oculus'
          ? 'iris'
          : params.shaderLoader.toLowerCase();
      if (['iris', 'optifine', 'canvas', 'vanilla'].includes(mrShaderCat)) {
        facets.push([`categories:${mrShaderCat}`]);
      }
    }

    const qs = new URLSearchParams({
      query: cleanQuery,
      facets: JSON.stringify(facets),
      limit: '20',
      offset: String(params.offset),
      index,
    });
    const res = await fetch(`https://api.modrinth.com/v2/search?${qs}`);
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return {
        hits: [],
        total_hits: 0,
        error: `Modrinth HTTP ${res.status}: ${body}`,
      };
    }
    const data = await res.json();
    const hits: ContentSearchHit[] = (Array.isArray(data?.hits) ? data.hits : []).map(
      (h: any) => {
        const cats: string[] = Array.isArray(h.categories) ? h.categories : [];
        const inferredLoader = cats.includes('neoforge')
          ? 'NeoForge'
          : cats.includes('fabric')
            ? 'Fabric'
            : cats.includes('forge')
              ? 'Forge'
              : cats.includes('quilt')
                ? 'Quilt'
                : loader;
        const vers: string[] = Array.isArray(h.versions) ? h.versions : [];
        const latestVer = vers.length ? vers[vers.length - 1] : '';
        return {
          source: 'modrinth',
          contentType: params.contentType,
          project_id: h.project_id,
          slug: h.slug,
          title: h.title,
          author: h.author || 'Unknown',
          description: h.description || '',
          downloads: Number(h.downloads) || 0,
          icon_url: h.icon_url || '',
          categories: cats,
          mcVersion: useMcFilter ? params.mcVersion : latestVer,
          loader: inferredLoader,
          pageUrl: `https://modrinth.com/${params.contentType}/${h.slug || h.project_id}`,
        };
      }
    );
    return {
      hits,
      total_hits: Number(data?.total_hits) || hits.length,
    };
  }

  const qs = new URLSearchParams({
    provider: 'modrinth',
    contentType: params.contentType,
    query: cleanQuery,
    mcVersion: params.mcVersion || 'All',
    loader,
    ...(params.shaderLoader ? { shaderLoader: params.shaderLoader } : {}),
    sort: params.sort,
    offset: String(params.offset),
  });
  const res = await fetch(`/api/content/search?${qs}`);
  const data = await res.json();
  return {
    hits: Array.isArray(data?.hits) ? data.hits : [],
    total_hits: Number(data?.total_hits) || 0,
    fallbackUsed: Boolean(data?.fallbackUsed),
    error: data?.error ?? null,
  };
}

export async function enrichCuratedShadersBridge(
  ids: string[]
): Promise<Record<string, { icon_url: string; downloads: number; loaders: string[] }>> {
  if (!ids.length) return {};
  try {
    if (isTauriRuntime()) {
      const res = await fetch(
        `https://api.modrinth.com/v2/projects?ids=${encodeURIComponent(JSON.stringify(ids))}`
      );
      if (!res.ok) return {};
      const arr = await res.json();
      const projects: Record<string, { icon_url: string; downloads: number; loaders: string[] }> = {};
      if (Array.isArray(arr)) {
        for (const p of arr) {
          if (p?.id) {
            projects[p.id] = {
              icon_url: p.icon_url || '',
              downloads: Number(p.downloads) || 0,
              loaders: Array.isArray(p.loaders) ? p.loaders : [],
            };
          }
        }
      }
      return projects;
    }
    const res = await fetch(`/api/shaders/catalog?ids=${encodeURIComponent(ids.join(','))}`);
    const data = await res.json();
    return data?.ok && data.projects ? data.projects : {};
  } catch {
    return {};
  }
}

export async function searchYoutubeMusicBridge(
  query: string
): Promise<{ tracks: OnlineTrack[]; fallbackUsed: boolean }> {
  const clean = query.trim().replace(/\s+/g, ' ');
  let tracks: OnlineTrack[] = [];
  let fallbackUsed = false;

  if (isTauriRuntime()) {
    try {
      const res = await invoke<OnlineTrack[]>('search_youtube', { query: clean });
      if (Array.isArray(res)) {
        tracks = res.map((t) => ({
          ...t,
          source: 'youtube' as const,
          type: 'video' as const,
          genre: t.genre || (clean || undefined),
        }));
      }
    } catch {
      // fall through to curated fallback catalog
    }
  } else {
    try {
      const res = await fetch(`/api/music/yt/search?q=${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (data?.ok && Array.isArray(data.tracks)) {
        tracks = data.tracks.filter((t: OnlineTrack) => t && t.id && t.type !== 'playlist');
        fallbackUsed = Boolean(data.fallbackUsed);
      }
    } catch {
      // fall through to curated fallback catalog
    }
  }

  if (tracks.length === 0) {
    fallbackUsed = true;
    tracks = searchFallbackYoutubeCatalog(clean, 14);
  } else if (tracks.length < 5) {
    const seen = new Set(tracks.map((t) => t.id));
    for (const fb of searchFallbackYoutubeCatalog(clean, 12)) {
      if (!seen.has(fb.id)) {
        seen.add(fb.id);
        tracks.push(fb);
      }
    }
  }

  return { tracks, fallbackUsed };
}

export async function relatedYoutubeMusicBridge(params: {
  currentTrack: OnlineTrack;
  seedQuery?: string;
  excludeIds: string[];
  excludeTitles: string[];
  count?: number;
}): Promise<OnlineTrack[]> {
  const count = Math.min(15, Math.max(1, params.count || 8));
  const seed = (params.seedQuery || params.currentTrack.genre || '').trim();
  const seen = new Set<string>([params.currentTrack.id, ...params.excludeIds]);
  const excludedTitles = new Set<string>(
    [params.currentTrack.title, ...params.excludeTitles]
      .map((t) => String(t || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const picks: OnlineTrack[] = [];

  if (isTauriRuntime()) {
    try {
      const res = await invoke<OnlineTrack[]>('related_youtube_music', {
        req: {
          videoId: params.currentTrack.id,
          title: params.currentTrack.title,
          artist: params.currentTrack.artist,
          seedQuery: seed || null,
          excludeIds: Array.from(seen),
          limit: count,
        },
      });
      if (Array.isArray(res)) {
        for (const t of res) {
          if (t?.id && !seen.has(t.id)) {
            seen.add(t.id);
            picks.push({ ...t, source: 'youtube', type: 'video', genre: t.genre || (seed || undefined) });
          }
        }
      }
    } catch {
      // supplement with curated fallback
    }
  } else {
    try {
      const res = await fetch('/api/music/yt/related', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentTrack: params.currentTrack,
          seedQuery: seed,
          excludeIds: Array.from(seen),
          excludeTitles: Array.from(excludedTitles),
          count,
        }),
      });
      const data = await res.json();
      const batch: OnlineTrack[] = Array.isArray(data?.tracks)
        ? data.tracks
        : data?.track
          ? [data.track]
          : [];
      for (const t of batch) {
        if (t?.id && !seen.has(t.id)) {
          seen.add(t.id);
          picks.push({ ...t, source: 'youtube', type: 'video', genre: t.genre || (seed || undefined) });
        }
      }
    } catch {
      // supplement with curated fallback
    }
  }

  if (picks.length < count) {
    const fb = getRelatedFallbackTracks(
      params.currentTrack,
      seed,
      seen,
      excludedTitles,
      count - picks.length
    );
    for (const t of fb) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        picks.push(t);
      }
    }
  }

  return picks.slice(0, count);
}

export async function resolveYoutubeAudioBridge(videoId: string): Promise<{
  ok: boolean;
  mode: 'audio' | 'embed';
  videoId: string;
  streamUrl?: string;
  length?: number | null;
}> {
  if (isTauriRuntime()) {
    try {
      const res = await invoke<{
        ok: boolean;
        mode: string;
        videoId: string;
        streamUrl?: string | null;
        length?: number | null;
      }>('resolve_youtube_audio', { videoId });
      if (res?.ok) {
        return {
          ok: true,
          mode: res.mode === 'audio' && res.streamUrl ? 'audio' : 'embed',
          videoId: res.videoId || videoId,
          streamUrl: res.streamUrl || undefined,
          length: res.length ?? null,
        };
      }
    } catch {
      // fall through to embed
    }
    return { ok: true, mode: 'embed', videoId };
  }

  try {
    const res = await fetch(`/api/music/yt/resolve?id=${encodeURIComponent(videoId)}`);
    const data = await res.json();
    if (data?.ok) {
      return {
        ok: true,
        mode: data.mode === 'audio' && data.streamUrl ? 'audio' : 'embed',
        videoId: data.videoId || videoId,
        streamUrl: data.streamUrl,
        length: data.length ?? null,
      };
    }
  } catch {
    // fall through to embed
  }
  return { ok: true, mode: 'embed', videoId };
}

export async function subscribeMinecraftEvents(handlers: {
  onLog: (line: string, stream: string) => void;
  onExit: (code: number | null, killed: boolean) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  const unlistenLog: UnlistenFn = await listen<{ line: string; stream: string }>(
    'mc-log',
    (ev) => handlers.onLog(ev.payload.line, ev.payload.stream)
  );
  const unlistenExit: UnlistenFn = await listen<{ code: number | null; killed: boolean }>(
    'mc-exit',
    (ev) => handlers.onExit(ev.payload.code ?? null, Boolean(ev.payload.killed))
  );
  return () => {
    unlistenLog();
    unlistenExit();
  };
}
