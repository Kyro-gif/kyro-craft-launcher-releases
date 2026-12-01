import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import net from 'net';
import ytSearch from 'yt-search';
import { Ytdl, chooseFormat } from '@distube/ytdl-core';
import { getRelatedFallbackTracks, searchFallbackYoutubeCatalog } from './src/data/youtubeMusicCatalog';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USER_AGENT = 'KyroCraftLauncher/8.0 (personal project)';
const ytStreamCache = new Map<string, { url: string; mime: string; expiresAt: number }>();

const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.darkness.services',
];

const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yewtu.be',
  'https://iv.ggtyler.dev',
];

const CF_CLASS_IDS: Record<string, number> = {
  mod: 6,
  modpack: 4471,
  resourcepack: 12,
  shader: 6552,
};

const CF_MODLOADER_TYPES: Record<string, number> = {
  Vanilla: 0,
  Forge: 1,
  Fabric: 4,
  Quilt: 5,
  NeoForge: 6,
};

function canonicalizeLoaderName(raw: unknown, fallback = 'Vanilla'): string {
  const s = String(raw || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!s) return fallback;
  if (s === 'neoforge' || s === 'newforge' || s.includes('neoforge')) return 'NeoForge';
  if (s === 'fabric' || s.includes('fabric')) return 'Fabric';
  if (s === 'quilt' || s.includes('quilt')) return 'Quilt';
  if (s === 'forge' || s.includes('forge')) return 'Forge';
  if (s === 'vanilla') return 'Vanilla';
  return fallback;
}

function getModrinthLoaderSlug(rawLoader: unknown): string {
  const canon = canonicalizeLoaderName(rawLoader, '');
  if (canon === 'NeoForge') return 'neoforge';
  if (canon === 'Fabric') return 'fabric';
  if (canon === 'Forge') return 'forge';
  if (canon === 'Quilt') return 'quilt';
  return '';
}

function getCfModLoaderType(rawLoader: unknown): number {
  const canon = canonicalizeLoaderName(rawLoader, '');
  return CF_MODLOADER_TYPES[canon] || 0;
}

function normalizeSearchText(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.+-]+/gu, ' ')
    .replace(/\s+/g, ' ');
}

function levenshteinDistance(a: string, b: string): number {
  const al = a.length;
  const bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;
  const dp: number[] = Array.from({ length: bl + 1 }, (_, i) => i);
  for (let i = 1; i <= al; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= bl; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[bl];
}

function scoreKeywordRelevance(
  item: { title?: string; slug?: string; description?: string; aliases?: string[] },
  query: string
): number {
  const q = normalizeSearchText(query);
  if (!q) return 0;
  const qCompact = q.replace(/\s+/g, '');
  const title = normalizeSearchText(item.title);
  const titleCompact = title.replace(/\s+/g, '');
  const slug = normalizeSearchText(item.slug);
  const slugCompact = slug.replace(/[\s-]+/g, '');
  const desc = normalizeSearchText(item.description);
  const aliases = (item.aliases || []).map((a) => normalizeSearchText(a));
  const tokens = q.split(/\s+/).filter(Boolean);
  const titleWords = title.split(/\s+/).filter(Boolean);

  let score = 0;
  if (title === q || slug === q || aliases.includes(q)) score += 1200;
  else if (titleCompact === qCompact || slugCompact === qCompact || aliases.some((a) => a.replace(/\s+/g, '') === qCompact)) {
    score += 1100;
  } else if (title.startsWith(q) || slug.startsWith(q)) score += 700;
  else if (title.includes(q) || titleCompact.includes(qCompact) || aliases.some((a) => a.includes(q))) {
    score += 480;
  } else if (desc.includes(q)) score += 90;

  let tokenHits = 0;
  for (const tok of tokens) {
    if (title.includes(tok) || slug.includes(tok) || aliases.some((a) => a.includes(tok))) {
      score += 140;
      tokenHits++;
    } else if (tok.length >= 4) {
      const maxEdits = tok.length >= 7 ? 2 : 1;
      const fuzzyMatch = titleWords.some((w) => Math.abs(w.length - tok.length) <= maxEdits && levenshteinDistance(w, tok) <= maxEdits);
      if (fuzzyMatch) {
        score += 85;
        tokenHits++;
      } else if (desc.includes(tok)) {
        score += 30;
        tokenHits++;
      }
    } else if (desc.includes(tok)) {
      score += 30;
      tokenHits++;
    }
  }
  if (tokens.length > 1 && tokenHits === tokens.length) {
    score += 260;
  }
  return score;
}

interface BuiltinModpackEntry {
  project_id: string;
  slug: string;
  title: string;
  author: string;
  description: string;
  downloads: number;
  mcVersion: string;
  loader: string;
  icon_url: string;
  pageUrl: string;
  aliases: string[];
}

const POPULAR_CURSEFORGE_MODPACKS: BuiltinModpackEntry[] = [
  {
    project_id: '925200',
    slug: 'all-the-mods-10',
    title: 'All the Mods 10 - ATM10',
    author: 'ATMTeam',
    description: 'The flagship All the Mods 10 kitchen-sink NeoForge modpack for Minecraft 1.21.1 with hundreds of tech, magic, and exploration mods.',
    downloads: 9850000,
    mcVersion: '1.21.1',
    loader: 'NeoForge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/1039/64/256/256/638564142290184182.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/all-the-mods-10',
    aliases: ['atm10', 'atm 10', 'all the mods 10', 'allthemods10', 'all the mod 10'],
  },
  {
    project_id: '715572',
    slug: 'all-the-mods-9',
    title: 'All the Mods 9 - ATM9',
    author: 'ATMTeam',
    description: 'Massive 1.20.1 kitchen-sink Forge modpack packed with Create, Mekanism, Applied Energistics 2, GregTech, and ATM Star endgame.',
    downloads: 14200000,
    mcVersion: '1.20.1',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/830/212/256/256/638221039531438016.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/all-the-mods-9',
    aliases: ['atm9', 'atm 9', 'all the mods 9', 'allthemods9', 'all the mod 9'],
  },
  {
    project_id: '1011898',
    slug: 'all-the-mods-9-to-the-sky',
    title: 'All the Mods 9 - To the Sky - atm9sky',
    author: 'ATMTeam',
    description: 'Skyblock edition of All the Mods 9 for Minecraft 1.20.1 Forge with Ex Deorum, Mystical Agriculture, and quests.',
    downloads: 3400000,
    mcVersion: '1.20.1',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/992/546/256/256/638509459656614390.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/all-the-mods-9-to-the-sky',
    aliases: ['atm9sky', 'atm9 sky', 'all the mods 9 to the sky'],
  },
  {
    project_id: '1072242',
    slug: 'better-mc-neoforge-bmc5',
    title: 'Better MC [NEOFORGE] - BMC5',
    author: 'LunaPixelStudios',
    description: 'How Minecraft 1.21.1 should be: new dimensions, bosses, dungeons, quests, and performance mods on NeoForge.',
    downloads: 4600000,
    mcVersion: '1.21.1',
    loader: 'NeoForge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/1054/69/256/256/638582154994024001.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/better-mc-neoforge-bmc5',
    aliases: ['bmc5', 'better mc 5', 'bettermc', 'better minecraft'],
  },
  {
    project_id: '869571',
    slug: 'better-mc-forge-bmc4',
    title: 'Better MC [FORGE] - BMC4',
    author: 'LunaPixelStudios',
    description: 'Feature-rich exploration & adventure Forge modpack for 1.20.1 with Aether, Twilight Forest, and custom quests.',
    downloads: 18500000,
    mcVersion: '1.20.1',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/827/587/256/256/638216622014637418.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/better-mc-forge-bmc4',
    aliases: ['bmc4', 'better mc', 'better minecraft', 'bettermc'],
  },
  {
    project_id: '285109',
    slug: 'rlcraft',
    title: 'RLCraft',
    author: 'Shivaxi',
    description: 'Pure survival & hardcore fantasy RPG modpack with dragons, temperature, thirst, dynamic combat, and roguelike dungeons.',
    downloads: 29400000,
    mcVersion: '1.12.2',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/138/272/256/256/636518061490801134.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/rlcraft',
    aliases: ['rl craft', 'rlcrft', 'rlcraft'],
  },
  {
    project_id: '600201',
    slug: 'dawncraft',
    title: 'DawnCraft - Echoes of Legends',
    author: 'bstylia14',
    description: 'Soulslike action RPG Forge modpack featuring custom bosses, reputation quests, parrying combat, and hand-crafted structures.',
    downloads: 11200000,
    mcVersion: '1.18.2',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/793/582/256/256/638152950819053159.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/dawn-craft',
    aliases: ['dawncraft', 'dawn craft'],
  },
  {
    project_id: '855250',
    slug: 'prominence-ii-rpg',
    title: 'Prominence II: Hasturian Era',
    author: 'LunaPixelStudios',
    description: 'Story-driven RPG Fabric modpack with talent trees, Spell Engine classes, custom bosses, and multiplayer progression.',
    downloads: 9100000,
    mcVersion: '1.20.1',
    loader: 'Fabric',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/924/595/256/256/638396197723476818.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/prominence-ii-rpg',
    aliases: ['prominence 2', 'prominence ii', 'prominence'],
  },
  {
    project_id: '392761',
    slug: 'the-pixelmon-modpack',
    title: 'The Pixelmon Modpack',
    author: 'PixelmonMod',
    description: 'Official Pixelmon Forge modpack to catch, battle, and explore Pokémon worlds in Minecraft.',
    downloads: 16800000,
    mcVersion: '1.16.5',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/284/538/256/256/637294720312142317.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/the-pixelmon-modpack',
    aliases: ['pixelmon', 'pokemon'],
  },
  {
    project_id: '1162540',
    slug: 'cobblemon-official-modpack',
    title: 'Cobblemon Official Modpack [NeoForge]',
    author: 'Cobblemon',
    description: 'Official Cobblemon 1.6 NeoForge modpack for 1.21.1 with optimizations, shaders support, and quality-of-life mods.',
    downloads: 3200000,
    mcVersion: '1.21.1',
    loader: 'NeoForge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/1141/54/256/256/638700399523285402.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/cobblemon-official-modpack-neoforge',
    aliases: ['cobblemon', 'coblemon', 'pokemon'],
  },
  {
    project_id: '699840',
    slug: 'ftb-stoneblock-3',
    title: 'FTB StoneBlock 3',
    author: 'FTB',
    description: 'Underground automation & questing Forge modpack featuring Create, Botania, Chickens, and EMC progression.',
    downloads: 4800000,
    mcVersion: '1.18.2',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/636/867/256/256/638030031521942450.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/ftb-stoneblock-3',
    aliases: ['stoneblock 3', 'sb3', 'stone block 3'],
  },
  {
    project_id: '296062',
    slug: 'skyfactory-4',
    title: 'SkyFactory 4',
    author: 'Darkosto',
    description: 'Classic SkyFactory automation modpack featuring Sky Orchards, Prestiges, and dozens of custom world types.',
    downloads: 12900000,
    mcVersion: '1.12.2',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/199/627/256/256/636908777346722279.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/skyfactory-4',
    aliases: ['skyfactory 4', 'sf4', 'sky factory 4'],
  },
  {
    project_id: '884880',
    slug: 'all-of-fabric-7',
    title: 'All of Fabric 7 - AOF7',
    author: 'TeamAOF',
    description: 'Large 1.20.1 Fabric kitchen-sink modpack with Modern Industrialization, Spectrum, Ad Astra, and quests.',
    downloads: 2900000,
    mcVersion: '1.20.1',
    loader: 'Fabric',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/846/375/256/256/638246890462849257.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/all-of-fabric-7',
    aliases: ['aof7', 'all of fabric 7'],
  },
  {
    project_id: '892382',
    slug: 'ciscos-adventure-rpg-ultimate',
    title: "Cisco's Fantasy Medieval RPG [Ultimate]",
    author: 'ciscogaminggg',
    description: 'High-difficulty RPG Forge modpack with Origins, Apotheosis gear, custom bosses, and scaling difficulty.',
    downloads: 6100000,
    mcVersion: '1.19.2',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/860/468/256/256/638269926846646670.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/ciscos-adventure-rpg-ultimate',
    aliases: ['cisco rpg', 'ciscos fantasy medieval rpg'],
  },
  {
    project_id: '650265',
    slug: 'create-astral',
    title: 'Create: Astral',
    author: 'Laskyyy',
    description: 'Space-age engineering Fabric modpack built around Create, Ad Astra, Tech Reborn, and custom planet progression.',
    downloads: 3700000,
    mcVersion: '1.18.2',
    loader: 'Fabric',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/622/579/256/256/638011906964803667.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/create-astral',
    aliases: ['create astral'],
  },
  {
    project_id: '886352',
    slug: 'valhelsia-6',
    title: 'Valhelsia 6',
    author: 'ValhelsiaTeam',
    description: 'Balanced 1.20.1 Forge modpack blending Create, Mekanism, Ars Nouveau, Botania, and enhanced worldgen.',
    downloads: 2400000,
    mcVersion: '1.20.1',
    loader: 'Forge',
    icon_url: 'https://media.forgecdn.net/avatars/thumbnails/852/119/256/256/638255583084391871.png',
    pageUrl: 'https://www.curseforge.com/minecraft/modpacks/valhelsia-6',
    aliases: ['valhelsia 6', 'valhelsia'],
  },
];

function searchBuiltinModpacks(query: string, mcVersion: string, loader: string) {
  const cleanQ = normalizeSearchText(query);
  const mcFilter = mcVersion && mcVersion.toLowerCase() !== 'all' ? mcVersion : '';
  const loaderFilter = canonicalizeLoaderName(loader, '');

  const scoreAndMap = (list: BuiltinModpackEntry[]) => {
    const scored = list
      .map((entry) => ({
        entry,
        score: cleanQ ? scoreKeywordRelevance(entry, cleanQ) : entry.downloads,
      }))
      .filter((x) => (cleanQ ? x.score >= 60 : true))
      .sort((a, b) => b.score - a.score || b.entry.downloads - a.entry.downloads);

    return scored.map(({ entry }) => ({
      source: 'curseforge',
      contentType: 'modpack',
      project_id: entry.project_id,
      slug: entry.slug,
      title: entry.title,
      author: entry.author,
      description: entry.description,
      downloads: entry.downloads,
      icon_url: entry.icon_url,
      mcVersion: entry.mcVersion,
      loader: entry.loader,
      pageUrl: entry.pageUrl,
    }));
  };

  let filtered = POPULAR_CURSEFORGE_MODPACKS.filter((p) => {
    if (loaderFilter && p.loader.toLowerCase() !== loaderFilter.toLowerCase()) return false;
    if (mcFilter && p.mcVersion !== mcFilter) return false;
    return true;
  });

  let hits = scoreAndMap(filtered);
  if (hits.length === 0 && (mcFilter || loaderFilter)) {
    filtered = POPULAR_CURSEFORGE_MODPACKS.filter((p) =>
      loaderFilter ? p.loader.toLowerCase() === loaderFilter.toLowerCase() : true
    );
    hits = scoreAndMap(filtered);
    if (hits.length === 0) {
      hits = scoreAndMap(POPULAR_CURSEFORGE_MODPACKS);
    }
  }
  return hits;
}

function encodeVarInt(value: number): Buffer {
  const bytes: number[] = [];
  let v = value >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    bytes.push(b);
  } while (v !== 0);
  return Buffer.from(bytes);
}

