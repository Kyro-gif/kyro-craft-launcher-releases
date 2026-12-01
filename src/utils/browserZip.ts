/**
 * Lightweight zero-dependency browser ZIP reader using DecompressionStream('deflate-raw').
 * Extracts targeted entries like manifest.json, modrinth.index.json, pack.mcmeta, and pack.png
 * without decompressing the entire archive.
 */

interface ZipCentralEntry {
  name: string;
  compression: number;
  compSize: number;
  uncompSize: number;
  localHeaderOffset: number;
}

function parseCentralDirectory(buf: Uint8Array): ZipCentralEntry[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (
      buf[i] === 0x50 &&
      buf[i + 1] === 0x4b &&
      buf[i + 2] === 0x05 &&
      buf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return [];

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries: ZipCentralEntry[] = [];

  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= buf.length; idx++) {
    if (
      buf[ptr] !== 0x50 ||
      buf[ptr + 1] !== 0x4b ||
      buf[ptr + 2] !== 0x01 ||
      buf[ptr + 3] !== 0x02
    ) {
      break;
    }
    const compression = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const uncompSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const name = decoder.decode(buf.subarray(ptr + 46, ptr + 46 + nameLen));
    entries.push({ name, compression, compSize, uncompSize, localHeaderOffset });
    ptr += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

async function extractEntryBytes(buf: Uint8Array, entry: ZipCentralEntry): Promise<Uint8Array | null> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const off = entry.localHeaderOffset;
  if (off + 30 > buf.length) return null;
  if (
    buf[off] !== 0x50 ||
    buf[off + 1] !== 0x4b ||
    buf[off + 2] !== 0x03 ||
    buf[off + 3] !== 0x04
  ) {
    return null;
  }
  const fnameLen = view.getUint16(off + 26, true);
  const extraLen = view.getUint16(off + 28, true);
  const dataStart = off + 30 + fnameLen + extraLen;
  const compressed = buf.subarray(dataStart, dataStart + entry.compSize);

  if (entry.compression === 0) {
    return compressed;
  }
  if (entry.compression === 8 && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const copy = new Uint8Array(compressed);
    const stream = new Blob([copy]).stream().pipeThrough(ds);
    const outBuf = await new Response(stream).arrayBuffer();
    return new Uint8Array(outBuf);
  }
  return null;
}

export async function readZipEntries(
  file: File,
  targetNames: string[]
): Promise<Record<string, Uint8Array>> {
  const ab = await file.arrayBuffer();
  const buf = new Uint8Array(ab);
  const entries = parseCentralDirectory(buf);
  const want = new Set(targetNames.map((n) => n.toLowerCase()));
  const out: Record<string, Uint8Array> = {};

  for (const ent of entries) {
    const low = ent.name.toLowerCase();
    if (!want.has(low)) continue;
    const bytes = await extractEntryBytes(buf, ent).catch(() => null);
    if (bytes) out[low] = bytes;
  }
  return out;
}

export async function readPackArchiveMeta(file: File): Promise<{
  iconDataUrl: string;
  description: string;
}> {
  try {
    const found = await readZipEntries(file, ['pack.png', 'pack.mcmeta']);
    let iconDataUrl = '';
    let description = '';

    if (found['pack.png']) {
      let binary = '';
      const bytes = found['pack.png'];
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      iconDataUrl = `data:image/png;base64,${btoa(binary)}`;
    }
    if (found['pack.mcmeta']) {
      const text = new TextDecoder('utf-8').decode(found['pack.mcmeta']);
      const parsed = JSON.parse(text);
      const raw = parsed?.pack?.description;
      const str = typeof raw === 'string' ? raw : typeof raw?.text === 'string' ? raw.text : '';
      description = str.replace(/§[0-9a-fk-or]/gi, '').trim();
    }
    return { iconDataUrl, description };
  } catch {
    return { iconDataUrl: '', description: '' };
  }
}
