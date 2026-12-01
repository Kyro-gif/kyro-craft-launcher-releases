export type HardwareTier = 'low' | 'mid' | 'high';
export type ShaderRegion = 'Global' | 'Chinese' | 'Japanese / Anime';
export type ShaderLoaderType = 'iris' | 'oculus' | 'optifine';

export interface HardwareProfile {
  tier: HardwareTier;
  tierLabel: string;
  shortLabel: string;
  advice: string;
  gpu: string;
  cpu: string;
  cpuCores: number;
  ramGb: number;
  confidence: 'detected' | 'estimated';
}

export interface CuratedShaderEntry {
  id: string;
  projectId: string;
  slug: string;
  title: string;
  author: string;
  tier: HardwareTier;
  region: ShaderRegion;
  style: string;
  loaders: ShaderLoaderType[];
  installMode: 'modrinth' | 'external';
  description: string;
  shortNote: string;
  icon_url?: string;
  pageUrl: string;
}

export const HARDWARE_TIERS: Record<HardwareTier, { id: HardwareTier; label: string; shortLabel: string; advice: string }> = {
  low: {
    id: 'low',
    label: 'Low-End / Integrated',
    shortLabel: 'Low-End',
    advice: 'Integrated graphics or compact RAM detected. Lightweight / potato-friendly shaders recommended for smooth 60+ FPS.',
  },
  mid: {
    id: 'mid',
    label: 'Mid-Range GPU',
    shortLabel: 'Mid-Range',
    advice: 'Balanced dedicated or modern Apple Silicon GPU detected. Standard & stylized shaders run smoothly at 1080p.',
  },
  high: {
    id: 'high',
    label: 'High-End / RTX',
    shortLabel: 'High-End',
    advice: 'High-performance discrete GPU detected. Volumetric lighting, PBR, and path-traced / voxel RT shaders are ready.',
  },
};

export function classifyGpuTier(input: {
  gpuName?: string;
  cpuModel?: string;
  cpuCores?: number;
  ramGb?: number;
}): HardwareProfile {
  const g = String(input.gpuName || '').trim();
  const gl = g.toLowerCase();
  const cores = Number(input.cpuCores) || 4;
  const ram = Number(input.ramGb) || 8;

  const isMasked =
    !gl ||
    gl === 'unknown' ||
    gl === 'angle' ||
    gl === 'apple gpu' ||
    /^webgl\b/i.test(gl);

  const highEndRe =
    /(rtx\s*(2070|2080|2090|3060\s*ti|3070|3080|3090|4060\s*ti|4070|4080|4090|5060\s*ti|5070|5080|5090|a4000|a4500|a5000|a6000|ada))|(radeon\s*rx\s*(6700|6750|6800|6900|6950|7700|7800|7900|9070))|(rx\s*(6700|6800|6900|7700|7800|7900|9070))|(intel.*arc\s*(a770|b580))|(apple\s*m[1-9]\s*(max|ultra))|(titan\s*(rtx|v|xp))/i;
  const midRangeRe =
    /(gtx\s*(970|980|1060|1070|1080|1650|1660))|(rtx\s*(2050|2060|3050|3060|4050|4060))|(radeon\s*rx\s*(470|480|570|580|590|5500|5600|5700|6400|6500|6600|6650|7600))|(rx\s*(570|580|5500|5600|5700|6500|6600|7600))|(intel.*arc\s*(a380|a580|a750|140v|130v))|(apple\s*m[2-9](\s*pro)?)|(apple\s*m1\s*pro)/i;
  const lowEndRe =
    /(intel.*(uhd|hd\s*graphics|iris|gma|xe\s*graphics))|(amd\s*radeon\(tm\)\s*graphics)|(radeon\s*vega\s*[0-9]*)|(radeon\s*(610m|660m|680m|740m|760m|780m|r5|r7))|(swiftshader|llvmpipe|softpipe|microsoft\s*basic\s*render|virgl|parallels|vmware|virtualbox)|(geforce\s*(gt\s*\d+|mx\d+|gtx\s*(6\d0|7[0-5]\d|8\d0|9[0-5]\d|1030|1050\b)))|(apple\s*m1\b(?!\s*(pro|max|ultra)))/i;

  let tier: HardwareTier = 'mid';
  let confidence: 'detected' | 'estimated' = 'detected';

  if (!isMasked) {
    if (highEndRe.test(gl)) {
      tier = ram <= 8 ? 'mid' : 'high';
    } else if (midRangeRe.test(gl)) {
      tier = 'mid';
    } else if (lowEndRe.test(gl)) {
      tier = 'low';
    } else if (/nvidia|geforce|radeon/i.test(gl)) {
      tier = ram >= 16 && cores >= 8 ? 'mid' : 'low';
    } else {
      tier = ram >= 16 && cores >= 8 ? 'mid' : 'low';
      confidence = 'estimated';
    }
  } else {
    confidence = 'estimated';
    if (ram <= 8 || cores <= 4) tier = 'low';
    else if (ram >= 32 && cores >= 12) tier = 'high';
    else tier = 'mid';
  }

  const meta = HARDWARE_TIERS[tier];
  return {
    tier: meta.id,
    tierLabel: meta.label,
    shortLabel: meta.shortLabel,
    advice: meta.advice,
    gpu: g || 'Integrated / Browser-Masked GPU',
    cpu: String(input.cpuModel || '').trim() || `${cores}-Thread CPU`,
    cpuCores: cores,
    ramGb: ram,
    confidence,
  };
}

