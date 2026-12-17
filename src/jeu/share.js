/**
 * Stateless URL-hash sharing for the construction game (no DOM, no three.js, no server).
 * Encodes the full scene: DSL code, decor (floor, background, pose, freeTilt), camera, square frame, and optional model name.
 * Format: `z<base64url>` (deflate-raw compressed) or `u<base64url>` (plain UTF-8 JSON).
 */

const HASH_PREFIX = '#m=';

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function compressDeflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function decompressDeflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Décompression indisponible');
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

const round3 = (arr) => (Array.isArray(arr) ? arr.slice(0, 3).map((n) => Math.round(Number(n) * 1000) / 1000) : undefined);

/** Encode a complete game scene state into a compact URL hash value (without `#m=`). */
export async function encodeShareState({ dsl, decor, camera, frame = false, name = null }) {
  const payload = { v: 1, d: String(dsl || '') };
  if (decor) {
    const dc = {};
    if (decor.floor && decor.floor !== 'none') dc.f = decor.floor;
    if (decor.background && decor.background !== 'studio') dc.b = decor.background;
    if (decor.rest === false) dc.r = 0;
    if (Array.isArray(decor.freeTilt) && decor.freeTilt.some((n) => Number(n) !== 0)) {
      dc.t = decor.freeTilt.slice(0, 3).map((n) => Math.round(Number(n)));
    }
    if (Object.keys(dc).length > 0) payload.e = dc;
  }
  if (camera?.position && camera?.target) {
    payload.c = { p: round3(camera.position), t: round3(camera.target) };
  }
  if (frame) payload.q = 1;
  if (name && String(name).trim()) payload.n = String(name).trim().slice(0, 80);

  const raw = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await compressDeflateRaw(raw);
  if (compressed && compressed.length < raw.length) {
    return `z${toBase64Url(compressed)}`;
  }
  return `u${toBase64Url(raw)}`;
}

/** Decode a share token (with or without leading `#m=`) back into `{ dsl, decor, camera, frame, name }`. */
export async function decodeShareState(input) {
  if (typeof input !== 'string') throw new Error('Lien partagé invalide');
  const token = input.startsWith(HASH_PREFIX) ? input.slice(HASH_PREFIX.length) : input.trim();
  if (token.length < 2) throw new Error('Lien partagé invalide');
  const kind = token[0];
  const bytes = fromBase64Url(token.slice(1));
  const raw = kind === 'z' ? await decompressDeflateRaw(bytes) : kind === 'u' ? bytes : null;
  if (!raw) throw new Error('Lien partagé invalide');

  const parsed = JSON.parse(new TextDecoder().decode(raw));
  if (!parsed || typeof parsed !== 'object' || typeof parsed.d !== 'string') {
    throw new Error('Lien partagé invalide');
  }
  const dc = parsed.e || {};
  return {
    dsl: parsed.d,
    decor: {
      floor: dc.f === 'puzzle' || dc.f === 'road' ? dc.f : 'none',
      background: dc.b === 'playroom' ? 'playroom' : 'studio',
      rest: dc.r === 0 ? false : true,
      freeTilt: Array.isArray(dc.t) && dc.t.length === 3 ? dc.t.map((n) => Number(n) || 0) : [0, 0, 0],
    },
    camera:
      parsed.c && Array.isArray(parsed.c.p) && Array.isArray(parsed.c.t)
        ? { position: parsed.c.p.map(Number), target: parsed.c.t.map(Number) }
        : null,
    frame: Boolean(parsed.q),
    name: typeof parsed.n === 'string' && parsed.n.trim() ? parsed.n.trim() : null,
  };
}

export const SHARE_HASH_PREFIX = HASH_PREFIX;
