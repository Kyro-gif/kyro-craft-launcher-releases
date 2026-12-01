import { ThemeSpec } from '../types/launcher';

export function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16) || 0,
    parseInt(h.slice(2, 4), 16) || 0,
    parseInt(h.slice(4, 6), 16) || 0,
  ];
}

export function lerpColor(c1: string, c2: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const a = hexRgb(c1);
  const b = hexRgb(c2);
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

export function seededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function simpleHash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function fmtTime(sec: number): string {
  const s = Math.floor(Math.max(0, sec || 0));
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export function fmtMs(sec: number | null | undefined): string {
  const s = Math.floor(Math.max(0, sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function drawMusicCover(canvas: HTMLCanvasElement, key: string, theme: ThemeSpec) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = canvas.width || 200;
  const h = simpleHash(key || 'kyro craft');
  const c1 = lerpColor(theme.accent, theme.accent2, (h % 100) / 100);
  const c2 = lerpColor(theme.g1, theme.g2, ((h >> 8) % 100) / 100);

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, c2);
  grad.addColorStop(1, c1);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const u = size / 10;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(3.8 * u, 7.3 * u, 1.2 * u, 1.1 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(4.6 * u, 1.8 * u, 0.4 * u, 5.6 * u);
  ctx.beginPath();
  ctx.moveTo(5.0 * u, 1.8 * u);
  ctx.lineTo(7.4 * u, 3.0 * u);
  ctx.lineTo(7.4 * u, 4.4 * u);
  ctx.lineTo(5.0 * u, 3.4 * u);
  ctx.closePath();
  ctx.fill();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
}

function normalizeSkinCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  if (img.height === 32) {
    ctx.save();
    ctx.translate(32, 48);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 16, 16, 16, 0, 0, 16, 16);
    ctx.restore();
    ctx.save();
    ctx.translate(48, 48);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 40, 16, 16, 16, 0, 0, 16, 16);
    ctx.restore();
  }
  return c;
}

let cachedFallbackSkinUrl: string | null = null;

export function getFallbackSteveSkinDataUrl(): string {
  if (cachedFallbackSkinUrl) return cachedFallbackSkinUrl;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  // Head hair + skin
  fill(8, 0, 8, 8, '#3b281a');
  fill(0, 8, 8, 8, '#3b281a');
  fill(16, 8, 8, 8, '#3b281a');
  fill(24, 8, 8, 8, '#3b281a');
  fill(8, 8, 8, 8, '#c89678');
  fill(8, 8, 8, 2, '#3b281a');
  fill(8, 10, 1, 1, '#3b281a');
  fill(15, 10, 1, 1, '#3b281a');
  // Eyes, nose, mouth
  fill(9, 12, 1, 1, '#ffffff');
  fill(10, 12, 1, 1, '#4a5bbf');
  fill(13, 12, 1, 1, '#4a5bbf');
  fill(14, 12, 1, 1, '#ffffff');
  fill(11, 12, 2, 2, '#a36e54');
  fill(10, 14, 4, 1, '#784232');
  fill(10, 15, 4, 1, '#b07b60');

  // Torso (front 20,20,8,12)
  fill(20, 20, 8, 12, '#00a8a8');
  fill(22, 20, 4, 1, '#c89678');
  fill(23, 21, 2, 1, '#c89678');

  // Right arm (front 44,20,4,12) & Left arm (front 36,52,4,12)
  fill(44, 20, 4, 4, '#00a8a8');
  fill(44, 24, 4, 8, '#c89678');
  fill(36, 52, 4, 4, '#00a8a8');
  fill(36, 56, 4, 8, '#c89678');

  // Right leg (front 4,20,4,12) & Left leg (front 20,52,4,12)
  fill(4, 20, 4, 10, '#3b3b8c');
  fill(4, 30, 4, 2, '#525252');
  fill(20, 52, 4, 10, '#3b3b8c');
  fill(20, 62, 4, 2, '#525252');

  cachedFallbackSkinUrl = c.toDataURL('image/png');
  return cachedFallbackSkinUrl;
}

export async function renderSkinFaceDataUrl(src: string, size = 48): Promise<string> {
  let im: HTMLImageElement;
  try {
    im = await loadImage(src || getFallbackSteveSkinDataUrl());
  } catch {
    im = await loadImage(getFallbackSteveSkinDataUrl());
  }
  const sk = normalizeSkinCanvas(im);
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sk, 8, 8, 8, 8, 0, 0, size, size);
  ctx.drawImage(sk, 40, 8, 8, 8, 0, 0, size, size);
  return out.toDataURL();
}

export async function drawSkinFront(canvas: HTMLCanvasElement, src: string, scale = 7): Promise<void> {
  let im: HTMLImageElement;
  try {
    im = await loadImage(src || getFallbackSteveSkinDataUrl());
  } catch {
    im = await loadImage(getFallbackSteveSkinDataUrl());
  }
  const sk = normalizeSkinCanvas(im);
  canvas.width = 16 * scale;
  canvas.height = 32 * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const parts: [[number, number, number, number], [number, number]][] = [
    [[8, 8, 8, 8], [4, 0]], [[40, 8, 8, 8], [4, 0]],
    [[20, 20, 8, 12], [4, 8]], [[20, 36, 8, 12], [4, 8]],
    [[44, 20, 4, 12], [0, 8]], [[44, 36, 4, 12], [0, 8]],
    [[36, 52, 4, 12], [12, 8]], [[52, 52, 4, 12], [12, 8]],
    [[4, 20, 4, 12], [4, 20]], [[4, 36, 4, 12], [4, 20]],
    [[20, 52, 4, 12], [8, 20]], [[4, 52, 4, 12], [8, 20]],
  ];
  for (const [[sx, sy, sw, sh], [dx, dy]] of parts) {
    ctx.drawImage(sk, sx, sy, sw, sh, dx * scale, dy * scale, sw * scale, sh * scale);
  }
}

export function readImageFileAsDataUrl(file: File, maxDim = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const raw = String(reader.result || '');
      if (file.type === 'image/gif' || file.size <= 350_000) {
        resolve(raw);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * scale));
        const h = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/webp', 0.86));
        } catch {
          resolve(raw);
        }
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}