function readVarInt(buf: Buffer, offset = 0): { value: number; length: number } | null {
  let numRead = 0;
  let result = 0;
  let byte = 0;
  do {
    if (offset + numRead >= buf.length) return null;
    byte = buf[offset + numRead];
    result |= (byte & 0x7f) << (7 * numRead);
    numRead++;
    if (numRead > 5) return null;
  } while ((byte & 0x80) !== 0);
  return { value: result, length: numRead };
}

function tcpMinecraftPing(address: string, timeoutMs = 4500): Promise<{
  online: boolean;
  playersOnline: number;
  playersMax: number;
  motd: string;
  latencyMs: number;
} | null> {
  return new Promise((resolve) => {
    const raw = String(address || '').trim();
    const lastColon = raw.lastIndexOf(':');
    const host = lastColon > -1 && !raw.endsWith(']') ? raw.slice(0, lastColon) : raw;
    const port = lastColon > -1 && !raw.endsWith(']') ? (parseInt(raw.slice(lastColon + 1), 10) || 25565) : 25565;
    if (!host) {
      resolve(null);
      return;
    }

    const startTime = Date.now();
    const socket = net.createConnection({ host, port });
    let chunks = Buffer.alloc(0);
    let settled = false;
    let measuredLatency = 1;

    const done = (res: { online: boolean; playersOnline: number; playersMax: number; motd: string; latencyMs: number } | null) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch {}
      resolve(res);
    };

    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => done(null));
    socket.on('error', () => done(null));

    socket.on('connect', () => {
      measuredLatency = Math.max(1, Date.now() - startTime);
      const hostBuf = Buffer.from(host, 'utf8');
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(port, 0);
      const handshakeBody = Buffer.concat([
        Buffer.from([0x00]),
        encodeVarInt(765),
        encodeVarInt(hostBuf.length),
        hostBuf,
        portBuf,
        encodeVarInt(1),
      ]);
      const handshakePacket = Buffer.concat([encodeVarInt(handshakeBody.length), handshakeBody]);
      const statusReq = Buffer.from([0x01, 0x00]);
      socket.write(Buffer.concat([handshakePacket, statusReq]));
    });

    socket.on('data', (chunk) => {
      chunks = Buffer.concat([chunks, chunk]);
      const pktLen = readVarInt(chunks, 0);
      if (!pktLen || chunks.length < pktLen.length + pktLen.value) return;
      try {
        let off = pktLen.length;
        const pktId = readVarInt(chunks, off);
        if (!pktId || pktId.value !== 0) return done(null);
        off += pktId.length;
        const jsonLen = readVarInt(chunks, off);
        if (!jsonLen) return done(null);
        off += jsonLen.length;
        const jsonStr = chunks.subarray(off, off + jsonLen.value).toString('utf8');
        const info = JSON.parse(jsonStr);
        const online = Number(info?.players?.online ?? 0);
        const max = Number(info?.players?.max ?? 0);
        let motd = '';
        if (typeof info?.description === 'string') motd = info.description;
        else if (info?.description?.text) motd = info.description.text;
        else if (Array.isArray(info?.description?.extra)) {
          motd = info.description.extra.map((x: any) => x.text || '').join('');
        }
        motd = motd.replace(/§[0-9a-fk-or]/gi, '').trim();
        done({
          online: true,
          playersOnline: online,
          playersMax: max,
          motd,
          latencyMs: measuredLatency,
        });
      } catch {
        done(null);
      }
    });
  });
}

