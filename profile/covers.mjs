import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';

export const coverFile = /^(anime|character)-\d+-[a-f0-9]{16}\.svg$/;
const maxBytes = 10 * 1024 * 1024;

function encode(command, args, input) {
  // Keep the event loop free for downloads. Image tools never inherit the Apple credentials.
  const options = {
    encoding: 'buffer',
    maxBuffer: 40 * 1024 * 1024,
    timeout: 60000,
    env: { PATH: process.env.PATH, MAGICK_THREAD_LIMIT: '1' },
  };
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, options, (error, output) =>
      error ? reject(error) : resolve(output),
    );
    child.stdin.on('error', reject);
    child.stdin.end(input);
  });
}

function pixels(type, bytes) {
  return encode('convert', [type + ':-', '-depth', '8', 'rgba:-'], bytes);
}

// Preserve unusual color spaces, high bit depths and animation in the original PNG.
function canUseWebp(png) {
  if (png[24] !== 8) return false;
  const chunks = new Map();
  for (let i = 8; i + 12 <= png.length;) {
    const size = png.readUInt32BE(i);
    const key = png.toString('ascii', i + 4, i + 8);
    if (key === 'IDAT') break;
    chunks.set(key, png.subarray(i + 8, i + 8 + size));
    i += 12 + size;
  }
  if (chunks.has('acTL')) return false;
  if (chunks.has('iCCP') || chunks.has('sRGB')) return true;
  const gamma = chunks.get('gAMA')?.readUInt32BE();
  if (gamma && Math.abs(gamma - 45455) > 1) return false;
  const chroma = chunks.get('cHRM');
  const srgb = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000];
  return !chroma || srgb.every((v, i) => Math.abs(chroma.readUInt32BE(i * 4) - v) <= 1);
}

async function lossless(input) {
  const png = input.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  if (!png && !input.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
    throw Error('Unsupported AniList artwork');
  const type = png ? 'png' : 'jpeg';
  const original = await pixels(type, input);
  let best = { type, bytes: input };
  async function consider(type, bytes) {
    if (bytes.length < best.bytes.length && original.equals(await pixels(type, bytes)))
      best = { type, bytes };
  }
  if (png) {
    if (canUseWebp(input))
      await consider(
        'webp',
        await encode(
          'cwebp',
          ['-quiet', '-z', '9', '-exact', '-metadata', 'all', '-o', '-', '--', '-'],
          input,
        ),
      );
  } else {
    for (const flags of [[], ['-progressive']])
      await consider('jpeg', await encode('jpegtran', ['-copy', 'all', '-optimize', ...flags], input));
  }
  return best;
}

function frame(series, { type, bytes }) {
  const [width, height, radius, inset] = series ? [152, 219, 7, 2] : [78, 102, 5, 1.5];
  const inner = 'x="' + inset + '" width="' + (width - 2 * inset) + '" height="' + height + '"';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><defs><clipPath id="frame"><rect ${inner} rx="${radius}"/></clipPath></defs><image ${inner} y="0" preserveAspectRatio="xMidYMin slice" clip-path="url(#frame)" xlink:href="data:image/${type};base64,${bytes.toString('base64')}"/></svg>`;
}

async function download(url, request) {
  const response = await request(url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
  if (!response.ok || Number(response.headers.get('content-length')) > maxBytes)
    throw Error('AniList artwork unavailable');
  const parts = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw Error('AniList artwork too large');
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

export async function prepareCovers(folder, favorites, request) {
  const existing = new Set(await readdir(folder));
  const pending = new Map();
  const used = new Set();
  function local(item, series) {
    // The CDN changes the URL when artwork is replaced. Bump v1 when framing changes.
    const hash = createHash('sha256')
      .update('v1:' + item.cover)
      .digest('hex')
      .slice(0, 16);
    const name = (series ? 'anime-' : 'character-') + item.id + '-' + hash + '.svg';
    if (!coverFile.test(name)) throw Error('Invalid AniList artwork ID');
    used.add(name);
    if (!existing.has(name)) pending.set(name, { url: item.cover, series });
    return { ...item, cover: './profile/generated/' + name };
  }
  const anime = favorites.anime.map((item) => local(item, true));
  const characters = favorites.characters.map((item) => local(item, false));
  const assets = {};
  const queue = pending.entries();
  async function worker() {
    for (const [name, { url, series }] of queue) {
      try {
        const input = await download(url, request);
        assets[name] = frame(series, await lossless(input));
      } catch (cause) {
        pending.clear();
        throw Error('Could not prepare AniList artwork ' + name, { cause });
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  const stale = [...existing].filter((name) => coverFile.test(name) && !used.has(name));
  return { favorites: { ...favorites, anime, characters }, assets, stale };
}