export function detectBrowserHardwareProfile(): HardwareProfile {
  let gpuName = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        gpuName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      }
      if (!gpuName) {
        gpuName = String(gl.getParameter(gl.RENDERER) || '');
      }
    }
  } catch {
    // WebGL unavailable
  }

  const nav = typeof navigator !== 'undefined' ? (navigator as any) : {};
  const cpuCores = Number(nav.hardwareConcurrency) || 4;
  const ramGb = Number(nav.deviceMemory) || 8;
  return classifyGpuTier({ gpuName, cpuCores, ramGb });
}

export function isShaderRecommendedForTier(shaderTier: HardwareTier | string, userTier: HardwareTier | string): boolean {
  const s = String(shaderTier || 'mid').toLowerCase();
  const u = String(userTier || 'mid').toLowerCase();
  if (u === 'low') return s === 'low';
  if (u === 'mid') return s === 'low' || s === 'mid';
  return s === 'mid' || s === 'high';
}

export function inferShaderTierFromCategories(
  categories: string[] = [],
  title = '',
  description = ''
): HardwareTier {
  const cats = (Array.isArray(categories) ? categories : []).map((c) => String(c).toLowerCase());
  const text = `${title} ${description}`.toLowerCase();
  if (
    cats.includes('path-tracing') ||
    cats.includes('high') ||
    cats.includes('screenshot') ||
    /\b(ptgi|vxpt|path[\s-]*trac|ray[\s-]*trac|rethinking|kappa|continuum|iteration)\b/i.test(text)
  ) {
    if (!cats.includes('low') && !cats.includes('potato')) return 'high';
  }
  if (
    cats.includes('potato') ||
    cats.includes('low') ||
    /\b(ultra[\s-]*fast|potato|toaster|lite|super duper|vanilla|mellow|low[\s-]*end|fps)\b/i.test(text)
  ) {
    return 'low';
  }
  return 'mid';
}