function extractYoutubeId(input: string): string {
  const s = (input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/|\/live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}

function extractYoutubePlaylistId(input: string): string {
  const s = (input || '').trim();
  if (!s) return '';
  if (/^(PL|OLAK|UU|LL|FL)[A-Za-z0-9_-]{10,}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    if (u.hostname.includes('youtube.com') || u.hostname.includes('youtu.be')) {
      const list = u.searchParams.get('list');
      if (list && /^[A-Za-z0-9_-]{10,}$/.test(list)) return list;
    }
  } catch {
    // not a URL
  }
  return '';
}

function parseDurationText(txt: string): number | null {
  const parts = String(txt || '').trim().split(':').map((n) => parseInt(n, 10));
  if (!parts.length || parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0];
}

function walkYoutubePlaylistData(initialData: any, listId: string) {
  const seen = new Set<string>();
  const tracks: any[] = [];

  function pushTrack(id: string, title: string, artist: string, length: number | null, thumb: string) {
    if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id) || seen.has(id)) return;
    seen.add(id);
    tracks.push({
      source: 'youtube',
      type: 'video',
      id,
      title: title || `Track (${id})`,
      artist: String(artist || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
      length: Number(length) || null,
      thumbnail: thumb || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${id}&list=${encodeURIComponent(listId)}`,
    });
  }

  function walk(node: any) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node.lockupViewModel && node.lockupViewModel.contentId) {
      const lv = node.lockupViewModel;
      const id = String(lv.contentId);
      const lm = lv.metadata?.lockupMetadataViewModel;
      const title = String(lm?.title?.content || '');
      const artist = String(
        lm?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || 'YouTube'
      );
      const badges = lv.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges || [];
      const durText = String(badges[0]?.thumbnailBadgeViewModel?.text || '');
      const sources = lv.contentImage?.thumbnailViewModel?.image?.sources || [];
      const thumb = String(sources[sources.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
      pushTrack(id, title, artist, parseDurationText(durText), thumb);
      return;
    }
    if (node.playlistVideoRenderer && node.playlistVideoRenderer.videoId) {
      const pvr = node.playlistVideoRenderer;
      const id = String(pvr.videoId);
      const title = String(pvr.title?.runs?.[0]?.text || pvr.title?.simpleText || '');
      const artist = String(pvr.shortBylineText?.runs?.[0]?.text || 'YouTube');
      const length = Number(pvr.lengthSeconds) || parseDurationText(String(pvr.lengthText?.simpleText || ''));
      const thumbs = pvr.thumbnail?.thumbnails || [];
      const thumb = String(thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
      pushTrack(id, title, artist, length, thumb);
      return;
    }
    for (const k of Object.keys(node)) {
      walk(node[k]);
    }
  }

  walk(initialData);
  return tracks;
}

async function fetchYoutubePlaylistTracks(listId: string) {
  const cleanListId = String(listId || '').trim();
  if (!cleanListId) throw new Error('Invalid playlist ID');

  // 1) Parse YouTube playlist page ytInitialData (handles 2025/2026 lockupViewModel & legacy renderers)
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(cleanListId)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const html = await res.text();
      const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s) || html.match(/var ytInitialData = (\{.*?\});/);
      if (m && m[1]) {
        const initialData = JSON.parse(m[1]);
        const parsed = walkYoutubePlaylistData(initialData, cleanListId);
        if (parsed.length > 0) return parsed;
      }
    }
  } catch {
    // fall through to yt-search fallback
  }

  // 2) Secondary fallback via yt-search({ listId })
  try {
    const pl: any = await (ytSearch as any)({ listId: cleanListId });
    const videos = Array.isArray(pl?.videos) ? pl.videos : [];
    if (videos.length > 0) {
      return videos
        .filter((v: any) => v && v.videoId)
        .map((v: any) => ({
          source: 'youtube',
          type: 'video',
          id: String(v.videoId),
          title: String(v.title || 'Untitled'),
          artist: String(v.author?.name || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
          length: Number(v.duration?.seconds || v.seconds) || null,
          thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${v.videoId}&list=${encodeURIComponent(cleanListId)}`,
        }));
    }
  } catch {
    // handled below
  }

  throw new Error('Playlist is private, empty, or unavailable.');
}

function mapPlaylistResults(playlists: any[]) {
  return (playlists || [])
    .filter((p: any) => p && p.listId && Number(p.videoCount) > 0 && !/^RD/i.test(String(p.listId)))
    .slice(0, 4)
    .map((p: any) => ({
      source: 'youtube',
      type: 'playlist',
      id: `pl:${p.listId}`,
      listId: String(p.listId),
      title: String(p.title || 'YouTube Playlist'),
      artist: String(p.author?.name || 'YouTube Playlist'),
      videoCount: Number(p.videoCount) || 0,
      length: null,
      thumbnail: String(p.thumbnail || p.image || ''),
      url: String(p.url || `https://www.youtube.com/playlist?list=${p.listId}`),
    }));
}

