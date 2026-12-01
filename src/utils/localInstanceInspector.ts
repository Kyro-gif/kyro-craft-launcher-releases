import { InstanceLoader, LocalFolderInspection } from '../types/launcher';
import { readImageFileAsDataUrl } from './canvasArt';

const MC_VER_RE = /\b(1\.\d{1,2}(?:\.\d{1,2})?)\b/;

function cleanInstanceName(raw: string): string {
  return raw.replace(/[^A-Za-z0-9 _.-]/g, '').trim();
}

function normalizeLoader(raw: string | number | undefined | null): InstanceLoader | null {
  if (typeof raw === 'number') {
    if (raw === 1) return 'Forge';
    if (raw === 4) return 'Fabric';
    if (raw === 5) return 'Quilt';
    if (raw === 6) return 'NeoForge';
    if (raw === 0) return 'Vanilla';
  }
  const strRaw = String(raw ?? '').trim();
  if (/^\d+$/.test(strRaw)) {
    const num = Number(strRaw);
    if (num === 1) return 'Forge';
    if (num === 4) return 'Fabric';
    if (num === 5) return 'Quilt';
    if (num === 6) return 'NeoForge';
    if (num === 0) return 'Vanilla';
  }
  const s = strRaw.toLowerCase().replace(/[\s_-]+/g, '');
  if (!s) return null;
  if (s === 'neoforge' || s === 'newforge' || s.includes('neoforge')) return 'NeoForge';
  if (s === 'fabric' || s.includes('fabric')) return 'Fabric';
  if (s === 'quilt' || s.includes('quilt')) return 'Quilt';
  if (s === 'forge' || s.includes('forge')) return 'Forge';
  if (s === 'vanilla') return 'Vanilla';
  return null;
}

function unescapePrismCfgValue(raw: string): string {
  let s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1);
  }
  return s.replace(/\\n/g, ' ').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
}

function parseVersionJsonMeta(
  meta: Record<string, any> | null,
  fallbackId = ''
): { id: string; mcVersion: string; loader: InstanceLoader | null; isModded: boolean } | null {
  if (!meta || typeof meta !== 'object') return null;
  const id = String(meta.id || fallbackId || '').trim();
  const idLow = id.toLowerCase();
  const inherits = String(meta.inheritsFrom || '').trim();
  const mainClass = String(meta.mainClass || '').toLowerCase();
  const libs = Array.isArray(meta.libraries)
    ? meta.libraries.map((l: any) => String(l?.name || '').toLowerCase()).join(' ')
    : '';
  const argsStr = `${JSON.stringify(meta.arguments || {})} ${String(meta.minecraftArguments || '')}`.toLowerCase();

  let detectedLoader: InstanceLoader | null = null;
  if (libs.includes('net.neoforged') || argsStr.includes('--fml.neoforgeversion') || idLow.includes('neoforge')) {
    detectedLoader = 'NeoForge';
  } else if (mainClass.includes('fabricmc') || libs.includes('net.fabricmc') || libs.includes('fabric-loader') || idLow.includes('fabric')) {
    detectedLoader = 'Fabric';
  } else if (mainClass.includes('quiltmc') || libs.includes('org.quiltmc') || libs.includes('quilt-loader') || idLow.includes('quilt')) {
    detectedLoader = 'Quilt';
  } else if (
    mainClass.includes('minecraftforge') ||
    mainClass.includes('cpw.mods.bootstraplauncher') ||
    mainClass.includes('cpw.mods.modlauncher') ||
    libs.includes('net.minecraftforge') ||
    argsStr.includes('fmltweaker') ||
    argsStr.includes('--fml.forgeversion') ||
    idLow.includes('forge')
  ) {
    detectedLoader = 'Forge';
  } else if (mainClass === 'net.minecraft.client.main.main' || (!inherits && MC_VER_RE.test(id))) {
    detectedLoader = 'Vanilla';
  }

  let detectedMc = '';
  if (inherits) {
    const m = inherits.match(MC_VER_RE);
    detectedMc = m ? m[1] : inherits;
  } else if (typeof meta.jar === 'string') {
    const m = meta.jar.match(MC_VER_RE);
    if (m) detectedMc = m[1];
  }
  if (!detectedMc && id) {
    const m = id.match(MC_VER_RE);
    if (m) detectedMc = m[1];
  }
  if (!detectedMc && typeof meta.assets === 'string') {
    const m = meta.assets.match(/^(1\.\d{1,2}(?:\.\d{1,2})?)$/);
    if (m) detectedMc = m[1];
  }

  return {
    id: id || fallbackId,
    mcVersion: detectedMc,
    loader: detectedLoader,
    isModded: Boolean(detectedLoader && detectedLoader !== 'Vanilla'),
  };
}