export const CURATED_SHADERS: CuratedShaderEntry[] = [
  {
    id: 'bsl-shaders',
    projectId: 'Q1vvjJYV',
    slug: 'bsl-shaders',
    title: 'BSL Shaders',
    author: 'CaptTatsu',
    tier: 'mid',
    region: 'Global',
    style: 'Warm Cinematic',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Clean warm lighting, volumetric clouds, water reflections, and smooth FPS profiles from Low to Ultra.',
    shortNote: 'All-around favorite · High customizability',
    icon_url: 'https://cdn.modrinth.com/data/Q1vvjJYV/2a611a3cb434fb52fb81fa5dace13c5d8b67e55d_96.webp',
    pageUrl: 'https://modrinth.com/shader/bsl-shaders',
  },
  {
    id: 'complementary-reimagined',
    projectId: 'HVnmMxH1',
    slug: 'complementary-reimagined',
    title: 'Complementary Shaders - Reimagined',
    author: 'EminGT',
    tier: 'mid',
    region: 'Global',
    style: 'Vanilla+',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Preserves Minecraft iconic boxy clouds and textures while adding rich colored lighting and crisp shadows.',
    shortNote: '#1 most downloaded · Clean & playable',
    icon_url: 'https://cdn.modrinth.com/data/HVnmMxH1/icon.png',
    pageUrl: 'https://modrinth.com/shader/complementary-reimagined',
  },
  {
    id: 'complementary-unbound',
    projectId: 'R6NEzAwj',
    slug: 'complementary-unbound',
    title: 'Complementary Shaders - Unbound',
    author: 'EminGT',
    tier: 'mid',
    region: 'Global',
    style: 'Realistic Stylized',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Realistic volumetric clouds, wavy reflections, glowing ores, and detailed atmospheric fog.',
    shortNote: 'Feature-rich realism with solid FPS',
    icon_url: 'https://cdn.modrinth.com/data/R6NEzAwj/icon.png',
    pageUrl: 'https://modrinth.com/shader/complementary-unbound',
  },
  {
    id: 'makeup-ultra-fast-shaders',
    projectId: 'izsIPI7a',
    slug: 'makeup-ultra-fast-shaders',
    title: 'MakeUp - Ultra Fast',
    author: 'XavierFST',
    tier: 'low',
    region: 'Global',
    style: 'Performance',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Engineered from the ground up for integrated GPUs and laptops with shadows, DOF, and clean water.',
    shortNote: 'Best for integrated GPUs & laptops',
    icon_url: 'https://cdn.modrinth.com/data/izsIPI7a/icon.png',
    pageUrl: 'https://modrinth.com/shader/makeup-ultra-fast-shaders',
  },
  {
    id: 'photon-shader',
    projectId: 'lLqFfGNs',
    slug: 'photon-shader',
    title: 'Photon Shaders',
    author: 'sixthsurge',
    tier: 'mid',
    region: 'Global',
    style: 'Atmospheric',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Multi-layer volumetric clouds, colored floodfill lighting, and crisp horizon scattering with modern performance.',
    shortNote: 'Stunning skies · Supports colored light',
    icon_url: 'https://cdn.modrinth.com/data/lLqFfGNs/icon.png',
    pageUrl: 'https://modrinth.com/shader/photon-shader',
  },
  {
    id: 'sildurs-vibrant-shaders',
    projectId: 'z8EjLYqN',
    slug: 'sildurs-vibrant-shaders',
    title: "Sildur's Vibrant Shaders",
    author: 'Sildur',
    tier: 'low',
    region: 'Global',
    style: 'Vibrant Classic',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Vibrant sunlight, godrays, waving foliage, and Lite / Medium / High / Extreme profiles for any PC.',
    shortNote: 'Iconic vibrant look · Lite profile flies',
    icon_url: 'https://cdn.modrinth.com/data/z8EjLYqN/icon.png',
    pageUrl: 'https://modrinth.com/shader/sildurs-vibrant-shaders',
  },
  {
    id: 'rethinking-voxels',
    projectId: 'kmwfVOoi',
    slug: 'rethinking-voxels',
    title: 'Rethinking Voxels',
    author: 'gri573',
    tier: 'high',
    region: 'Global',
    style: 'Voxel Ray-Tracing',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Gameplay-focused voxel path-traced blocklight shadows built on Complementary for RTX & high-end GPUs.',
    shortNote: 'True colored voxel shadows',
    icon_url: 'https://cdn.modrinth.com/data/kmwfVOoi/icon.png',
    pageUrl: 'https://modrinth.com/shader/rethinking-voxels',
  },
  {
    id: 'kappa-shader',
    projectId: 'Y8161YLz',
    slug: 'kappa-shader',
    title: 'Kappa Shader',
    author: 'RRe36',
    tier: 'high',
    region: 'Global',
    style: 'Photorealistic',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Physically based sky, reflections, labPBR materials, and cinematic depth for strong GPUs.',
    shortNote: 'Benchmark PBR realism',
    icon_url: 'https://cdn.modrinth.com/data/Y8161YLz/icon.png',
    pageUrl: 'https://modrinth.com/shader/kappa-shader',
  },
  {
    id: 'nostalgia-shader',
    projectId: 'xEItlMn3',
    slug: 'nostalgia-shader',
    title: 'Nostalgia Shader',
    author: 'RRe36',
    tier: 'mid',
    region: 'Global',
    style: 'Classic Cinematic',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Reinterprets classic SEUS v08/v10 aesthetics with modern volumetric clouds and sharp shadows.',
    shortNote: 'Crisp classic atmosphere',
    icon_url: 'https://cdn.modrinth.com/data/xEItlMn3/icon.png',
    pageUrl: 'https://modrinth.com/shader/nostalgia-shader',
  },
  {
    id: 'solas-shader',
    projectId: 'EpQFjzrQ',
    slug: 'solas-shader',
    title: 'Solas Shader',
    author: 'Septonious',
    tier: 'mid',
    region: 'Global',
    style: 'Fantasy / Aurora',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Rich colorful nights, Milky Way & auroras, colored volumetric fog, and crisp reflections.',
    shortNote: 'Gorgeous night skies & End dimension',
    icon_url: 'https://cdn.modrinth.com/data/EpQFjzrQ/icon.png',
    pageUrl: 'https://modrinth.com/shader/solas-shader',
  },
  {
    id: 'astralex',
    projectId: 'RphJSnEs',
    slug: 'astralex',
    title: 'AstraLex Shaders',
    author: 'LexBoosT',
    tier: 'mid',
    region: 'Japanese / Anime',
    style: 'Anime Sky / FX',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Dramatic stylized galaxies, shooting stars, anime-inspired skies, and optional cel-shading presets.',
    shortNote: 'Beloved for anime skies & cinematics',
    icon_url: 'https://cdn.modrinth.com/data/RphJSnEs/icon.png',
    pageUrl: 'https://modrinth.com/shader/astralex',
  },
  {
    id: 'super-duper-vanilla',
    projectId: 'LMIZZNxZ',
    slug: 'super-duper-vanilla',
    title: 'Super Duper Vanilla',
    author: 'Eldeston',
    tier: 'low',
    region: 'Global',
    style: 'Vanilla+',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Lightweight stylized shader staying faithful to vanilla textures with crisp sunbeams and fast performance.',
    shortNote: 'High FPS + vibrant vanilla art direction',
    icon_url: 'https://cdn.modrinth.com/data/LMIZZNxZ/icon.png',
    pageUrl: 'https://modrinth.com/shader/super-duper-vanilla',
  },
  {
    id: 'bliss-shader',
    projectId: 'ZvMtQlho',
    slug: 'bliss-shader',
    title: 'Bliss Shaders',
    author: 'X0nk',
    tier: 'mid',
    region: 'Global',
    style: 'Dynamic Mood',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Chocapic13-rooted atmospheric shader with dynamic weather, Distant Horizons support, and soft fog.',
    shortNote: 'Top pick for Distant Horizons vistas',
    icon_url: 'https://cdn.modrinth.com/data/ZvMtQlho/90145c971ea24387775108fc86c89bed9bd2c8f1_96.webp',
    pageUrl: 'https://modrinth.com/shader/bliss-shader',
  },
  {
    id: 'mellow',
    projectId: 'BUxf36AP',
    slug: 'mellow',
    title: 'Mellow',
    author: 'Slipe',
    tier: 'low',
    region: 'Global',
    style: 'Cozy / Fast',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Warm, gentle vanilla-friendly shader designed to look cozy while preserving high frame rates.',
    shortNote: 'Zero clutter · Great for low-end PCs',
    icon_url: 'https://cdn.modrinth.com/data/BUxf36AP/icon.png',
    pageUrl: 'https://modrinth.com/shader/mellow',
  },
  {
    id: 'ushader',
    projectId: 'UDDa70lE',
    slug: 'ushader',
    title: 'UShader',
    author: 'RRe36',
    tier: 'mid',
    region: 'Chinese',
    style: 'Crisp Realistic',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Widely popular in Chinese building showcases for clean bright daylight, sharp water caustics, and SEUS-inspired clarity.',
    shortNote: 'CN builder showcase favorite',
    icon_url: 'https://cdn.modrinth.com/data/UDDa70lE/icon.png',
    pageUrl: 'https://modrinth.com/shader/ushader',
  },
  {
    id: 'pastel-shaders',
    projectId: 'BkTdFBUU',
    slug: 'pastel-shaders',
    title: 'Pastel Shaders',
    author: 'ElocinDev',
    tier: 'low',
    region: 'Japanese / Anime',
    style: 'Anime Pastel',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Dreamy soft sakura tones, gentle bloom, and pastel skies favored by Japanese and anime-style builders.',
    shortNote: 'Sakura & cozy anime tone mapping',
    icon_url: 'https://cdn.modrinth.com/data/BkTdFBUU/icon.png',
    pageUrl: 'https://modrinth.com/shader/pastel-shaders',
  },
  {
    id: 'ink-wash-shaderpack',
    projectId: '5taDo0oi',
    slug: 'ink-wash-shaderpack',
    title: 'Ink-Wash Shaderpack (Shuimo)',
    author: 'CN Community',
    tier: 'low',
    region: 'Chinese',
    style: 'Chinese Ink Art',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Transforms Minecraft terrain into traditional Chinese ink-wash landscape art with misty peaks.',
    shortNote: 'Traditional CN brush painting aesthetic',
    icon_url: 'https://cdn.modrinth.com/data/5taDo0oi/icon.png',
    pageUrl: 'https://modrinth.com/shader/ink-wash-shaderpack',
  },
  {
    id: 'revesperashader',
    projectId: '8g4QdJbB',
    slug: 'revesperashader',
    title: 'ReVespera VXPT',
    author: 'Community',
    tier: 'high',
    region: 'Chinese',
    style: 'Voxel Path-Tracing',
    loaders: ['iris', 'oculus'],
    installMode: 'modrinth',
    description: 'High-end path-traced global illumination shader built for Iris with rich bounce lighting and glossy reflections.',
    shortNote: 'Next-gen path tracing · RTX recommended',
    icon_url: 'https://cdn.modrinth.com/data/8g4QdJbB/icon.png',
    pageUrl: 'https://modrinth.com/shader/revesperashader',
  },
  {
    id: 'pagodashaders',
    projectId: 'Rm89Kgei',
    slug: 'pagodashaders',
    title: 'Pagoda Shaders',
    author: 'Community',
    tier: 'low',
    region: 'Japanese / Anime',
    style: 'East Asian Stylized',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'modrinth',
    description: 'Warm sunset tones, stylized clouds, and crisp reflections crafted for Japanese temples and towns.',
    shortNote: 'Lightweight stylized Asian architecture look',
    icon_url: 'https://cdn.modrinth.com/data/Rm89Kgei/icon.png',
    pageUrl: 'https://modrinth.com/shader/pagodashaders',
  },
  {
    id: 'seus-ptgi-renewed',
    projectId: 'seus-ptgi-renewed',
    slug: 'seus-ptgi-renewed',
    title: 'SEUS PTGI / SEUS Renewed',
    author: 'Sonic Ether',
    tier: 'high',
    region: 'Global',
    style: 'Ray-Traced / Classic',
    loaders: ['iris', 'optifine'],
    installMode: 'external',
    description: 'Sonic Ether legendary path-traced GI (PTGI HRR) and classic SEUS Renewed. Official release hosted on sonicether.com.',
    shortNote: 'External official download · Drop .zip into shaderpacks/',
    pageUrl: 'https://www.sonicether.com/seus/',
  },
  {
    id: 'chocapic13-shaders',
    projectId: 'chocapic13-shaders',
    slug: 'chocapic13-shaders',
    title: "Chocapic13' Shaders",
    author: 'chocapic13',
    tier: 'low',
    region: 'Global',
    style: 'High Performance',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'external',
    description: 'Legendary V7/V9 shader family with Toaster, Lite, Medium, High, and Extreme editions on CurseForge.',
    shortNote: 'External official download · Toaster to Extreme',
    pageUrl: 'https://www.curseforge.com/minecraft/shaders/chocapic13-shaders',
  },
  {
    id: 'continuum-shaders',
    projectId: 'continuum-shaders',
    slug: 'continuum-shaders',
    title: 'Continuum Shaders',
    author: 'Continuum Graphics',
    tier: 'high',
    region: 'Global',
    style: 'Ultra Realistic',
    loaders: ['iris', 'optifine'],
    installMode: 'external',
    description: 'Cinema-grade lighting, physically simulated clouds, and advanced reflections for high-end GPUs.',
    shortNote: 'External official download · Continuum Graphics',
    pageUrl: 'https://continuum.graphics/downloads/',
  },
  {
    id: 'iteration-t-rp',
    projectId: 'iteration-t-rp',
    slug: 'iteration-t-rp',
    title: 'IterationT / IterationRP',
    author: 'Tahnass (CN Community)',
    tier: 'high',
    region: 'Chinese',
    style: 'Anime Sky / Cinematic',
    loaders: ['iris', 'oculus', 'optifine'],
    installMode: 'external',
    description: 'Iconic Chinese community shader famous for anime-movie clouds, crisp glass refractions, and End black-hole visuals.',
    shortNote: 'Chinese community favorite · External release',
    pageUrl: 'https://github.com/search?q=IterationT+shader&type=repositories',
  },
];