async function upstreamJson(url: string, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '2mb' }));

  // -------------------------------------------------------------------
  // Live Minecraft / Modrinth / Server / Skin / Music Proxies
  // -------------------------------------------------------------------
  app.get('/api/mc/versions', async (_req, res) => {
    try {
      const manifest = await upstreamJson('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json');
      const versions = (manifest.versions || []).map((v: any) => ({ id: v.id, type: v.type }));
      res.json({ ok: true, versions });
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err?.message || 'Mojang manifest unavailable' });
    }
  });

  app.get('/api/mc/news', async (_req, res) => {
    const pushUnique = (list: any[], seen: Set<string>, item: any) => {
      const k = String(item.title || '').trim().toLowerCase();
      if (!k || seen.has(k)) return;
      seen.add(k);
      list.push(item);
    };

    try {
      const [newsRes, patchRes] = await Promise.allSettled([
        upstreamJson('https://launchercontent.mojang.com/v2/news.json', 6000),
        upstreamJson('https://launchercontent.mojang.com/v2/javaPatchNotes.json', 6000),
      ]);

      const newsEntries: any[] =
        newsRes.status === 'fulfilled' && Array.isArray((newsRes.value as any)?.entries)
          ? (newsRes.value as any).entries
          : [];
      const patchEntries: any[] =
        patchRes.status === 'fulfilled' && Array.isArray((patchRes.value as any)?.entries)
          ? (patchRes.value as any).entries
          : [];

      const items: any[] = [];
      const seen = new Set<string>();

      const sortedPatches = patchEntries
        .slice()
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      const latestRel = sortedPatches.find((e) => String(e.type || '').toLowerCase() === 'release');
      const latestSnap = sortedPatches.find((e) => String(e.type || '').toLowerCase() !== 'release');

      if (latestRel) {
        pushUnique(items, seen, {
          id: `patch-${latestRel.version || latestRel.title}`,
          badge: 'RELEASE',
          title: latestRel.title || `Minecraft ${latestRel.version || 'Release'}`,
          date: String(latestRel.date || '').slice(0, 10),
          summary: String(latestRel.shortText || '').trim() || 'Official Minecraft: Java Edition release update.',
          url: 'https://www.minecraft.net/en-us/articles',
        });
      }
      if (latestSnap) {
        pushUnique(items, seen, {
          id: `patch-${latestSnap.version || latestSnap.title}`,
          badge: 'SNAPSHOT',
          title: latestSnap.title || `Minecraft ${latestSnap.version || 'Snapshot'}`,
          date: String(latestSnap.date || '').slice(0, 10),
          summary: String(latestSnap.shortText || '').trim() || 'Latest Minecraft: Java Edition snapshot preview.',
          url: 'https://www.minecraft.net/en-us/articles',
        });
      }

      const sortedJavaNews = newsEntries
        .filter((e) => {
          const cat = String(e.category || '');
          const nt = Array.isArray(e.newsType) ? e.newsType.join(' ') : '';
          return /java/i.test(cat) || /\bjava\b/i.test(nt);
        })
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

      for (const e of sortedJavaNews) {
        if (items.length >= 4) break;
        const rawTag = `${e.tag || ''} ${e.title || ''}`.toLowerCase();
        pushUnique(items, seen, {
          id: e.id || `news-${e.title}`,
          badge: /snapshot|preview|pre-release|rc\d/.test(rawTag) ? 'SNAPSHOT' : 'RELEASE',
          title: String(e.title || '').trim(),
          date: String(e.date || '').slice(0, 10),
          summary: String(e.text || '').trim() || 'Minecraft news article on minecraft.net.',
          url: String(e.readMoreLink || 'https://www.minecraft.net/en-us/articles'),
        });
      }

      if (items.length === 0) {
        const manifest: any = await upstreamJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', 6000);
        const versions: any[] = Array.isArray(manifest?.versions) ? manifest.versions : [];
        const rel = versions.find((v) => v.type === 'release');
        const snap = versions.find((v) => v.type === 'snapshot');
        if (rel) {
          pushUnique(items, seen, {
            id: `manifest-${rel.id}`,
            badge: 'RELEASE',
            title: `Minecraft: Java Edition ${rel.id}`,
            date: String(rel.releaseTime || '').slice(0, 10),
            summary: `Latest stable Java Edition release (${rel.id}). Ready to create or play in Instances.`,
            url: 'https://www.minecraft.net/en-us/articles',
          });
        }
        if (snap) {
          pushUnique(items, seen, {
            id: `manifest-${snap.id}`,
            badge: 'SNAPSHOT',
            title: `Java Snapshot ${snap.id}`,
            date: String(snap.releaseTime || '').slice(0, 10),
            summary: `Latest Java Edition development snapshot (${snap.id}). Enable snapshots in Instances to test it.`,
            url: 'https://www.minecraft.net/en-us/articles',
          });
        }
      }

      if (items.length > 0) {
        res.json({ ok: true, source: 'live', items: items.slice(0, 4) });
        return;
      }
      res.json({ ok: false, source: 'offline', items: [] });
    } catch {
      res.json({ ok: false, source: 'offline', items: [] });
    }
  });

  app.get('/api/modrinth/search', async (req, res) => {
    try {
      const query = String(req.query.query || '').trim();
      const mcVersion = String(req.query.mcVersion || '1.20.4').trim();
      const loader = String(req.query.loader || 'Fabric').trim();
      const sort = String(req.query.sort || 'Popular');
      const offset = Number(req.query.offset || 0);

      let index = 'downloads';
      if (sort === 'Popular') index = query ? 'relevance' : 'downloads';
      else if (sort === 'Most downloaded') index = 'downloads';
      else if (sort === 'Newest') index = 'newest';
      else if (sort === 'Recently updated') index = 'updated';

      const facets: string[][] = [['project_type:mod']];
      if (mcVersion) facets.push([`versions:${mcVersion}`]);
      const loaderSlug = getModrinthLoaderSlug(loader);
      if (loaderSlug) facets.push([`categories:${loaderSlug}`]);
      const params = new URLSearchParams({
        query,
        facets: JSON.stringify(facets),
        limit: '20',
        offset: String(offset),
        index,
      });
      const data = await upstreamJson(`https://api.modrinth.com/v2/search?${params}`);
      res.json(data);
    } catch (err: any) {
      res.status(502).json({ hits: [], total_hits: 0, error: err?.message || 'Modrinth unavailable' });
    }
  });

  app.get('/api/content/search', async (req, res) => {
    const provider = String(req.query.provider || 'modrinth').toLowerCase();
    const contentType = String(req.query.contentType || 'mod').toLowerCase();
    const rawQuery = String(req.query.query || '').trim().replace(/\s+/g, ' ');
    const query = rawQuery;
    const mcVersion = String(req.query.mcVersion || 'All').trim();
    const useMcFilter = Boolean(mcVersion) && mcVersion.toLowerCase() !== 'all';
    const rawLoader = String(req.query.loader || '').trim();
    const rawLower = rawLoader.toLowerCase();
    const loader =
      !rawLoader || rawLower === 'all' || rawLower === 'any' || rawLower === 'vanilla'
        ? ''
        : canonicalizeLoaderName(rawLoader, '');
    const sort = String(req.query.sort || 'Popular');
    const offset = Number(req.query.offset || 0);

    const runModrinthQuery = async (
      searchQ: string,
      applyMc: boolean,
      applyLoader: boolean
    ) => {
      const shaderLoader = String(req.query.shaderLoader || '').trim().toLowerCase();
      let index = 'downloads';
      if (sort === 'Popular') index = searchQ ? 'relevance' : 'downloads';
      else if (sort === 'Most downloaded') index = 'downloads';
      else if (sort === 'Newest') index = 'newest';
      else if (sort === 'Recently updated') index = 'updated';

      const facets: string[][] = [[`project_type:${contentType}`]];
      if (applyMc && useMcFilter) facets.push([`versions:${mcVersion}`]);
      const loaderSlug = getModrinthLoaderSlug(loader);
      if (applyLoader && (contentType === 'mod' || contentType === 'modpack') && loaderSlug) {
        facets.push([`categories:${loaderSlug}`]);
      } else if (contentType === 'shader' && shaderLoader) {
        const mrShaderCat = shaderLoader === 'oculus' ? 'iris' : shaderLoader;
        if (['iris', 'optifine', 'canvas', 'vanilla'].includes(mrShaderCat)) {
          facets.push([`categories:${mrShaderCat}`]);
        }
      }

      const params = new URLSearchParams({
        query: searchQ,
        facets: JSON.stringify(facets),
        limit: '20',
        offset: String(offset),
        index,
      });
      const data: any = await upstreamJson(`https://api.modrinth.com/v2/search?${params}`);
      const hits = (data.hits || []).map((h: any) => {
        const cats: string[] = Array.isArray(h.categories) ? h.categories : [];
        const inferredLoader = cats.includes('neoforge')
          ? 'NeoForge'
          : cats.includes('fabric')
            ? 'Fabric'
            : cats.includes('forge')
              ? 'Forge'
              : cats.includes('quilt')
                ? 'Quilt'
                : loader || '';
        const vers: string[] = Array.isArray(h.versions) ? h.versions : [];
        const latestVer = vers.length ? vers[vers.length - 1] : '';
        return {
          source: 'modrinth',
          contentType,
          project_id: h.project_id,
          slug: h.slug,
          title: h.title,
          author: h.author || 'Unknown',
          description: h.description || '',
          downloads: Number(h.downloads) || 0,
          icon_url: h.icon_url || '',
          categories: cats,
          mcVersion: useMcFilter ? mcVersion : latestVer,
          loader: inferredLoader,
          pageUrl: `https://modrinth.com/${contentType}/${h.slug || h.project_id}`,
        };
      });
      return { hits, total_hits: Number(data.total_hits) || hits.length };
    };

    if (provider === 'curseforge') {
      const apiKey = String(process.env.CURSEFORGE_API_KEY || '').trim();
      const explicitVersion = String(req.query.explicitVersion || '').toLowerCase() === 'true';
      const explicitLoader = String(req.query.explicitLoader || '').toLowerCase() === 'true';
      const classId = CF_CLASS_IDS[contentType] || CF_CLASS_IDS.mod;
      let sortField = 2; // Popularity
      if (sort === 'Most downloaded') sortField = 6;
      else if (sort === 'Recently updated') sortField = 3;
      else if (sort === 'Newest') sortField = 11;

      const cfLoaderType = getCfModLoaderType(loader);
      const queryCurseForgeLive = async (searchQ: string, applyMc: boolean) => {
        if (!apiKey) return null;
        const params = new URLSearchParams({
          gameId: '432',
          classId: String(classId),
          sortField: String(sortField),
          sortOrder: 'desc',
          pageSize: '20',
          index: String(offset),
        });
        if (searchQ) {
          params.set('searchFilter', searchQ);
        }
        const shouldSendMc =
          contentType === 'modpack' ? explicitVersion && useMcFilter : applyMc && useMcFilter;
        if (shouldSendMc) {
          params.set('gameVersion', mcVersion);
        }
        const shouldSendLoader =
          contentType === 'modpack'
            ? explicitLoader && Boolean(cfLoaderType)
            : contentType === 'mod' && Boolean(cfLoaderType);
        if (shouldSendLoader && cfLoaderType) {
          params.set('modLoaderType', String(cfLoaderType));
        }

        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        const upstream = await fetch(`https://api.curseforge.com/v1/mods/search?${params}`, {
          headers: {
            'User-Agent': USER_AGENT,
            'x-api-key': apiKey,
            Accept: 'application/json',
          },
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!upstream.ok) {
          const errBody = await upstream.text().catch(() => '');
          throw new Error(
            `CurseForge HTTP ${upstream.status} (${upstream.statusText || 'Error'}): ${errBody}`
          );
        }
        const data: any = await upstream.json();
        const list = Array.isArray(data.data) ? data.data : [];
        let hits = list.map((m: any) => {
          const latestIdx = Array.isArray(m.latestFilesIndexes) ? m.latestFilesIndexes[0] : null;
          const idxLoader = latestIdx?.modLoader;
          const inferredLoader =
            idxLoader === 6
              ? 'NeoForge'
              : idxLoader === 4
                ? 'Fabric'
                : idxLoader === 5
                  ? 'Quilt'
                  : idxLoader === 1
                    ? 'Forge'
                    : shouldSendLoader
                      ? loader
                      : '';
          return {
            source: 'curseforge',
            contentType,
            project_id: String(m.id),
            slug: m.slug,
            title: m.name,
            author: m.authors?.[0]?.name || 'Unknown',
            description: m.summary || '',
            downloads: Number(m.downloadCount) || 0,
            icon_url: m.logo?.thumbnailUrl || m.logo?.url || '',
            mcVersion: latestIdx?.gameVersion || (shouldSendMc ? mcVersion : ''),
            loader: inferredLoader,
            pageUrl:
              m.links?.websiteUrl ||
              `https://www.curseforge.com/minecraft/${contentType === 'modpack' ? 'modpacks' : 'mc-mods'}/${m.slug}`,
          };
        });
        if (query && sort === 'Popular') {
          hits = hits
            .map((h: any, idx: number) => ({
              h,
              idx,
              score: scoreKeywordRelevance(h, query),
            }))
            .sort((a: any, b: any) => b.score - a.score || b.h.downloads - a.h.downloads || a.idx - b.idx)
            .map((x: any) => x.h);
        }
        return {
          hits,
          total_hits: Number(data.pagination?.totalCount) || hits.length,
        };
      };

      let cfError = '';
      try {
        let cfRes = await queryCurseForgeLive(query, true);

        // Retry CurseForge with core token if multi-word/typo query returned 0 hits
        if (cfRes && cfRes.hits.length === 0 && query.includes(' ')) {
          const longTokens = normalizeSearchText(query)
            .split(/\s+/)
            .filter((t) => t.length >= 3);
          const simplified = longTokens[0] || query.split(' ')[0];
          if (simplified && simplified.toLowerCase() !== query.toLowerCase()) {
            const retryRes = await queryCurseForgeLive(simplified, contentType !== 'modpack');
            if (retryRes && retryRes.hits.length > 0) {
              retryRes.hits = retryRes.hits
                .map((h: any, idx: number) => ({ h, idx, score: scoreKeywordRelevance(h, query) }))
                .sort((a: any, b: any) => b.score - a.score || b.h.downloads - a.h.downloads || a.idx - b.idx)
                .map((x: any) => x.h);
              cfRes = retryRes;
            }
          }
        }

        if (cfRes && cfRes.hits.length > 0) {
          if (contentType === 'modpack' && offset === 0) {
            const builtinMatches = searchBuiltinModpacks(query, mcVersion, loader);
            const seen = new Set(cfRes.hits.map((h: any) => String(h.title).toLowerCase()));
            const extra = builtinMatches.filter((b) => !seen.has(b.title.toLowerCase()));
            if (extra.length > 0) {
              const combined = [...cfRes.hits, ...extra]
                .map((h: any, idx: number) => ({
                  h,
                  idx,
                  score: query ? scoreKeywordRelevance(h, query) : h.downloads,
                }))
                .sort((a: any, b: any) => b.score - a.score || b.h.downloads - a.h.downloads || a.idx - b.idx)
                .map((x: any) => x.h);
              res.json({
                hits: combined.slice(0, 20),
                total_hits: Math.max(cfRes.total_hits, combined.length),
              });
              return;
            }
          }
          res.json(cfRes);
          return;
        }
      } catch (err: any) {
        cfError = err?.message || 'CurseForge request failed';
        if (contentType !== 'modpack') {
          res.status(502).json({
            hits: [],
            total_hits: 0,
            error: cfError,
          });
          return;
        }
      }

      // Built-in CurseForge modpack catalog + Modrinth fallback proxy when CurseForge API is unavailable / unconfigured
      const fallbackHits: any[] = [];
      if (contentType === 'modpack') {
        fallbackHits.push(...searchBuiltinModpacks(query, mcVersion, loader));
      }
      try {
        const mrFallback = await runModrinthQuery(query, contentType !== 'modpack', true);
        const seen = new Set(fallbackHits.map((h) => h.title.toLowerCase()));
        for (const h of mrFallback.hits) {
          if (!seen.has(String(h.title).toLowerCase())) {
            seen.add(String(h.title).toLowerCase());
            fallbackHits.push(h);
          }
        }
      } catch {
        // ignore Modrinth fallback error if builtin already populated
      }
      if (fallbackHits.length > 0) {
        const ranked = query
          ? fallbackHits
              .map((h, idx) => ({ h, idx, score: scoreKeywordRelevance(h, query) }))
              .sort((a, b) => b.score - a.score || b.h.downloads - a.h.downloads || a.idx - b.idx)
              .map((x) => x.h)
          : fallbackHits;
        res.json({
          hits: ranked.slice(0, 20),
          total_hits: ranked.length,
          fallbackUsed: true,
          ...(cfError ? { error: cfError } : {}),
        });
        return;
      }

      res.json({
        hits: [],
        total_hits: 0,
        error: cfError || 'No matching CurseForge content found. Try another keyword or switch to All Versions.',
      });
      return;
    }

    // Default: Modrinth unified search
    try {
      let mr = await runModrinthQuery(query, true, true);

      // Fuzzy / typo / multi-space retry for Modrinth if 0 hits returned
      if (mr.hits.length === 0 && query) {
        const tokens = normalizeSearchText(query)
          .split(/\s+/)
          .filter((t) => t.length >= 3);
        const fallbackTerm = tokens[0] || query.split(' ')[0] || '';
        const broadCandidates: any[] = [];
        if (fallbackTerm && fallbackTerm !== query) {
          const retry = await runModrinthQuery(fallbackTerm, contentType !== 'modpack', false);
          broadCandidates.push(...retry.hits);
        } else if (contentType === 'modpack') {
          const retryPopular = await runModrinthQuery('', false, false);
          broadCandidates.push(...retryPopular.hits);
        }
        if (contentType === 'modpack') {
          broadCandidates.push(...searchBuiltinModpacks(query, mcVersion, loader));
        }

        if (broadCandidates.length > 0) {
          const seen = new Set<string>();
          const scored = broadCandidates
            .filter((h) => {
              const k = String(h.title || h.project_id).toLowerCase();
              if (seen.has(k)) return false;
              seen.add(k);
              return true;
            })
            .map((h, idx) => ({ h, idx, score: scoreKeywordRelevance(h, query) }))
            .filter((x) => x.score >= 50)
            .sort((a, b) => b.score - a.score || b.h.downloads - a.h.downloads || a.idx - b.idx)
            .map((x) => x.h);
          if (scored.length > 0) {
            mr = { hits: scored.slice(0, 20), total_hits: scored.length };
          }
        }
      }

      res.json(mr);
    } catch (err: any) {
      if (contentType === 'modpack') {
        const builtin = searchBuiltinModpacks(query, mcVersion, loader);
        if (builtin.length > 0) {
          res.json({ hits: builtin.slice(0, 20), total_hits: builtin.length, fallbackUsed: true });
          return;
        }
      }
      res.status(502).json({ hits: [], total_hits: 0, error: err?.message || 'Modrinth unavailable' });
    }
  });

  app.get('/api/shaders/catalog', async (req, res) => {
    try {
      const idsParam = String(req.query.ids || '').trim();
      const ids = idsParam ? idsParam.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40) : [];
      if (!ids.length) {
        res.json({ ok: true, projects: {} });
        return;
      }
      const data: any = await upstreamJson(
        `https://api.modrinth.com/v2/projects?ids=${encodeURIComponent(JSON.stringify(ids))}`,
        10000
      );
      const map: Record<string, { icon_url: string; downloads: number; categories: string[]; loaders: string[] }> = {};
      if (Array.isArray(data)) {
        for (const p of data) {
          if (p?.id) {
            map[p.id] = {
              icon_url: p.icon_url || '',
              downloads: Number(p.downloads) || 0,
              categories: Array.isArray(p.categories) ? p.categories : [],
              loaders: Array.isArray(p.loaders) ? p.loaders : [],
            };
          }
        }
      }
      res.json({ ok: true, projects: map });
    } catch {
      res.json({ ok: true, projects: {} });
    }
  });

  app.get('/api/java/adoptium', async (req, res) => {
    const major = Math.max(8, Math.min(25, parseInt(String(req.query.major || '21'), 10) || 21));
    try {
      const data = await upstreamJson(
        `https://api.adoptium.net/v3/assets/latest/${major}/hotspot?image_type=jre`,
        12000
      );
      const assets = (Array.isArray(data) ? data : []).map((entry: any) => ({
        major,
        version: entry.version?.openjdk_version || entry.version?.semver || String(major),
        os: entry.binary?.os || '',
        arch: entry.binary?.architecture || '',
        packageName: entry.binary?.package?.name || '',
        downloadUrl: entry.binary?.package?.link || '',
        sizeMb: entry.binary?.package?.size ? Math.round(entry.binary.package.size / (1024 * 1024)) : null,
        checksum: entry.binary?.package?.checksum || '',
      }));
      res.json({ ok: true, major, assets });
    } catch (err: any) {
      res.status(502).json({ ok: false, major, assets: [], error: err?.message || 'Adoptium API unavailable' });
    }
  });

  app.get('/api/server/ping', async (req, res) => {
    const address = String(req.query.address || '').trim();
    if (!address) {
      res.status(400).json({ online: null, text: 'Missing server address' });
      return;
    }

    // Attempt raw TCP SLP first for exact latencyMs
    const tcpRes = await tcpMinecraftPing(address, 4200);
    if (tcpRes && tcpRes.online) {
      const motd = tcpRes.motd ? `   ${tcpRes.motd.slice(0, 48)}` : '';
      res.json({
        online: true,
        latencyMs: tcpRes.latencyMs,
        text: `${address}   •   ● online  ${tcpRes.playersOnline}/${tcpRes.playersMax}   (${tcpRes.latencyMs}ms)${motd}`,
      });
      return;
    }

    // Fallback to mcsrvstat with RTT timing
    const fallbackStart = Date.now();
    try {
      const d = await upstreamJson(`https://api.mcsrvstat.us/3/${encodeURIComponent(address)}`, 10000);
      const latencyMs = Math.max(1, Date.now() - fallbackStart);
      if (d.online) {
        const pl = d.players || {};
        const motd = (d.motd?.clean?.[0] || '').trim();
        res.json({
          online: true,
          latencyMs,
          text: `${address}   •   ● online  ${pl.online || 0}/${pl.max || 0}${motd ? `   ${motd.slice(0, 50)}` : ''}`,
        });
      } else {
        res.json({ online: false, text: `${address}   •   ● offline` });
      }
    } catch {
      res.json({ online: null, text: `${address}   •   status unavailable` });
    }
  });

  app.get('/api/skins/lookup', async (req, res) => {
    const raw = String(req.query.username || '').trim();
    if (!raw) {
      res.json({ ok: false, notFound: true, message: 'Enter a Minecraft username to search.' });
      return;
    }
    if (!/^[A-Za-z0-9_]{1,16}$/.test(raw)) {
      res.json({
        ok: false,
        notFound: true,
        invalidName: true,
        message: `Skin not found for "${raw}". Usernames use letters, numbers, and underscores without spaces.`,
      });
      return;
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      const upstream = await fetch(`https://minotar.net/skin/${encodeURIComponent(raw)}.png`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!upstream.ok) {
        res.json({
          ok: false,
          notFound: true,
          message: `Skin not found for "${raw}". Double-check the spelling and try again.`,
        });
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') {
        res.json({
          ok: false,
          notFound: true,
          message: `Skin not found for "${raw}".`,
        });
        return;
      }
      res.json({
        ok: true,
        username: raw,
        dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
      });
    } catch {
      res.json({
        ok: false,
        notFound: true,
        offline: true,
        message: `Could not load skin for "${raw}" right now. Showing fallback preview.`,
      });
    }
  });

  app.get('/api/skins/minotar/:type/:username', async (req, res) => {
    const type = req.params.type === 'helm' ? 'helm' : 'skin';
    const raw = String(req.params.username || '').trim();
    const clean = /^[A-Za-z0-9_]{1,16}$/.test(raw) ? raw : 'Steve';
    const url = type === 'helm'
      ? `https://minotar.net/helm/${encodeURIComponent(clean)}/96.png`
      : `https://minotar.net/skin/${encodeURIComponent(clean)}.png`;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      const upstream = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: ctrl.signal });
      clearTimeout(timer);
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  });

  app.get('/api/skins/search', async (req, res) => {
    const clean = String(req.query.q || '').trim().replace(/\s+/g, ' ');
    if (!clean) {
      res.json({
        ok: false,
        query: '',
        exactIgn: false,
        results: [],
        message: 'Enter a Minecraft username or skin keyword to search.',
      });
      return;
    }

    const exactIgn = /^[A-Za-z0-9_]{3,16}$/.test(clean);
    const upgradeTexUrl = (rawUrl: string) =>
      rawUrl
        .trim()
        .replace(/^http:\/\/textures\.minecraft\.net\//i, 'https://textures.minecraft.net/')
        .replace(/^http:\/\/minotar\.net\//i, 'https://minotar.net/');
    const nsfwRegex = /\b(nsfw|nude|naked|hentai|porn|xxx|18\+|boob|dick|cock|pussy|stripper)\b/i;

    const lookupIgn = async () => {
      if (!exactIgn) return null;
      try {
        const prof = await upstreamJson(
          `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(clean)}`,
          6000
        );
        if (prof?.id) {
          const sess = await upstreamJson(
            `https://sessionserver.mojang.com/session/minecraft/profile/${prof.id}`,
            6000
          );
          const texProp = Array.isArray(sess?.properties)
            ? sess.properties.find((p: any) => p?.name === 'textures')
            : null;
          if (texProp?.value) {
            const parsed = JSON.parse(Buffer.from(texProp.value, 'base64').toString('utf8'));
            const texUrl = upgradeTexUrl(parsed?.textures?.SKIN?.url || '');
            if (texUrl) {
              const imgResp = await fetch(texUrl, { headers: { 'User-Agent': USER_AGENT } });
              if (imgResp.ok) {
                const buf = Buffer.from(await imgResp.arrayBuffer());
                if (buf.length >= 24 && buf.toString('ascii', 1, 4) === 'PNG') {
                  return {
                    id: `ign-${prof.name || clean}`,
                    name: prof.name || clean,
                    source: 'Exact IGN',
                    textureUrl: texUrl,
                    dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
                  };
                }
              }
            }
          }
        }
      } catch {
        // fall through to Minotar
      }

      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 7000);
        const minotarUrl = `https://minotar.net/skin/${encodeURIComponent(clean)}`;
        const upstream = await fetch(minotarUrl, {
          headers: { 'User-Agent': USER_AGENT },
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (upstream.ok) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length >= 24 && buf.toString('ascii', 1, 4) === 'PNG') {
            return {
              id: `ign-${clean}`,
              name: clean,
              source: 'Exact IGN',
              textureUrl: minotarUrl,
              dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
            };
          }
        }
      } catch {
        // ignore offline/timeout
      }
      return null;
    };

    const queryMineSkin = async (term: string) => {
      try {
        const data = await upstreamJson(
          `https://api.mineskin.org/get/list/0?size=24&filter=${encodeURIComponent(term)}`,
          8000
        );
        return Array.isArray(data?.skins) ? data.skins : [];
      } catch {
        return [];
      }
    };

    const tokens = clean
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    const primaryToken = tokens.find((t) => t.length >= 3) || tokens[0] || '';
    const queryLower = clean.toLowerCase();

    const [ignHit, fullHits, tokenHits] = await Promise.all([
      lookupIgn(),
      queryMineSkin(clean),
      tokens.length > 1 && primaryToken && primaryToken !== queryLower
        ? queryMineSkin(primaryToken)
        : Promise.resolve([]),
    ]);

    const seenUrls = new Set<string>();
    const results: Array<{
      id: string;
      name: string;
      source: string;
      textureUrl: string;
      dataUrl?: string;
    }> = [];

    if (ignHit) {
      seenUrls.add(ignHit.textureUrl);
      results.push(ignHit);
    }

    const scored: Array<{ score: number; item: typeof results[number] }> = [];
    for (const raw of [...fullHits, ...tokenHits]) {
      const texUrl = upgradeTexUrl(String(raw?.url || ''));
      if (!texUrl || seenUrls.has(texUrl)) continue;
      seenUrls.add(texUrl);

      const rawName = String(raw?.name || '').trim();
      const displayName = rawName || `${clean} #${raw?.id || scored.length + 1}`;
      if (nsfwRegex.test(displayName)) continue;

      const tl = displayName.toLowerCase();
      let score = 0;
      if (tl === queryLower) score += 1000;
      else if (tl.includes(queryLower)) score += 500;
      const matchedCount = tokens.filter((t) => tl.includes(t)).length;
      if (tokens.length > 0 && matchedCount === tokens.length) score += 250;
      score += matchedCount * 60;

      scored.push({
        score,
        item: {
          id: String(raw?.skinUuid || (raw?.id ? `ms-${raw.id}` : texUrl)),
          name: displayName,
          source: 'MineSkin',
          textureUrl: texUrl,
        },
      });
    }

    scored.sort((a, b) => b.score - a.score);
    for (const s of scored.slice(0, 18)) {
      results.push(s.item);
    }

    if (results.length === 0) {
      res.json({
        ok: false,
        query: clean,
        exactIgn,
        results: [],
        message: `No skins found for "${clean}". Try another keyword or Minecraft IGN.`,
      });
      return;
    }

    const message =
      exactIgn && results[0]?.source === 'Exact IGN'
        ? `Found player skin for '${clean}' plus ${Math.max(0, results.length - 1)} tag match(es).`
        : `Found ${results.length} skin(s) matching "${clean}". Click any card to preview or install.`;

    res.json({
      ok: true,
      query: clean,
      exactIgn,
      results,
      message,
    });
  });

  app.get('/api/skins/fetch-png', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const safeUrl = rawUrl
      .replace(/^http:\/\/textures\.minecraft\.net\//i, 'https://textures.minecraft.net/')
      .replace(/^http:\/\/minotar\.net\//i, 'https://minotar.net/');
    if (
      !/^https:\/\/textures\.minecraft\.net\/texture\/[a-f0-9]+$/i.test(safeUrl) &&
      !/^https:\/\/minotar\.net\/skin\/[A-Za-z0-9_]{1,16}(\.png)?$/i.test(safeUrl)
    ) {
      res.status(400).json({ ok: false, message: 'Invalid skin texture URL.' });
      return;
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      const upstream = await fetch(safeUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!upstream.ok) {
        res.status(upstream.status).json({ ok: false, message: 'Failed to download texture.' });
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') {
        res.status(422).json({ ok: false, message: 'Invalid PNG skin file.' });
        return;
      }
      res.json({
        ok: true,
        dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
      });
    } catch {
      res.status(502).json({ ok: false, message: 'Could not download skin texture.' });
    }
  });

  app.get('/api/music/yt/search', async (req, res) => {
    const raw = String(req.query.q || '').trim().replace(/\s+/g, ' ');
    const hasMusicHint = /\b(official audio|audio|lyrics?|music|ost|soundtrack|remix|cover|instrumental|acoustic|topic|song|track|beat|beats|mix|album|nightcore|slowed|reverb|phonk|lofi|lo-fi|chill|anime)\b/i.test(raw);
    const q = !raw ? 'lofi hip hop beats' : hasMusicHint ? raw : `${raw} music`;
    const noiseRe = /\b(reaction|reacts to|review|unboxing|podcast|interview|trailer|teaser|gameplay|walkthrough|tutorial|explained|behind the scenes|making of|vlog|#shorts)\b/i;
    const queryHasNoise = noiseRe.test(raw);
    const wantsLong = /\b(mix|playlist|album|hour|ost|soundtrack|full|compilation|medley|ambient|lofi|lo-fi|chill|study|phonk|cinematic)\b/i.test(raw);
    const maxSec = wantsLong ? 14400 : 1200;

    const mapTrackItem = (
      id: string,
      title: string,
      artist: string,
      length: number | null,
      thumbnail?: string
    ) => ({
      source: 'youtube' as const,
      type: 'video' as const,
      id,
      title: title || 'Untitled Track',
      artist: String(artist || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
      length: length && length > 0 ? Math.round(length) : null,
      thumbnail: thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${id}`,
      genre: raw || undefined,
    });

    const isGoodMusicCandidate = (id: string, title: string, sec: number, isShort?: boolean, live?: boolean) => {
      if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return false;
      if (isShort || live) return false;
      if (sec > 0 && (sec < 30 || sec > maxSec)) return false;
      if (!queryHasNoise && noiseRe.test(title)) return false;
      return true;
    };

    try {
      // Optional direct video ID handling if user still pastes one, without requiring URLs
      const directVideoId = extractYoutubeId(raw);
      if (directVideoId) {
        try {
          const oe = await upstreamJson(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${directVideoId}`)}&format=json`,
            6000
          );
          res.json({
            ok: true,
            tracks: [
              mapTrackItem(
                directVideoId,
                oe.title || 'YouTube Track',
                oe.author_name || 'YouTube',
                null,
                oe.thumbnail_url
              ),
            ],
          });
          return;
        } catch {
          // fall through to search
        }
      }

      const collected: any[] = [];
      const seenIds = new Set<string>();
      const pushUnique = (track: any) => {
        if (!track?.id || seenIds.has(track.id)) return;
        seenIds.add(track.id);
        collected.push(track);
      };

      // 1) Public Piped API search across mirrors in parallel (prefer music_songs, then videos)
      const queryPipedMirror = async (base: string, filter: string) => {
        const data: any = await upstreamJson(
          `${base}/search?q=${encodeURIComponent(q)}&filter=${filter}`,
          3000
        );
        const items = Array.isArray(data?.items) ? data.items : [];
        const matched: any[] = [];
        for (const item of items) {
          const id = extractYoutubeId(String(item?.url || ''));
          const title = String(item?.title || '');
          const sec = Number(item?.duration) || 0;
          if (!isGoodMusicCandidate(id, title, sec, Boolean(item?.isShort), sec === 0 && Boolean(item?.uploadedDate === null))) {
            continue;
          }
          matched.push(
            mapTrackItem(
              id,
              title,
              String(item?.uploaderName || 'YouTube'),
              sec || null,
              String(item?.thumbnail || '')
            )
          );
        }
        if (!matched.length) throw new Error('empty');
        return matched;
      };

      try {
        const pipedSongs = await Promise.any(PIPED_INSTANCES.map((b) => queryPipedMirror(b, 'music_songs')));
        for (const t of pipedSongs) pushUnique(t);
      } catch {
        // try videos filter across mirrors in parallel
      }
      if (collected.length < 6) {
        try {
          const pipedVids = await Promise.any(PIPED_INSTANCES.map((b) => queryPipedMirror(b, 'videos')));
          for (const t of pipedVids) pushUnique(t);
        } catch {
          // fall through to Invidious / yt-search
        }
      }

      // 2) Public Invidious API fallback (parallel across mirrors)
      if (collected.length < 8) {
        try {
          const invTracks = await Promise.any(
            INVIDIOUS_INSTANCES.map(async (base) => {
              const items: any = await upstreamJson(
                `${base}/api/v1/search?q=${encodeURIComponent(q)}&type=video`,
                3000
              );
              if (!Array.isArray(items) || !items.length) throw new Error('empty');
              const matched: any[] = [];
              for (const item of items) {
                const id = String(item?.videoId || '');
                const title = String(item?.title || '');
                const sec = Number(item?.lengthSeconds) || 0;
                if (!isGoodMusicCandidate(id, title, sec, false, Boolean(item?.liveNow))) continue;
                const thumb = Array.isArray(item?.videoThumbnails) ? item.videoThumbnails[0]?.url : '';
                matched.push(mapTrackItem(id, title, String(item?.author || 'YouTube'), sec || null, thumb));
              }
              if (!matched.length) throw new Error('empty');
              return matched;
            })
          );
          for (const t of invTracks) pushUnique(t);
        } catch {
          // fall through to yt-search / curated fallback
        }
      }

      // 3) yt-search secondary live fallback
      if (collected.length < 6) {
        try {
          const result: any = await ytSearch(q);
          for (const v of result?.videos || []) {
            const id = String(v?.videoId || '');
            const title = String(v?.title || '');
            const sec = Number(v?.seconds) || 0;
            if (!isGoodMusicCandidate(id, title, sec, false, Boolean(v?.live))) continue;
            pushUnique(
              mapTrackItem(id, title, String(v?.author?.name || 'YouTube'), sec || null, v?.thumbnail)
            );
          }
        } catch {
          // yt-search failed/rate-limited; built-in catalog below covers cleanly
        }
      }

      // 4) Rich built-in fallback catalog if APIs are rate-limited or sparse
      const usedFallback = collected.length === 0;
      if (collected.length < 6) {
        for (const fb of searchFallbackYoutubeCatalog(raw, 14)) {
          pushUnique(fb);
          if (collected.length >= 16) break;
        }
      }

      res.json({ ok: true, tracks: collected.slice(0, 20), fallbackUsed: usedFallback });
    } catch {
      const fallback = searchFallbackYoutubeCatalog(raw, 14);
      res.json({ ok: true, tracks: fallback, fallbackUsed: true });
    }
  });

  app.get('/api/music/yt/playlist', async (req, res) => {
    const rawId = String(req.query.listId || '').trim();
    const listId = extractYoutubePlaylistId(rawId) || rawId;
    if (!listId) {
      res.status(400).json({ ok: false, tracks: [], error: 'Missing playlist ID' });
      return;
    }
    try {
      const tracks = await fetchYoutubePlaylistTracks(listId);
      res.json({ ok: true, tracks });
    } catch (err: any) {
      res.status(502).json({ ok: false, tracks: [], error: err?.message || 'Could not load playlist' });
    }
  });

  app.post('/api/music/yt/related', async (req, res) => {
    const cleanText = (str: string) =>
      String(str || '')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\b(official audio|official music video|official video|lyrics?|hd|4k|visualizer|remastered|feat\.?|ft\.?)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const currentTrack = req.body?.currentTrack || {};
    const seedQuery = String(req.body?.seedQuery || currentTrack?.genre || '').trim();
    const desiredCount = Math.min(15, Math.max(1, Number(req.body?.count) || 8));

    const excludeIds = new Set<string>(
      (Array.isArray(req.body?.excludeIds) ? req.body.excludeIds : [])
        .map((x: any) => String(x || '').trim())
        .filter(Boolean)
    );
    if (currentTrack?.id) excludeIds.add(String(currentTrack.id));

    const excludedTitles = new Set<string>(
      (Array.isArray(req.body?.excludeTitles) ? req.body.excludeTitles : [])
        .map((t: any) => cleanText(String(t || '')).toLowerCase())
        .filter(Boolean)
    );
    const title = cleanText(currentTrack?.title || '');
    if (title) excludedTitles.add(title.toLowerCase());
    const rawArtist = cleanText(currentTrack?.artist || '');
    const artist = rawArtist && rawArtist.toLowerCase() !== 'youtube' ? rawArtist : '';

    const noiseRe = /\b(reaction|reacts to|review|unboxing|podcast|interview|trailer|teaser|gameplay|walkthrough|tutorial|explained|behind the scenes|making of|vlog|#shorts)\b/i;
    const picks: any[] = [];
    const seenIds = new Set<string>(excludeIds);

    const addCandidate = (cand: any) => {
      if (!cand?.id || seenIds.has(cand.id)) return;
      const nt = cleanText(cand.title || '').toLowerCase();
      if (nt && excludedTitles.has(nt)) return;
      if (noiseRe.test(String(cand.title || ''))) return;
      seenIds.add(cand.id);
      if (nt) excludedTitles.add(nt);
      picks.push(cand);
    };

    // 1) Try Piped /streams/{id} relatedStreams in parallel across mirrors
    const curId = extractYoutubeId(String(currentTrack?.id || ''));
    if (curId) {
      try {
        const relatedItems = await Promise.any(
          PIPED_INSTANCES.map(async (base) => {
            const data: any = await upstreamJson(`${base}/streams/${encodeURIComponent(curId)}`, 3000);
            const rel = Array.isArray(data?.relatedStreams) ? data.relatedStreams : [];
            if (!rel.length) throw new Error('empty');
            return rel;
          })
        );
        for (const item of relatedItems) {
          if (picks.length >= desiredCount) break;
          const id = extractYoutubeId(String(item?.url || ''));
          const sec = Number(item?.duration) || 0;
          if (!id || item?.isShort || (sec > 0 && (sec < 30 || sec > 3600))) continue;
          addCandidate({
            source: 'youtube' as const,
            type: 'video' as const,
            id,
            title: String(item?.title || 'Untitled'),
            artist: String(item?.uploaderName || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
            length: sec || null,
            thumbnail: String(item?.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`),
            url: `https://www.youtube.com/watch?v=${id}`,
            genre: seedQuery || undefined,
          });
        }
      } catch {
        // fall through to Piped search / fallback catalog
      }
    }

    // 2) Try Piped search by genre/seed or artist if more tracks needed
    if (picks.length < desiredCount) {
      const queries = Array.from(
        new Set(
          [
            seedQuery ? `${seedQuery} music` : '',
            artist ? `${artist} official audio` : '',
            title ? `${title} similar songs` : '',
          ].filter(Boolean)
        )
      );
      for (const q of queries) {
        if (picks.length >= desiredCount) break;
        try {
          const items = await Promise.any(
            PIPED_INSTANCES.map(async (base) => {
              const data: any = await upstreamJson(
                `${base}/search?q=${encodeURIComponent(q)}&filter=music_songs`,
                2800
              );
              const arr = Array.isArray(data?.items) ? data.items : [];
              if (!arr.length) throw new Error('empty');
              return arr;
            })
          );
          for (const item of items) {
            if (picks.length >= desiredCount) break;
            const id = extractYoutubeId(String(item?.url || ''));
            const sec = Number(item?.duration) || 0;
            if (!id || item?.isShort || (sec > 0 && (sec < 30 || sec > 3600))) continue;
            addCandidate({
              source: 'youtube' as const,
              type: 'video' as const,
              id,
              title: String(item?.title || 'Untitled'),
              artist: String(item?.uploaderName || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
              length: sec || null,
              thumbnail: String(item?.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`),
              url: `https://www.youtube.com/watch?v=${id}`,
              genre: seedQuery || undefined,
            });
          }
        } catch {
          // continue to next query or curated fallback
        }
      }
    }

    // 3) Top up with curated genre-matched fallback tracks so queue never runs dry
    if (picks.length < desiredCount) {
      const fbTracks = getRelatedFallbackTracks(
        {
          id: curId || String(currentTrack?.id || ''),
          title: String(currentTrack?.title || ''),
          artist: String(currentTrack?.artist || ''),
          genre: seedQuery || currentTrack?.genre,
        },
        seedQuery,
        seenIds,
        excludedTitles,
        desiredCount - picks.length
      );
      for (const fb of fbTracks) addCandidate(fb);
    }

    res.json({ ok: true, track: picks[0] || null, tracks: picks });
  });

  app.get('/api/music/yt/resolve', async (req, res) => {
    const rawId = String(req.query.id || '').trim();
    const videoId = extractYoutubeId(rawId);
    if (!videoId) {
      res.status(400).json({ ok: false, error: 'Invalid YouTube ID' });
      return;
    }

    const cached = ytStreamCache.get(videoId);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        ok: true,
        mode: 'audio',
        videoId,
        streamUrl: `/api/music/yt/stream/${encodeURIComponent(videoId)}`,
      });
      return;
    }

    // 1) Try Piped audioStreams in parallel across mirrors (fast, lightweight)
    try {
      const pipedHit = await Promise.any(
        PIPED_INSTANCES.map(async (base) => {
          const data: any = await upstreamJson(`${base}/streams/${encodeURIComponent(videoId)}`, 2800);
          const streams: any[] = Array.isArray(data?.audioStreams) ? data.audioStreams : [];
          const sorted = streams
            .filter((s) => s?.url && (!s?.mimeType || /^audio\//i.test(String(s.mimeType))))
            .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
          const best = sorted[0];
          if (!best?.url) throw new Error('no audio stream');
          return {
            url: String(best.url),
            mime: String(best.mimeType || 'audio/mp4').split(';')[0],
            length: Number(data?.duration) || null,
          };
        })
      );
      ytStreamCache.set(videoId, {
        url: pipedHit.url,
        mime: pipedHit.mime,
        expiresAt: Date.now() + 90 * 60 * 1000,
      });
      res.json({
        ok: true,
        mode: 'audio',
        videoId,
        length: pipedHit.length,
        streamUrl: `/api/music/yt/stream/${encodeURIComponent(videoId)}`,
      });
      return;
    } catch {
      // fall through to ytdl-core / YouTube IFrame Player API
    }

    // 2) Try ytdl-core secondary audio extraction (bounded to 3s so playback starts fast)
    try {
      const ytdl = new Ytdl();
      const info: any = await Promise.race([
        ytdl.getInfo(`https://www.youtube.com/watch?v=${videoId}`),
        new Promise((_, reject) => setTimeout(() => reject(new Error('ytdl timeout')), 3000)),
      ]);
      const fmt = chooseFormat(info.formats || [], { filter: [{ hasAudio: true, hasVideo: false }, { hasAudio: true }], quality: 'highestaudio' });
      if (fmt && fmt.url) {
        const mime = (fmt.mimeType || 'audio/webm').split(';')[0];
        ytStreamCache.set(videoId, {
          url: fmt.url,
          mime,
          expiresAt: Date.now() + 2 * 60 * 60 * 1000,
        });
        res.json({
          ok: true,
          mode: 'audio',
          videoId,
          length: Number(info.videoDetails?.lengthSeconds) || null,
          streamUrl: `/api/music/yt/stream/${encodeURIComponent(videoId)}`,
        });
        return;
      }
    } catch {
      // Bot-check, timeout, or extraction blocked; fall back seamlessly to YouTube IFrame Player API
    }

    res.json({
      ok: true,
      mode: 'embed',
      videoId,
    });
  });

  app.get('/api/music/yt/stream/:id', async (req, res) => {
    const videoId = extractYoutubeId(req.params.id);
    if (!videoId) {
      res.status(400).end();
      return;
    }
    let entry = ytStreamCache.get(videoId);
    if (!entry || entry.expiresAt <= Date.now()) {
      try {
        const ytdl = new Ytdl();
        const info = await ytdl.getInfo(`https://www.youtube.com/watch?v=${videoId}`);
        const fmt = chooseFormat(info.formats || [], { filter: [{ hasAudio: true, hasVideo: false }, { hasAudio: true }], quality: 'highestaudio' });
        if (fmt && fmt.url) {
          entry = {
            url: fmt.url,
            mime: (fmt.mimeType || 'audio/webm').split(';')[0],
            expiresAt: Date.now() + 2 * 60 * 60 * 1000,
          };
          ytStreamCache.set(videoId, entry);
        }
      } catch {
        res.status(502).end();
        return;
      }
    }
    if (!entry) {
      res.status(404).end();
      return;
    }

    try {
      const headers: Record<string, string> = { 'User-Agent': USER_AGENT };
      if (req.headers.range) headers['Range'] = String(req.headers.range);
      const upstream = await fetch(entry.url, { headers, redirect: 'follow' });
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).end();
        return;
      }
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || entry.mime);
      res.setHeader('Accept-Ranges', 'bytes');
      const len = upstream.headers.get('content-length');
      if (len) res.setHeader('Content-Length', len);
      const rangeHdr = upstream.headers.get('content-range');
      if (rangeHdr) res.setHeader('Content-Range', rangeHdr);
      if (!upstream.body) {
        res.end();
        return;
      }
      const reader = upstream.body.getReader();
      req.on('close', () => {
        try { reader.cancel(); } catch {}
      });
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch {
      res.status(502).end();
    }
  });

  // -------------------------------------------------------------------
  // Vite Dev Middleware or Static Prod Serving
  // -------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kyro Craft Server running on http://localhost:${PORT}`);
  });
}

startServer();