async function detectLoadersInJarCentralDirectory(file: File): Promise<InstanceLoader[]> {
  try {
    // ZIP central directory entry filenames live uncompressed near the end of the .jar
    const tailSize = Math.min(file.size, 65536);
    const tailBuf = await file.slice(file.size - tailSize, file.size).arrayBuffer();
    const text = new TextDecoder('latin1').decode(tailBuf).toLowerCase();
    const found: InstanceLoader[] = [];
    if (text.includes('fabric.mod.json')) found.push('Fabric');
    if (text.includes('quilt.mod.json')) found.push('Quilt');
    if (text.includes('meta-inf/neoforge.mods.toml')) found.push('NeoForge');
    if (text.includes('meta-inf/mods.toml') || text.includes('mcmod.info')) found.push('Forge');
    return found;
  } catch {
    return [];
  }
}

function pickRelativeSubpath(relPath: string): { root: string; sub: string } {
  const parts = relPath.split('/').filter(Boolean);
  const root = parts[0] || 'Imported Instance';
  const sub = parts.slice(1).join('/');
  return { root, sub };
}

function findGamePrefix(subPaths: string[]): string {
  const markers = ['mods/', 'config/', 'saves/', 'worlds/', 'resourcepacks/', 'shaderpacks/', 'options.txt', 'versions/', 'overrides/'];
  const hasRootMarker = subPaths.some((p) => {
    const low = p.toLowerCase();
    return markers.some((m) => low === m || low.startsWith(m));
  });
  if (hasRootMarker) return '';

  for (const cand of ['minecraft/', '.minecraft/']) {
    const hasChildMarker = subPaths.some((p) => {
      const low = p.toLowerCase();
      return markers.some((m) => low === `${cand}${m}` || low.startsWith(`${cand}${m}`));
    });
    if (hasChildMarker) return cand;
  }
  for (const cand of ['minecraft/', '.minecraft/']) {
    if (subPaths.some((p) => p.toLowerCase().startsWith(cand))) {
      return cand;
    }
  }
  return '';
}

async function readTextSafe(file: File | undefined): Promise<string> {
  if (!file) return '';
  try {
    return await file.text();
  } catch {
    return '';
  }
}

export async function inspectLocalFileList(fileList: FileList | File[]): Promise<LocalFolderInspection> {
  const files = Array.from(fileList || []);
  if (files.length === 0) {
    return {
      folderName: 'Empty Folder',
      folderPath: '',
      gameDir: '',
      suggestedName: 'Imported Instance',
      detectedSource: 'Local Folder',
      mcVersion: '1.20.4',
      mcVersionDetected: false,
      loader: 'Vanilla',
      loaderDetected: false,
      suggestedRam: 4,
      suggestedDesc: '',
      suggestedIconUrl: '',
      counts: { mods: 0, configs: 0, worlds: 0, resourcepacks: 0, shaderpacks: 0 },
      mods: [],
      worlds: [],
      hasMinecraftStructure: false,
      missingFields: ['empty'],
      needsPrompt: true,
      warnings: ['Selected folder contains no readable files.'],
      isEmpty: true,
    };
  }

  let rootName = 'Imported Instance';
  const entries: { sub: string; low: string; file: File }[] = [];
  for (const file of files) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const { root, sub } = pickRelativeSubpath(rel);
    if (root && rootName === 'Imported Instance') rootName = root;
    const cleanSub = sub || file.name;
    entries.push({ sub: cleanSub, low: cleanSub.toLowerCase(), file });
  }

  const gamePrefix = findGamePrefix(entries.map((e) => e.sub));
  const toGameRel = (low: string, raw: string) => {
    if (gamePrefix && low.startsWith(gamePrefix)) {
      return { low: low.slice(gamePrefix.length), raw: raw.slice(gamePrefix.length) };
    }
    return { low, raw };
  };

  const findExact = (names: string[]) =>
    entries.find((e) => names.includes(e.low))?.file ||
    entries.find((e) => names.includes(toGameRel(e.low, e.sub).low))?.file;

  // Read common launcher metadata files
  const profileJson = await readTextSafe(findExact(['profile.json']));
  const mrIndexJson = await readTextSafe(findExact(['modrinth.index.json']));
  const atlJson = await readTextSafe(findExact(['instance.json']));
  const mmcCfgText = await readTextSafe(findExact(['instance.cfg']));
  const mmcPackJson = await readTextSafe(findExact(['mmc-pack.json']));
  const cfManifestText = await readTextSafe(findExact(['manifest.json']));
  const cfJson = await readTextSafe(findExact(['minecraftinstance.json']));
  const launcherProfilesText = await readTextSafe(findExact(['launcher_profiles.json']));

  let detectedSource = 'Local Folder';
  let suggestedName = '';
  let mcVersion = '';
  let loader: InstanceLoader | null = null;
  let loaderVersion = '';
  let suggestedRam = 4;
  let suggestedDesc = '';
  let iconHintPath = '';
  let iconDataUrlHint = '';
  let iconRemoteUrlHint = '';
  let prismIconKey = '';
  let hasExplicitMeta = false;

  // 1) Modrinth App (profile.json / modrinth.index.json)
  if (profileJson) {
    try {
      const p = JSON.parse(profileJson);
      hasExplicitMeta = true;
      detectedSource = 'Modrinth';
      const rawProfName = p.name || p.metadata?.name;
      if (rawProfName) suggestedName = cleanInstanceName(String(rawProfName)) || suggestedName;
      mcVersion = String(p.metadata?.game_version || p.game_version || mcVersion || '').trim();
      const ml = normalizeLoader(p.metadata?.loader ?? p.loader);
      if (ml) loader = ml;
      loaderVersion = String(p.metadata?.loader_version || p.loader_version || '').trim();
      const rawMrIcon = p.icon_path || p.icon || p.metadata?.icon || p.metadata?.icon_url;
      if (rawMrIcon) {
        const sIcon = String(rawMrIcon).trim();
        if (sIcon.startsWith('http://') || sIcon.startsWith('https://') || sIcon.startsWith('data:image/')) {
          iconRemoteUrlHint = sIcon;
        } else {
          iconHintPath = sIcon.replace(/\\/g, '/').toLowerCase();
        }
      }
      if (p.metadata?.description) suggestedDesc = String(p.metadata.description).trim().slice(0, 160);
      const mrMaxMem = Number(p.memory?.maximum || p.java?.maximum_memory);
      if (mrMaxMem >= 1024) suggestedRam = Math.max(1, Math.min(16, Math.round(mrMaxMem / 1024)));
    } catch {
      // ignore invalid JSON
    }
  }
  if (mrIndexJson) {
    try {
      const idx = JSON.parse(mrIndexJson);
      hasExplicitMeta = true;
      if (detectedSource === 'Local Folder') detectedSource = 'Modrinth';
      if (!suggestedName && idx.name) suggestedName = cleanInstanceName(String(idx.name)) || suggestedName;
      const deps = idx.dependencies || {};
      if (!mcVersion && deps.minecraft) mcVersion = String(deps.minecraft).trim();
      if (!loader) {
        if (deps['fabric-loader'] || deps.fabric) {
          loader = 'Fabric';
          loaderVersion = String(deps['fabric-loader'] || deps.fabric);
        } else if (deps.neoforge) {
          loader = 'NeoForge';
          loaderVersion = String(deps.neoforge);
        } else if (deps.forge) {
          loader = 'Forge';
          loaderVersion = String(deps.forge);
        } else if (deps['quilt-loader'] || deps.quilt) {
          loader = 'Quilt';
          loaderVersion = String(deps['quilt-loader'] || deps.quilt);
        } else if (deps.minecraft) {
          loader = 'Vanilla';
        }
      }
      if (!suggestedDesc && idx.summary) suggestedDesc = String(idx.summary).trim().slice(0, 160);
    } catch {
      // ignore invalid JSON
    }
  }

  // 2) ATLauncher (instance.json)
  if (atlJson) {
    try {
      const a = JSON.parse(atlJson);
      if (a.launcher || a.id) {
        hasExplicitMeta = true;
        detectedSource = 'ATLauncher';
        if (a.launcher?.name) suggestedName = cleanInstanceName(String(a.launcher.name)) || suggestedName;
        if (!mcVersion && a.id) mcVersion = String(a.id).trim();
        const lv = a.launcher?.loaderVersion;
        if (lv) {
          const ml = normalizeLoader(lv.type || lv.name);
          if (ml) loader = ml;
          if (lv.version) loaderVersion = String(lv.version);
        } else if (!loader && a.launcher?.vanillaInstance) {
          loader = 'Vanilla';
        }
        if (a.launcher?.description) {
          suggestedDesc = String(a.launcher.description).trim().slice(0, 160);
        }
        const maxMemMb = Number(a.launcher?.java?.maximumMemory || a.launcher?.maximumMemory);
        if (maxMemMb >= 1024) {
          suggestedRam = Math.max(1, Math.min(16, Math.round(maxMemMb / 1024)));
        }
      }
    } catch {
      // ignore
    }
  }

  // 3) Prism Launcher / MultiMC (instance.cfg + mmc-pack.json)
  if (mmcCfgText || mmcPackJson) {
    hasExplicitMeta = true;
    detectedSource = 'Prism / MultiMC';
    if (mmcCfgText) {
      for (const line of mmcCfgText.split(/\r?\n/)) {
        const eq = line.indexOf('=');
        if (eq === -1) continue;
        const k = line.slice(0, eq).trim();
        const v = unescapePrismCfgValue(line.slice(eq + 1));
        if (k === 'name' && v) suggestedName = cleanInstanceName(v) || suggestedName;
        if (k === 'IntendedVersion' && v && !mcVersion) mcVersion = v;
        if (k === 'iconKey' && v) prismIconKey = v.toLowerCase();
        if (k === 'MaxMemAlloc' && Number(v) >= 1024) {
          suggestedRam = Math.max(1, Math.min(16, Math.round(Number(v) / 1024)));
        }
        if (k === 'notes' && v && !suggestedDesc) {
          suggestedDesc = v.slice(0, 160);
        }
      }
    }
    if (mmcPackJson) {
      try {
        const pack = JSON.parse(mmcPackJson);
        let hasMinecraftComp = false;
        for (const comp of pack.components || []) {
          const uid = String(comp.uid || '').toLowerCase();
          const cachedName = String(comp.cachedName || '').toLowerCase();
          if (uid === 'net.minecraft' && comp.version) {
            mcVersion = String(comp.version).trim();
            hasMinecraftComp = true;
          } else if (uid.includes('fabric-loader') || cachedName.includes('fabric loader')) {
            loader = 'Fabric';
            loaderVersion = String(comp.version || '');
          } else if (uid.includes('quilt-loader') || cachedName.includes('quilt loader')) {
            loader = 'Quilt';
            loaderVersion = String(comp.version || '');
          } else if (uid.includes('neoforged') || uid.includes('neoforge') || cachedName.includes('neoforge')) {
            loader = 'NeoForge';
            loaderVersion = String(comp.version || '');
          } else if (uid.includes('minecraftforge') || cachedName === 'forge') {
            loader = 'Forge';
            loaderVersion = String(comp.version || '');
          }
        }
        if (hasMinecraftComp && !loader) {
          loader = 'Vanilla';
        }
      } catch {
        // ignore
      }
    }
  }

  // 4) CurseForge (manifest.json + minecraftinstance.json)
  if (cfManifestText) {
    try {
      const m = JSON.parse(cfManifestText);
      if (m && (m.minecraft || m.manifestType === 'minecraftModpack')) {
        hasExplicitMeta = true;
        detectedSource = 'CurseForge';
        if (!suggestedName && m.name) suggestedName = cleanInstanceName(String(m.name)) || suggestedName;
        if (!mcVersion && m.minecraft?.version) {
          mcVersion = String(m.minecraft.version).trim();
        }
        const modLoaders = Array.isArray(m.minecraft?.modLoaders) ? m.minecraft.modLoaders : [];
        const primary = modLoaders.find((x: any) => x && x.primary) || modLoaders[0];
        if (!loader && primary?.id) {
          const ml = normalizeLoader(primary.id);
          if (ml) loader = ml;
          const parts = String(primary.id).split('-');
          if (parts.length >= 2 && !loaderVersion) {
            loaderVersion = parts.slice(1).join('-');
          }
        } else if (!loader && m.minecraft?.version && modLoaders.length === 0) {
          loader = 'Vanilla';
        }
        if (!suggestedDesc && m.author) {
          suggestedDesc = `CurseForge pack by ${String(m.author).trim()}${m.version ? ` (v${m.version})` : ''}`.slice(0, 160);
        }
      }
    } catch {
      // ignore
    }
  }

  if (cfJson) {
    try {
      const cf = JSON.parse(cfJson);
      if (cf && (cf.baseModLoader !== undefined || cf.gameVersion !== undefined || cf.profileImagePath !== undefined || cf.installedModpack !== undefined)) {
        hasExplicitMeta = true;
        detectedSource = 'CurseForge';
        if (cf.name) suggestedName = cleanInstanceName(String(cf.name)) || suggestedName;
        if (!mcVersion && (cf.gameVersion || cf.baseModLoader?.minecraftVersion)) {
          mcVersion = String(cf.gameVersion || cf.baseModLoader?.minecraftVersion).trim();
        }
        if (!loader && cf.baseModLoader) {
          const ml = normalizeLoader(cf.baseModLoader.type ?? cf.baseModLoader.name);
          if (ml) loader = ml;
          if (!loaderVersion) {
            const rawLv = String(cf.baseModLoader.forgeVersion || cf.baseModLoader.name || '').trim();
            const dashIdx = rawLv.indexOf('-');
            loaderVersion = dashIdx > -1 ? rawLv.slice(dashIdx + 1) : rawLv;
          }
        } else if (!loader && cf.gameVersion && cf.baseModLoader === null) {
          loader = 'Vanilla';
        }
        const cfMem = Number(cf.allocatedMemory);
        if (cfMem >= 1024) suggestedRam = Math.max(1, Math.min(16, Math.round(cfMem / 1024)));
        if (!iconHintPath && cf.profileImagePath) {
          iconHintPath = String(cf.profileImagePath).replace(/\\/g, '/').toLowerCase();
        }
        if (!iconRemoteUrlHint && cf.installedModpack?.thumbnailUrl) {
          iconRemoteUrlHint = String(cf.installedModpack.thumbnailUrl).trim();
        }
      }
    } catch {
      // ignore
    }
  }

  // 5) Vanilla / Standard Launcher Profiles (launcher_profiles.json)
  let preferredProfileVersionId = '';
  if (launcherProfilesText) {
    try {
      const lp = JSON.parse(launcherProfilesText);
      if (lp?.profiles && typeof lp.profiles === 'object') {
        const profilesObj = lp.profiles as Record<string, any>;
        const selectedKey = lp.selectedProfile;
        let chosen = selectedKey && profilesObj[selectedKey] ? profilesObj[selectedKey] : null;
        if (!chosen) {
          const cands = Object.values(profilesObj).filter((p: any) => p && typeof p === 'object' && p.lastVersionId && p.type !== 'latest-snapshot');
          cands.sort((a: any, b: any) => Date.parse(b.lastUsed || '0') - Date.parse(a.lastUsed || '0'));
          chosen = cands[0] || null;
        }
        if (chosen) {
          hasExplicitMeta = true;
          const rawLast = String(chosen.lastVersionId || '').trim();
          if (rawLast && !rawLast.toLowerCase().startsWith('latest-')) {
            preferredProfileVersionId = rawLast;
            if (!mcVersion && MC_VER_RE.test(rawLast)) {
              const m = rawLast.match(MC_VER_RE);
              if (m) mcVersion = m[1];
            }
            if (!loader) {
              const ml = normalizeLoader(rawLast);
              if (ml) loader = ml;
            }
          }
          if (!suggestedName && chosen.name && chosen.name !== 'latest-release') {
            suggestedName = cleanInstanceName(String(chosen.name)) || suggestedName;
          }
          if (!iconDataUrlHint && typeof chosen.icon === 'string' && chosen.icon.startsWith('data:image/')) {
            iconDataUrlHint = chosen.icon;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  // Inspect contents inside game folder (supporting both mods/ and overrides/mods/)
  const mods: { filename: string; name: string; enabled: boolean; sizeKb: number }[] = [];
  const modFileRefs: File[] = [];
  const configFiles = new Set<string>();
  const worldFolders = new Map<string, { sizeBytes: number; lastModified: number }>();
  const resourcePacks = new Set<string>();
  const shaderPacks = new Set<string>();
  const versionJsonFiles: { idHint: string; file: File }[] = [];
  const rootJsonCandidates: { idHint: string; file: File }[] = [];
  let hasOptionsTxt = false;

  const metaJsonNames = new Set([
    'profile.json',
    'modrinth.index.json',
    'instance.json',
    'mmc-pack.json',
    'manifest.json',
    'minecraftinstance.json',
    'launcher_profiles.json',
  ]);

  for (const e of entries) {
    const { low, raw } = toGameRel(e.low, e.sub);

    if (low === 'options.txt') hasOptionsTxt = true;

    if (low.startsWith('mods/') || low.startsWith('overrides/mods/')) {
      const prefixLen = low.startsWith('mods/') ? 'mods/'.length : 'overrides/mods/'.length;
      const rest = raw.slice(prefixLen);
      if (!rest.includes('/') && (rest.toLowerCase().endsWith('.jar') || rest.toLowerCase().endsWith('.jar.disabled'))) {
        const enabled = rest.toLowerCase().endsWith('.jar');
        mods.push({
          filename: rest,
          name: rest.replace(/\.jar\.disabled$/i, '').replace(/\.jar$/i, ''),
          enabled,
          sizeKb: Math.max(1, Math.round(e.file.size / 1024)),
        });
        modFileRefs.push(e.file);
      }
    } else if (low.startsWith('config/') || low.startsWith('overrides/config/')) {
      const prefixLen = low.startsWith('config/') ? 'config/'.length : 'overrides/config/'.length;
      const rest = raw.slice(prefixLen);
      if (rest) configFiles.add(rest);
    } else if (low.startsWith('saves/') || low.startsWith('worlds/')) {
      const prefixLen = low.startsWith('saves/') ? 'saves/'.length : 'worlds/'.length;
      const rest = raw.slice(prefixLen);
      const parts = rest.split('/').filter(Boolean);
      if (parts.length >= 2) {
        const wName = parts[0];
        const prev = worldFolders.get(wName) || { sizeBytes: 0, lastModified: 0 };
        prev.sizeBytes += e.file.size;
        prev.lastModified = Math.max(prev.lastModified, e.file.lastModified || 0);
        worldFolders.set(wName, prev);
      }
    } else if (low.startsWith('resourcepacks/')) {
      const top = raw.slice('resourcepacks/'.length).split('/')[0];
      if (top) resourcePacks.add(top);
    } else if (low.startsWith('shaderpacks/')) {
      const top = raw.slice('shaderpacks/'.length).split('/')[0];
      if (top) shaderPacks.add(top);
    } else if (low.startsWith('versions/') && low.endsWith('.json')) {
      const rest = raw.slice('versions/'.length);
      const parts = rest.split('/').filter(Boolean);
      if (parts.length === 2 || parts.length === 1) {
        const idHint = parts[0].replace(/\.json$/i, '');
        versionJsonFiles.push({ idHint, file: e.file });
      }
    } else if (!low.includes('/') && low.endsWith('.json') && !metaJsonNames.has(low)) {
      rootJsonCandidates.push({ idHint: raw.replace(/\.json$/i, ''), file: e.file });
    }
  }

  mods.sort((a, b) => a.name.localeCompare(b.name));

  const worlds = Array.from(worldFolders.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, info]) => ({
      name,
      lastPlayed: info.lastModified ? new Date(info.lastModified).toISOString().slice(0, 16).replace('T', ' ') : 'Imported',
      sizeMb: Math.max(0.1, Number((info.sizeBytes / (1024 * 1024)).toFixed(1))),
    }));

  // 6) Parse versions/*.json (plus root version .json if picked directly)
  const parsedVersions: { id: string; mcVersion: string; loader: InstanceLoader | null; isModded: boolean }[] = [];
  const jsonSources = versionJsonFiles.length > 0 ? versionJsonFiles : rootJsonCandidates;
  for (const vf of jsonSources.slice(0, 20)) {
    const rawTxt = await readTextSafe(vf.file);
    if (!rawTxt) continue;
    try {
      const parsedObj = JSON.parse(rawTxt);
      if (versionJsonFiles.length === 0 && !(parsedObj?.mainClass || parsedObj?.inheritsFrom || Array.isArray(parsedObj?.libraries))) {
        continue;
      }
      const meta = parseVersionJsonMeta(parsedObj, vf.idHint);
      if (meta) parsedVersions.push(meta);
    } catch {
      // ignore invalid json
    }
  }

  parsedVersions.sort((a, b) => {
    const aPref = preferredProfileVersionId && a.id === preferredProfileVersionId ? 1 : 0;
    const bPref = preferredProfileVersionId && b.id === preferredProfileVersionId ? 1 : 0;
    if (aPref !== bPref) return bPref - aPref;
    if (a.isModded !== b.isModded) return a.isModded ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  let detectedVersionId = preferredProfileVersionId || '';
  if (parsedVersions.length > 0) {
    const best = parsedVersions[0];
    if (!detectedVersionId) detectedVersionId = best.id;
    if (!loader && best.loader) loader = best.loader;
    if (!mcVersion && best.mcVersion) mcVersion = best.mcVersion;
  }

  // Deep-inspect mod JAR ZIP central directories + filenames when loader/version is missing
  if ((!loader || !mcVersion) && modFileRefs.length > 0) {
    if (!loader) {
      const scores: Record<'Fabric' | 'Quilt' | 'NeoForge' | 'Forge', number> = {
        Fabric: 0,
        Quilt: 0,
        NeoForge: 0,
        Forge: 0,
      };
      for (const f of modFileRefs.slice(0, 16)) {
        const jarLoaders = await detectLoadersInJarCentralDirectory(f);
        const weight = jarLoaders.length === 1 ? 3 : 1;
        for (const jl of jarLoaders) {
          if (jl === 'Fabric' || jl === 'Quilt' || jl === 'NeoForge' || jl === 'Forge') {
            scores[jl] += weight;
          }
        }
      }
      const joinedNames = mods.map((m) => m.filename.toLowerCase()).join(' ');
      if (joinedNames.includes('neoforge')) scores.NeoForge += 4;
      if (joinedNames.includes('fabric-api') || joinedNames.includes('fabric-') || joinedNames.includes('-fabric')) scores.Fabric += 2;
      if (joinedNames.includes('quilt') || joinedNames.includes('qsl')) scores.Quilt += 2;
      if (joinedNames.includes('forge') && !joinedNames.includes('neoforge')) scores.Forge += 2;

      const ranked = (Object.entries(scores) as ['Fabric' | 'Quilt' | 'NeoForge' | 'Forge', number][]).sort((a, b) => b[1] - a[1]);
      if (ranked[0] && ranked[0][1] > 0) {
        loader = ranked[0][0];
      }
    }
    if (!mcVersion) {
      for (const mod of mods) {
        const m = mod.filename.match(MC_VER_RE);
        if (m) {
          mcVersion = m[1];
          break;
        }
      }
    }
  }

  if (!suggestedName) {
    if (/^\.?minecraft$/i.test(rootName)) {
      suggestedName = mcVersion ? `Minecraft ${mcVersion}` : 'Minecraft';
    } else {
      suggestedName = cleanInstanceName(rootName) || 'Imported Instance';
    }
  }

  // Pick custom logo image if present inside folder
  let suggestedIconUrl = '';
  const prismIconCandidates =
    prismIconKey && prismIconKey !== 'default'
      ? [prismIconKey, `${prismIconKey}.png`, `${prismIconKey}.jpg`, `${prismIconKey}.webp`]
      : [];
  const iconCandidates = [
    ...(iconHintPath ? [iconHintPath, iconHintPath.split('/').pop() || ''] : []),
    ...prismIconCandidates,
    'icon.png',
    'icon.jpg',
    'icon.jpeg',
    'icon.webp',
    'pack.png',
    'logo.png',
    'thumbnail.png',
    'cover.png',
    'minecraft/icon.png',
    '.minecraft/icon.png',
  ].filter(Boolean);

  let iconFile: File | undefined;
  for (const cand of iconCandidates) {
    iconFile = entries.find((e) => e.low === cand || e.low.endsWith(`/${cand}`))?.file;
    if (iconFile) break;
  }
  if (!iconFile) {
    iconFile = entries.find(
      (e) =>
        !e.low.includes('/') &&
        /\.(png|jpe?g|webp|gif)$/i.test(e.low) &&
        e.file.size < 6 * 1024 * 1024
    )?.file;
  }
  if (iconFile) {
    suggestedIconUrl = await readImageFileAsDataUrl(iconFile, 512).catch(() => '');
  }
  if (!suggestedIconUrl) {
    suggestedIconUrl = iconDataUrlHint || iconRemoteUrlHint || '';
  }

  const hasMinecraftStructure =
    mods.length > 0 ||
    configFiles.size > 0 ||
    worlds.length > 0 ||
    resourcePacks.size > 0 ||
    shaderPacks.size > 0 ||
    parsedVersions.length > 0 ||
    hasOptionsTxt ||
    hasExplicitMeta ||
    detectedSource !== 'Local Folder';

  if (!loader && hasMinecraftStructure && mods.length === 0) {
    loader = 'Vanilla';
  }

  const mcVersionDetected = Boolean(mcVersion);
  const loaderDetected = Boolean(loader);
  const finalLoader: InstanceLoader = loader || (mods.length > 0 ? 'Fabric' : 'Vanilla');
  const finalMcVer = mcVersion || '1.20.4';

  const missingFields: string[] = [];
  if (!hasMinecraftStructure) missingFields.push('structure');
  if (!suggestedName) missingFields.push('name');
  if (!mcVersionDetected) missingFields.push('mcVersion');
  if (!loaderDetected) missingFields.push('loader');

  const needsPrompt = !hasMinecraftStructure || !suggestedName || !mcVersionDetected || !loaderDetected;

  const warnings: string[] = [];
  if (!hasMinecraftStructure) {
    warnings.push(
      'No Minecraft subfolders (mods, config, saves, versions) or launcher metadata were found in this folder. You can still customize the details below or pick another folder.'
    );
  } else {
    if (!mcVersionDetected) {
      warnings.push('Minecraft version could not be detected automatically — please select the version below.');
    }
    if (!loaderDetected) {
      warnings.push('Mod loader could not be identified confidently from metadata or mods — please verify below.');
    }
  }

  if (!suggestedDesc) {
    const parts: string[] = [];
    if (mods.length) parts.push(`${mods.length} mod${mods.length === 1 ? '' : 's'}`);
    if (worlds.length) parts.push(`${worlds.length} world${worlds.length === 1 ? '' : 's'}`);
    if (resourcePacks.size) parts.push(`${resourcePacks.size} pack${resourcePacks.size === 1 ? '' : 's'}`);
    suggestedDesc = parts.length
      ? `Imported from ${detectedSource} (${parts.join(', ')})`
      : `Imported from ${detectedSource}`;
  }

  const displayRoot = `~/LocalInstances/${rootName}`;
  const cleanGameSub = gamePrefix.replace(/\/$/, '');
  const displayGameDir = cleanGameSub ? `${displayRoot}/${cleanGameSub}` : displayRoot;

  return {
    folderName: rootName,
    folderPath: displayRoot,
    gameDir: displayGameDir,
    suggestedName,
    detectedSource,
    mcVersion: finalMcVer,
    mcVersionDetected,
    loader: finalLoader,
    loaderDetected,
    loaderVersion: loaderVersion || undefined,
    detectedVersionId: detectedVersionId || undefined,
    suggestedRam,
    suggestedDesc: suggestedDesc.slice(0, 160),
    suggestedIconUrl,
    counts: {
      mods: mods.length,
      configs: configFiles.size,
      worlds: worlds.length,
      resourcepacks: resourcePacks.size,
      shaderpacks: shaderPacks.size,
    },
    mods,
    worlds,
    hasMinecraftStructure,
    missingFields,
    needsPrompt,
    warnings,
    isEmpty: !hasMinecraftStructure && entries.length === 0,
  };
}
